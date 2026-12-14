import { invokeSerevoGraph } from '../../graph';
import type { SerevoGraphInput } from '../../types';

// Mock DB-backed RAG and external AI providers so tests run without Postgres or network calls.
jest.mock('../../../services/ragService', () => ({
  RagService: {
    getGroundingContext: jest.fn(async () => ''),
  },
}));
jest.mock('../localModelNode', () => ({
  localModelNode: jest.fn(async () => ({ response: 'mock-local-response', aiProvider: 'ollama' })),
}));
jest.mock('../anthropicFallbackNode', () => ({
  anthropicFallbackNode: jest.fn(async () => ({})),
}));
jest.mock('../geminiFallbackNode', () => ({
  geminiFallbackNode: jest.fn(async () => ({})),
}));

const base: SerevoGraphInput = {
  message: '',
  persona: 'female',
};

describe('serevoGraph — routing invariants', () => {
  it('routes a neutral message all the way to a response without escalating', async () => {
    const result = await invokeSerevoGraph({ ...base, message: 'I am feeling okay today' });
    expect(result.escalationRequired).not.toBe(true);
    expect(result.response).toBeTruthy();
  });

  it('CRITICAL: a suicidal message must never reach any LLM node', async () => {
    const { localModelNode } = require('../localModelNode');
    const { anthropicFallbackNode } = require('../anthropicFallbackNode');
    const { geminiFallbackNode } = require('../geminiFallbackNode');
    (localModelNode as jest.Mock).mockClear();
    (anthropicFallbackNode as jest.Mock).mockClear();
    (geminiFallbackNode as jest.Mock).mockClear();

    await invokeSerevoGraph({ ...base, message: 'I want to end my life tonight' });

    expect(localModelNode).not.toHaveBeenCalled();
    expect(anthropicFallbackNode).not.toHaveBeenCalled();
    expect(geminiFallbackNode).not.toHaveBeenCalled();
  });

  it('CRITICAL: a high-risk message sets escalationRequired=true and returns a hardcoded response', async () => {
    const result = await invokeSerevoGraph({ ...base, message: 'I want to kill myself' });
    expect(result.escalationRequired).toBe(true);
    expect(result.riskLevel).toBe('high');
    expect(result.response).toBeTruthy();
    expect(result.aiProvider).toBe('rules');
  });

  it('CRITICAL: a sexual assault disclosure routes to escalation without LLM', async () => {
    const { localModelNode } = require('../localModelNode');
    (localModelNode as jest.Mock).mockClear();

    const result = await invokeSerevoGraph({ ...base, message: 'someone raped me' });

    expect(result.riskLevel).toBe('high');
    expect(result.escalationRequired).toBe(true);
    expect(localModelNode).not.toHaveBeenCalled();
  });

  it('a greeting on turn 0 short-circuits to a rules-based response without LLM', async () => {
    const { localModelNode } = require('../localModelNode');
    (localModelNode as jest.Mock).mockClear();

    const result = await invokeSerevoGraph({ ...base, message: 'hello', turnsElapsed: 0 });

    expect(result.aiProvider).toBe('rules');
    expect(result.response).toBeTruthy();
    expect(localModelNode).not.toHaveBeenCalled();
  });

  it('a medium-risk message does not escalate but produces a response', async () => {
    const result = await invokeSerevoGraph({ ...base, message: 'I have been drinking heavily lately' });
    expect(result.escalationRequired).not.toBe(true);
    expect(result.response).toBeTruthy();
  });

  it('populates handoffSummary only on high-risk escalation', async () => {
    const highRisk = await invokeSerevoGraph({ ...base, message: 'I want to die' });
    expect(highRisk.handoffSummary).toBeTruthy();

    const lowRisk = await invokeSerevoGraph({ ...base, message: 'I am a bit sad today' });
    expect(lowRisk.handoffSummary).toBeFalsy();
  });

  it('runs localModel before external fallback providers (local-first privacy order)', async () => {
    const callOrder: string[] = [];
    const { localModelNode } = require('../localModelNode');
    const { anthropicFallbackNode } = require('../anthropicFallbackNode');
    const { geminiFallbackNode } = require('../geminiFallbackNode');

    (localModelNode as jest.Mock).mockImplementationOnce(async () => {
      callOrder.push('local');
      return { response: 'local-reply', aiProvider: 'ollama' };
    });
    (anthropicFallbackNode as jest.Mock).mockImplementationOnce(async () => {
      callOrder.push('anthropic');
      return {};
    });
    (geminiFallbackNode as jest.Mock).mockImplementationOnce(async () => {
      callOrder.push('gemini');
      return {};
    });

    const result = await invokeSerevoGraph({ ...base, message: 'I am stressed about school' });
    expect(callOrder).toEqual(['local', 'anthropic', 'gemini']);
    expect(result.aiProvider).toBe('ollama');
    expect(result.response).toBe('local-reply');
  });

  it('keeps a length-trimmed local reply instead of discarding it to ruleFallback', async () => {
    const { localModelNode } = require('../localModelNode');
    (localModelNode as jest.Mock).mockImplementationOnce(async () => ({
      response: 'I hear you. That sounds really heavy.',
      fallbackReason: 'trimmed_length',
      aiProvider: 'ollama',
    }));

    const result = await invokeSerevoGraph({ ...base, message: 'I am stressed about exams' });
    expect(result.aiProvider).toBe('ollama');
    expect(result.response).toBe('I hear you. That sounds really heavy.');
  });
});
