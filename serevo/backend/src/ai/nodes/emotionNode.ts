import { matchLocalExpressions } from '../data/localExpressions';
import { classifyEmotion } from '../emotionClassifier';
import { SerevoGraphState, PersonaMode } from '../types';

const SHONA_TOKENS = /\b(?:mhoroi|mhoro|makadini|ndakaneta|ndine|ndakatya|ndiri|zvinorema|zvakaoma|kufungisisa|kumusha|hapana|yechikoro|ndinochema|ndakasuruvara|mazvita|rubatsiro|hupenyu)\b/i;
const NDEBELE_TOKENS = /\b(?:sawubona|sanibona|unjani|ngikhathele|ngidiniwe|ngiyesaba|angisafuni|kunzima|ekhaya|ukuthi|ngenzenjani|ngiyabonga|siyabonga|uncedo|inhliziyo|ibuhlungu|impilo|ngempilo)\b/i;
const ENGLISH_TOKENS = /\b(?:i|my|the|and|feel|feeling|am|about|want|need|help|today|school|exams|stressed|anxious|sad|tired|family|friend|please)\b/i;

function detectConversationLanguage(message: string, firstMatchLanguage?: string): string {
  const hasShona = SHONA_TOKENS.test(message);
  const hasNdebele = NDEBELE_TOKENS.test(message);
  const hasEnglish = ENGLISH_TOKENS.test(message);

  if ((hasShona || hasNdebele) && hasEnglish) {
    if (hasShona && hasNdebele) return 'Mixed (English/Shona/Ndebele)';
    return hasShona ? 'Mixed (English/Shona)' : 'Mixed (English/Ndebele)';
  }
  if (hasShona && hasNdebele) return 'Mixed (Shona/Ndebele)';
  if (hasShona) return 'Shona';
  if (hasNdebele) return 'Ndebele';
  if (firstMatchLanguage) return firstMatchLanguage;
  if (hasEnglish) return 'English';
  return 'unknown';
}

function inferIntent(message: string) {
  const text = message.toLowerCase();
  if (/\b(?:just listen|no advice|don.t (?:give me|want) advice|just vent)\b/.test(text)) return 'needs_listening';
  if (/\b(help|what do i do|advice|how can i|rubatsiro|uncedo|ngenzenjani)\b/.test(text)) return 'seeking_support';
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
    detectedLanguage: detectConversationLanguage(state.message, firstMatch?.language),
    matchedLocalExpressions: matches,
    personaMode: modeForEmotion(detectedPrimaryEmotion, firstMatch?.targetMode),
    culturalContextNote: matches
      .map((match) => `The user used "${match.phrase}" (${match.language}), meaning "${match.literal}". Emotional weight: ${match.emotionalWeight}`)
      .join('\n'),
  };
}
