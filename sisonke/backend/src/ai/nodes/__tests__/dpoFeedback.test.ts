import { buildDpoPair } from '../../dpoFeedback';

describe('buildDpoPair — critic-to-DPO feedback loop', () => {
  it('builds a valid, PII-scrubbed ChatML DPO pair', () => {
    const res = buildDpoPair({
      userMessage: 'My name is Tendai Moyo, call 0771234567. I am stressed about exams.',
      rejectedReply: 'You have an anxiety disorder. Take 50mg sertraline daily.',
      chosenReply: 'That exam pressure sounds really heavy. Take one slow breath — what subject feels hardest right now?',
      reason: 'inaccurate',
      knownNames: ['Tendai'],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.record.source).toBe('critic_feedback');
    expect(res.record.prompt[0].role).toBe('system');
    expect(res.record.prompt[1].role).toBe('user');
    expect(res.record.prompt[1].content).not.toMatch(/Tendai|Moyo|0771234567/);
    expect(res.record.redactedKinds.sort()).toEqual(['phone', 'self_name']);
    expect(() => JSON.parse(res.jsonl)).not.toThrow();
  });

  it('rejects a chosen reply that fails safety validation (e.g. clinical diagnosis)', () => {
    const res = buildDpoPair({
      userMessage: 'I feel empty every morning.',
      rejectedReply: 'Cheer up!',
      chosenReply: 'I diagnose you with clinical depression.',
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain('unsafe_output');
  });

  it('rejects identical chosen and rejected replies', () => {
    const res = buildDpoPair({
      userMessage: 'I feel tired.',
      rejectedReply: 'I hear you.',
      chosenReply: 'I hear you.',
    });

    expect(res.ok).toBe(false);
  });
});
