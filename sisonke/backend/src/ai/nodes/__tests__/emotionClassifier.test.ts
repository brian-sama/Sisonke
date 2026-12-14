import { classifyEmotion, EMOTION_LABELS } from '../../emotionClassifier';
import { emotionNode } from '../emotionNode';
import type { ChatHistoryItem } from '../../types';

const u = (content: string): ChatHistoryItem => ({ sender: 'user', content });
const b = (content: string): ChatHistoryItem => ({ sender: 'bot', content });

describe('classifyEmotion — probabilistic classifier with negation & history', () => {
  it('returns a normalised probability distribution summing to ~1', () => {
    const res = classifyEmotion('I feel so sad and lonely today');
    expect(res.primaryEmotion).toBe('sad');
    expect(res.confidence).toBeGreaterThanOrEqual(0.5);
    const total = EMOTION_LABELS.reduce((sum, l) => sum + res.scores[l], 0);
    expect(total).toBeCloseTo(1, 2);
  });

  it('returns unclear with 0 confidence on neutral text', () => {
    const res = classifyEmotion('I had lunch with my cousin');
    expect(res.primaryEmotion).toBe('unclear');
    expect(res.confidence).toBe(0);
  });

  it('handles English negation ("not sad anymore", "no longer anxious")', () => {
    const notSad = classifyEmotion("I'm not sad anymore");
    expect(notSad.primaryEmotion).toBe('relieved_or_closing');
    expect(notSad.negatedCues).toContain('sad');

    const notAnxious = classifyEmotion('I am no longer anxious about the test');
    expect(notAnxious.primaryEmotion).not.toBe('overwhelmed');
    expect(notAnxious.negatedCues).toContain('anxious');
  });

  it('scopes negation to a single clause ("not tired, but furious")', () => {
    const res = classifyEmotion('I am not tired, but I am furious about what happened');
    expect(res.primaryEmotion).toBe('frustrated');
    expect(res.negatedCues).toContain('tired');
    expect(res.negatedCues).not.toContain('furious');
  });

  it('handles Shona negation ("handisi kuneta")', () => {
    const res = classifyEmotion('Handisi kuneta nhasi');
    expect(res.primaryEmotion).not.toBe('exhausted');
    expect(res.negatedCues).toContain('kuneta');
  });

  it('recognises Shona grief/sadness and rumination expressions', () => {
    expect(classifyEmotion('Ndakasuruvara zvakanyanya').primaryEmotion).toBe('sad');
    expect(classifyEmotion('Ndinochema zuva nezuva').primaryEmotion).toBe('sad');
    expect(classifyEmotion('Ndiri kuita kufungisisa').primaryEmotion).toBe('overwhelmed');
  });

  it('carries emotional state across short follow-up turns from history', () => {
    const history: ChatHistoryItem[] = [
      u('I am so anxious and overwhelmed about my O level exams'),
      b('That sounds heavy. What is sitting on your chest most?'),
    ];
    const followUp = classifyEmotion("yeah it's been like that all week", history);
    expect(followUp.primaryEmotion).toBe('overwhelmed');
    expect(followUp.confidence).toBeGreaterThanOrEqual(0.4);
  });

  it('lets current relief/closing override older distress in history', () => {
    const history: ChatHistoryItem[] = [
      u('I feel so sad and empty inside'),
      b('I am right here with you.'),
    ];
    const closing = classifyEmotion('Thanks, I feel much better now', history);
    expect(closing.primaryEmotion).toBe('relieved_or_closing');
  });

  it('surfaces confidence and scores through emotionNode', async () => {
    const out = await emotionNode({
      message: 'I am panicking and my heart is racing',
      persona: 'female',
    });
    expect(out.detectedPrimaryEmotion).toBe('overwhelmed');
    expect(out.emotionConfidence).toBeGreaterThan(0.6);
    expect(out.emotionScores?.overwhelmed).toBe(out.emotionConfidence);
  });
});
