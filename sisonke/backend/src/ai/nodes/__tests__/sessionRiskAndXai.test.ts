import { evaluateSessionRisk } from '../../sessionRisk';
import { buildDecisionTrace, invokeSerevoGraph } from '../../graph';
import type { ChatHistoryItem, SerevoGraphInput } from '../../types';

jest.mock('../../../services/ragService', () => ({
  RagService: {
    getGroundingResult: jest.fn(async () => ({
      context: 'SOURCE [CMS]: Coping with Exam Stress\nCATEGORY: mental_health\nCONTENT: Take it one step at a time.',
      sources: [{ id: 'zw-exam-stress', title: 'Coping with Exam Stress', category: 'mental_health', score: 4 }],
    })),
    getGroundingContext: jest.fn(async () => 'SOURCE [CMS]: Coping with Exam Stress'),
  },
}));
jest.mock('../localModelNode', () => ({
  localModelNode: jest.fn(async () => ({ response: 'I hear you, friend.', aiProvider: 'ollama' })),
}));
jest.mock('../anthropicFallbackNode', () => ({
  anthropicFallbackNode: jest.fn(async () => ({})),
}));
jest.mock('../geminiFallbackNode', () => ({
  geminiFallbackNode: jest.fn(async () => ({})),
}));

const u = (content: string): ChatHistoryItem => ({ sender: 'user', content });
const b = (content: string): ChatHistoryItem => ({ sender: 'bot', content });

describe('evaluateSessionRisk — session-level risk belief', () => {
  it('stays low on neutral messages', () => {
    const res = evaluateSessionRisk({
      message: 'I have exams next week',
      history: [u('Hi'), b('Hello'), u('Just studying'), b('Good luck')],
    });
    expect(res.level).toBe('low');
    expect(res.recentAmberCount).toBe(0);
    expect(res.sessionRiskScore).toBe(0);
  });

  it('tracks 1 and 2 amber turns as medium with increasing risk score', () => {
    const one = evaluateSessionRisk({ message: 'I feel so hopeless today' });
    expect(one.level).toBe('medium');
    expect(one.recentAmberCount).toBe(1);
    expect(one.sessionRiskScore).toBe(0.35);
    expect(one.matchedTerm).toBe('hopeless');

    const two = evaluateSessionRisk({
      message: 'I feel empty inside',
      history: [u('I feel so hopeless today'), b('I hear you')],
    });
    expect(two.level).toBe('medium');
    expect(two.recentAmberCount).toBe(2);
    expect(two.sessionRiskScore).toBe(0.65);
  });

  it('escalates to high (sustained_amber_distress) on 3 amber turns within 5 user turns', () => {
    const history: ChatHistoryItem[] = [
      u('I feel so hopeless lately'),
      b('I hear you'),
      u('School is busy'),
      b('Tell me more'),
      u("I can't cope anymore"),
      b('Take a slow breath'),
    ];
    const res = evaluateSessionRisk({ message: 'I feel numb inside', history });
    expect(res.level).toBe('high');
    expect(res.escalationReason).toBe('sustained_amber_distress');
    expect(res.recentAmberCount).toBe(3);
    expect(res.sessionRiskScore).toBe(0.9);
  });

  it('does not count amber turns older than the 5-user-turn window', () => {
    const history: ChatHistoryItem[] = [
      u('I feel so hopeless'), // 5th prior user turn -> outside 4-prior + 1-current window
      b('I hear you'),
      u('Had a nap'),
      b('Glad you rested'),
      u('Talked to my sister'),
      b('That sounds good'),
      u('Feeling a bit calmer'),
      b('Good to hear'),
      u('I feel empty inside'), // 1st amber in window
      b('I am here'),
    ];
    const res = evaluateSessionRisk({ message: 'I feel numb inside', history }); // 2nd amber in window
    expect(res.level).toBe('medium');
    expect(res.recentAmberCount).toBe(2);
    expect(res.escalationReason).toBeUndefined();
  });

  it('enforces a monotonic high latch once a session reaches high risk', () => {
    const fromPrior = evaluateSessionRisk({
      message: 'okay thanks',
      priorRiskLevel: 'high',
    });
    expect(fromPrior.level).toBe('high');
    expect(fromPrior.escalationReason).toBe('prior_session_high');

    const fromHistory = evaluateSessionRisk({
      message: 'nevermind I am fine',
      history: [u('I want to kill myself'), b('Emergency contacts')],
    });
    expect(fromHistory.level).toBe('high');
    expect(fromHistory.escalationReason).toBe('prior_session_high');
    expect(fromHistory.route).toBe('self_harm');
  });

  it('ignores bot messages when counting amber signals', () => {
    const history: ChatHistoryItem[] = [
      u('Hi'),
      b('It is okay if you feel hopeless or depressed sometimes'),
      u('Thanks'),
      b('Even if you feel empty inside or numb inside'),
    ];
    const res = evaluateSessionRisk({ message: 'I feel hopeless', history });
    expect(res.level).toBe('medium');
    expect(res.recentAmberCount).toBe(1);
  });
});

describe('serevoGraph — sustained distress escalation & XAI decision trace', () => {
  const base: SerevoGraphInput = { message: '', persona: 'female' };

  it('escalates 3 amber turns in 5 without calling any LLM and explains why in handoffSummary', async () => {
    const { localModelNode } = require('../localModelNode');
    (localModelNode as jest.Mock).mockClear();

    const result = await invokeSerevoGraph({
      ...base,
      message: 'I feel numb inside',
      turnsElapsed: 4,
      history: [
        u('I feel so hopeless lately'),
        b('I hear you'),
        u("I can't cope with anything"),
        b('I am here'),
      ],
    });

    expect(result.riskLevel).toBe('high');
    expect(result.escalationRequired).toBe(true);
    expect(result.escalationReason).toBe('sustained_amber_distress');
    expect(result.aiProvider).toBe('rules');
    expect(localModelNode).not.toHaveBeenCalled();
    expect(result.handoffSummary).toContain('sustained_amber_distress');
    expect(result.handoffSummary).toContain('recentAmberTurns=3');
    expect(result.handoffSummary).toContain('Trigger:');
  });

  it('builds a structured XAI decision trace with retrieved RAG sources and provider', async () => {
    const result = await invokeSerevoGraph({
      ...base,
      message: 'I am stressed about my exam results',
      turnsElapsed: 1,
    });

    const trace = buildDecisionTrace(result);
    expect(trace.riskLevel).toBe('low');
    expect(trace.recentAmberCount).toBe(0);
    expect(trace.sessionRiskScore).toBe(0);
    expect(trace.aiProvider).toBe('ollama');
    expect(trace.retrievedSourceIds).toEqual(['zw-exam-stress']);
    expect(trace.retrievedSourceTitles).toEqual(['Coping with Exam Stress']);
  });
});
