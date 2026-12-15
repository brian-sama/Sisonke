import { boundaryReply } from './boundaryReply';
import { deterministicGreeting } from '../data/fallbacks';
import { SerevoGraphState } from '../types';

export async function stageNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  if (state.riskLevel === 'high') {
    return { conversationState: 'ESCALATE', personaMode: 'hardcoded_escalation' };
  }

  const boundary = boundaryReply(state.message);
  if (boundary) return { response: boundary, aiProvider: 'rules', conversationState: 'SUPPORT_OR_LISTEN' };

  const turnsElapsed = state.turnsElapsed || 0;
  if (turnsElapsed === 0 && /^(hi|hey|hello|mhoroi|mhoro|sawubona|sanibona|hie|howzit|eita|sharp\s*sharp|yo\b|sup\b)[\s!.,?]*$/i.test(state.message.trim())) {
    return {
      conversationState: 'INIT',
      response: deterministicGreeting(turnsElapsed),
      aiProvider: 'rules',
    };
  }

  if (state.detectedIntent === 'needs_listening') {
    return { conversationState: 'SUPPORT_OR_LISTEN', personaMode: 'gentle_listener' };
  }

  if (state.detectedIntent === 'closing') {
    return { conversationState: 'WIND_DOWN' };
  }

  if (state.detectedPrimaryEmotion === 'overwhelmed') {
    return { conversationState: 'GROUNDING', personaMode: 'grounding_presence' };
  }

  if (turnsElapsed < 4) {
    return { conversationState: 'EXPLORE' };
  }

  return { conversationState: 'SUPPORT_OR_LISTEN' };
}
