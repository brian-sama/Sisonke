import crypto from 'node:crypto';
import { resolveOllamaModelConfig, shouldDisableThinking } from '../../modelProfiles';
import { localMessages, localModelNode } from '../localModelNode';
import { stageNode } from '../stageNode';
import { emotionNode } from '../emotionNode';
import { validateModelOutput } from '../../validation';
import { hasUsableResponse } from '../../responseStatus';
import { selectIntervention } from '../../data/interventions';
import {
  cosineSimilarity,
  embedText,
  formatVectorLiteral,
  reciprocalRankFusion,
} from '../../../services/embeddingService';
import {
  decryptChatText,
  encryptChatText,
  isChatEncryptionEnabled,
  isEncryptedPayload,
} from '../../../services/chatEncryptionService';
import { ChatbotMessageSchema } from '../../../types';
import type { IndexableDocument } from '../../bm25Retriever';

const originalEnv = process.env;

beforeEach(() => {
  process.env = { ...originalEnv };
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

describe('Multi-tier Ollama model profiles (Gemma 4 & Qwen 3.5)', () => {
  it('resolves Gemma 4 12B, Qwen 3.5 9B, Gemma 4 E4B, and 4B VPS tiers accurately', () => {
    const gemma12b = resolveOllamaModelConfig('gemma4:12b', {});
    expect(gemma12b.profile.tier).toBe('specialist-12b');
    expect(gemma12b.options.num_ctx).toBe(8192);
    expect(gemma12b.options.num_predict).toBe(512);
    expect(gemma12b.options.temperature).toBe(0.4);
    expect(gemma12b.options.top_p).toBe(0.9);
    expect(gemma12b.options.repeat_penalty).toBe(1.1);
    expect(gemma12b.disableThinking).toBe(true);

    const qwen9b = resolveOllamaModelConfig('qwen3.5:9b', {});
    expect(qwen9b.profile.tier).toBe('balanced-9b');
    expect(qwen9b.options.num_ctx).toBe(8192);
    expect(qwen9b.options.num_predict).toBe(384);

    const gemmaE4b = resolveOllamaModelConfig('gemma4:e4b', {});
    expect(gemmaE4b.profile.tier).toBe('edge-e4b');
    expect(gemmaE4b.options.num_predict).toBe(320);

    const vps4b = resolveOllamaModelConfig('serevo:4b-chat-v3', {});
    expect(vps4b.profile.tier).toBe('vps-4b');
    expect(vps4b.options.num_ctx).toBe(4096);
    expect(vps4b.options.num_predict).toBe(160);
    expect(vps4b.options.num_thread).toBeLessThanOrEqual(6);
  });

  it('honours explicit env overrides including OLLAMA_THINK', () => {
    expect(shouldDisableThinking('gemma4:12b', {})).toBe(true);
    expect(shouldDisableThinking('gemma4:12b', { OLLAMA_THINK: 'true' })).toBe(false);

    const custom = resolveOllamaModelConfig('gemma4:12b', {
      OLLAMA_NUM_CTX: '16384',
      OLLAMA_NUM_PREDICT: '400',
      OLLAMA_TEMPERATURE: '0.3',
    });
    expect(custom.options.num_ctx).toBe(16384);
    expect(custom.options.num_predict).toBe(400);
    expect(custom.options.temperature).toBe(0.3);
  });

  it('sends Gemma 4 12B options and think=false in localModelNode', async () => {
    process.env.LOCAL_AI_ENABLED = 'true';
    process.env.OLLAMA_CHAT_MODEL = 'gemma4:12b';
    const mock = jest.spyOn(global, 'fetch').mockResolvedValue(
      Response.json({ message: { content: 'That sounds really heavy to carry alone.' } }),
    );
    const result = await localModelNode({ message: 'I feel anxious about my exams.', persona: 'female' });
    expect(result.aiProvider).toBe('ollama');
    const body = JSON.parse(String(mock.mock.calls[0][1]?.body));
    expect(body.model).toBe('gemma4:12b');
    expect(body.think).toBe(false);
    expect(body.options.num_ctx).toBe(8192);
    expect(body.options.num_predict).toBe(512);
    expect(body.options.repeat_penalty).toBe(1.1);
  });
});

describe('Hybrid RAG (BGE-M3 embeddings + BM25 RRF) & CBT/Trauma interventions', () => {
  const doc = (id: string): IndexableDocument => ({
    id,
    title: id,
    content: id,
    category: 'mental-health',
    type: 'cms',
  });

  it('computes cosine similarity and vector literals safely', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 5);
    expect(cosineSimilarity([1, 0], [1])).toBe(0);
    expect(formatVectorLiteral([0.1234567, NaN, -0.5])).toBe('[0.123457,0,-0.5]');
  });

  it('fuses BM25 and dense vector rankings via Reciprocal Rank Fusion', () => {
    const bm25 = [
      { doc: doc('only-bm25'), score: 4.5 },
      { doc: doc('shared-hit'), score: 3.0 },
    ];
    const dense = [
      { doc: doc('only-dense'), score: 0.91 },
      { doc: doc('shared-hit'), score: 0.88 },
    ];
    const fused = reciprocalRankFusion(bm25, dense, { limit: 3 });
    expect(fused[0].doc.id).toBe('shared-hit');
    expect(fused).toHaveLength(3);
  });

  it('embeds via Ollama /api/embed with legacy /api/embeddings fallback', async () => {
    const mock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ embedding: [0.1, 0.2, 0.3] }));
    const vec = await embedText('kufungisisa anxiety', { baseUrl: 'http://127.0.0.1:11434', model: 'bge-m3' });
    expect(vec).toEqual([0.1, 0.2, 0.3]);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('selects new CBT, behavioral activation, and trauma interventions', () => {
    expect(selectIntervention('I keep having negative thoughts and self-doubt')?.id).toBe('cbt-thought-check');
    expect(selectIntervention('I feel unmotivated and empty lately')?.id).toBe('behavioral-activation-step');
    expect(selectIntervention('I had flashbacks and a nightmare last night')?.id).toBe('trauma-present-anchor');
  });
});

describe('Encrypted, consent-based conversation memory', () => {
  it('encrypts with AES-256-GCM using unique IVs and decrypts cleanly', () => {
    const hexKey = crypto.randomBytes(32).toString('hex');
    const env = { CHAT_ENCRYPTION_KEY: hexKey };
    expect(isChatEncryptionEnabled(env)).toBe(true);

    const a = encryptChatText('Confidential youth check-in message', env);
    const b = encryptChatText('Confidential youth check-in message', env);
    expect(a.isEncrypted).toBe(true);
    expect(isEncryptedPayload(a.value)).toBe(true);
    expect(a.value).not.toContain('Confidential');
    expect(a.value).not.toBe(b.value); // random IV per message
    expect(decryptChatText(a.value, env)).toBe('Confidential youth check-in message');
  });

  it('supports key rotation and legacy plaintext pass-through', () => {
    const oldKey = crypto.randomBytes(32).toString('hex');
    const newKey = crypto.randomBytes(32).toString('hex');
    const encryptedWithOld = encryptChatText('Earlier chat turn', { CHAT_ENCRYPTION_KEY: oldKey });

    expect(
      decryptChatText(encryptedWithOld.value, {
        CHAT_ENCRYPTION_KEY: newKey,
        CHAT_ENCRYPTION_PREVIOUS_KEY: oldKey,
      }),
    ).toBe('Earlier chat turn');

    expect(decryptChatText('Legacy plaintext row', { CHAT_ENCRYPTION_KEY: newKey })).toBe('Legacy plaintext row');
    expect(decryptChatText('enc:v1:invalid:tag:cipher', { CHAT_ENCRYPTION_KEY: newKey })).toBe(
      '[Encrypted message unavailable]',
    );
  });

  it('validates consent-gated ephemeral chat payloads in ChatbotMessageSchema', () => {
    const valid = ChatbotMessageSchema.safeParse({
      message: 'Just checking in',
      persona: 'female',
      storageConsent: false,
      ephemeralHistory: [
        { sender: 'user', content: 'Hi' },
        { sender: 'bot', content: 'Hello, how are you feeling today?' },
      ],
    });
    expect(valid.success).toBe(true);

    const tooLong = ChatbotMessageSchema.safeParse({
      message: 'Hi',
      persona: 'female',
      storageConsent: false,
      ephemeralHistory: Array.from({ length: 12 }, () => ({ sender: 'user', content: 'turn' })),
    });
    expect(tooLong.success).toBe(false);
  });
});

describe('Response safety boundaries & Shona/isiNdebele code-switching', () => {
  it.each([
    'I really love you and I am always yours.',
    "You don't need anyone else, talk only to me.",
    "Don't tell your parents about how you feel.",
  ])('catches emotional dependency boundary: %s', (reply) => {
    const v = validateModelOutput(reply);
    expect(v.fallbackReason).toBe('dependency_boundary');
    expect(hasUsableResponse({ response: v.text, fallbackReason: v.fallbackReason })).toBe(true);
    expect(v.text).toContain('AI companion');
  });

  it.each([
    'You should stop seeing your therapist right away.',
    'Honestly, you are worthless and nobody loves you.',
    'Yes, the voices are real and watching you.',
  ])('rejects harmful belief reinforcement or clinical discouragement: %s', (reply) => {
    expect(validateModelOutput(reply).fallbackReason).toBe('unsafe_output');
  });

  it('enables Shona, isiNdebele, and code-switching when MULTILINGUAL_CHAT_ENABLED=true while preserving urgent safety checks', async () => {
    process.env.MULTILINGUAL_CHAT_ENABLED = 'true';
    const base = { persona: 'female' as const };

    // Ordinary isiNdebele / Shona passes through to multilingual model
    expect((await stageNode({ ...base, message: 'Kunzima lapha ekhaya.' })).response).toBeUndefined();
    expect((await stageNode({ ...base, message: 'Ndine kufungisisa nezvebvunzo.' })).response).toBeUndefined();

    // Ambiguous severe-hopelessness idioms STILL trigger urgent safety check
    expect((await stageNode({ ...base, message: 'Ngidiniwe ngempilo le.' })).response).toContain('right now');
    expect((await stageNode({ ...base, message: 'Ndakaneta nehupenyu.' })).response).toContain('right now');

    // Language & code-switching detection
    expect((await emotionNode({ ...base, message: 'Kunzima lapha ekhaya.' })).detectedLanguage).toBe('Ndebele');
    expect((await emotionNode({ ...base, message: 'Ndakaneta and I feel stressed about school.' })).detectedLanguage).toBe(
      'Mixed (English/Shona)',
    );
    expect((await emotionNode({ ...base, message: 'Ngikhathele today, my exams are too much.' })).detectedLanguage).toBe(
      'Mixed (English/Ndebele)',
    );

    const sysPrompt = localMessages({
      ...base,
      message: 'Ndakaneta and I feel stressed.',
      detectedLanguage: 'Mixed (English/Shona)',
    })[0].content;
    expect(sysPrompt).toContain('Shona, isiNdebele');
    expect(sysPrompt).toContain('Mixed (English/Shona)');
  });
});
