import { redactForExternalProvider, redactPII } from '../../privacy';
import { anthropicFallbackNode } from '../anthropicFallbackNode';
import { geminiFallbackNode } from '../geminiFallbackNode';
import { generateAnthropicFallback } from '../../../services/anthropicService';
import { generateGeminiFallback } from '../../../services/geminiService';

jest.mock('../../../services/anthropicService', () => ({
  generateAnthropicFallback: jest.fn(async () => 'I hear you, friend.'),
}));
jest.mock('../../../services/geminiService', () => ({
  generateGeminiFallback: jest.fn(async () => 'I hear you, friend.'),
}));

describe('redactPII — data minimisation before external LLM calls', () => {
  it.each([
    ['call me on +263 77 123 4567 tonight', '+263 77 123 4567'],
    ['my number is 0771234567', '0771234567'],
    ['whatsapp 077-123-4567', '077-123-4567'],
    ['email me at tendai.moyo@example.co.zw', 'tendai.moyo@example.co.zw'],
    ['my ID is 63-123456A78', '63-123456A78'],
    ['check https://instagram.com/rudo_m', 'https://instagram.com/rudo_m'],
    ['follow me @rudo_m', '@rudo_m'],
  ])('removes "%s"', (input, secret) => {
    const { text } = redactPII(input);
    expect(text).not.toContain(secret);
  });

  it('removes self-introduced names in English, Shona and Ndebele', () => {
    expect(redactPII('Hi, my name is Tendai Moyo and I feel sad').text).toBe('Hi, my name is [name] and I feel sad');
    expect(redactPII('Ndinonzi Rudo, ndakaneta').text).toBe('Ndinonzi [name], ndakaneta');
    expect(redactPII('Igama lami ngu Sipho').text).toBe('Igama lami ngu [name]');
  });

  it('removes the known preferred name wherever it appears', () => {
    const { text } = redactPII('Rudo here. People call me rudo at school', { knownNames: ['Rudo'] });
    expect(text.toLowerCase()).not.toContain('rudo');
  });

  it('removes school names', () => {
    expect(redactPII('I am in Form 4 at Prince Edward High School').text).toBe('I am in Form 4 at [school]');
  });

  it('leaves ordinary emotional content untouched', () => {
    const msg = 'I am stressed about my O level results and ndakaneta. I failed 2 subjects.';
    expect(redactPII(msg).text).toBe(msg);
  });

  it('reports what kinds of data were removed (for audit logs, never the values)', () => {
    const { redactedKinds } = redactPII('my name is Tendai, call 0771234567');
    expect(redactedKinds.sort()).toEqual(['phone', 'self_name']);
  });
});

describe('redactForExternalProvider', () => {
  it('redacts message and history and drops the preferred name', () => {
    const out = redactForExternalProvider({
      message: 'Thanks Chipo, my number is 0771234567',
      history: [{ sender: 'user' as const, content: 'I am Chipo from Mabelreign Girls High' }],
      preferredName: 'Chipo',
    });
    expect(out.preferredName).toBeUndefined();
    expect(out.message).not.toMatch(/chipo|0771234567/i);
    expect(out.history![0].content).not.toMatch(/chipo|mabelreign/i);
  });

  it('does not redact lowercase phrases after "call me" (e.g. "call me later")', () => {
    const { text } = redactPII('Please call me later if you can');
    expect(text).toBe('Please call me later if you can');
  });
});

describe('external fallback nodes — PII redaction & local-first skip', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.EXTERNAL_AI_FALLBACK_ENABLED = 'true';
    (generateAnthropicFallback as jest.Mock).mockClear();
    (generateGeminiFallback as jest.Mock).mockClear();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('skips external providers when local model already produced a usable (or trimmed) reply', async () => {
    await anthropicFallbackNode({
      message: 'I feel tired',
      persona: 'female',
      response: 'Local reply.',
      fallbackReason: 'trimmed_length',
    });
    await geminiFallbackNode({
      message: 'I feel tired',
      persona: 'female',
      response: 'Local reply.',
    });
    expect(generateAnthropicFallback).not.toHaveBeenCalled();
    expect(generateGeminiFallback).not.toHaveBeenCalled();
  });

  it('redacts PII before calling Anthropic and Gemini', async () => {
    const state = {
      message: 'My name is Tendai Moyo, call me on +263 77 123 4567',
      persona: 'male' as const,
      preferredName: 'Tendai',
      history: [{ sender: 'user' as const, content: 'I go to Prince Edward High School' }],
    };

    await anthropicFallbackNode(state);
    await geminiFallbackNode(state);

    for (const mockFn of [generateAnthropicFallback, generateGeminiFallback]) {
      expect(mockFn).toHaveBeenCalledTimes(1);
      const arg = (mockFn as jest.Mock).mock.calls[0][0];
      expect(arg.preferredName).toBeUndefined();
      expect(arg.message).not.toMatch(/Tendai|Moyo|263|4567/);
      expect(arg.history[0].content).not.toMatch(/Prince Edward/);
    }
  });
});
