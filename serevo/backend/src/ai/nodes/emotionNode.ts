import { matchLocalExpressions } from '../data/localExpressions';
import { classifyEmotion } from '../emotionClassifier';
import { SerevoGraphState, PersonaMode } from '../types';

function inferIntent(message: string) {
  const text = message.toLowerCase();
  if (/\b(?:just listen|no advice|don.t (?:give me|want) advice|just vent)\b/.test(text)) return 'needs_listening';
  if (/\b(help|what do i do|advice|how can i)\b/.test(text)) return 'seeking_support';
  if (/\b(vent|listen|hear me|talk)\b/.test(text)) return 'needs_listening';
  if (/^(?:(?:thanks|thank you|bye|go now|i need to go now|see you later|later|goodnight|mazvita|ngiyabonga|siyabonga)[\s!.,?]*)+$/.test(text.trim())) return 'closing';
  return 'sharing_feelings';
}

function modeForEmotion(emotion: string, localMode?: PersonaMode): PersonaMode {
  if (localMode) return localMode;
  if (emotion === 'exhausted' || emotion === 'sad') return 'gentle_listener';
  if (emotion === 'overwhelmed') return 'grounding_presence';
  return 'warm_validation';
}

export async function emotionNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  const matches = matchLocalExpressions(state.message);
  const classification = classifyEmotion(state.message, state.history);
  const detectedPrimaryEmotion = classification.primaryEmotion;
  const detectedIntent = inferIntent(state.message);
  const firstMatch = matches[0];

  return {
    detectedPrimaryEmotion,
    emotionConfidence: classification.confidence,
    emotionScores: classification.scores,
    detectedIntent,
    detectedLanguage: firstMatch?.language || 'unknown',
    matchedLocalExpressions: matches,
    personaMode: modeForEmotion(detectedPrimaryEmotion, firstMatch?.targetMode),
    culturalContextNote: matches
      .map((match) => `The user used "${match.phrase}" (${match.language}), meaning "${match.literal}". Emotional weight: ${match.emotionalWeight}`)
      .join('\n'),
  };
}
