import { generateAnthropicFallback } from '../../services/anthropicService';
import { SerevoGraphState } from '../types';
import { validateModelOutput } from '../validation';
import { hasUsableResponse } from '../responseStatus';
import { redactForExternalProvider } from '../privacy';

export async function anthropicFallbackNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  if (state.riskLevel === 'high') return {};
  if (hasUsableResponse(state)) return {};
  if (process.env.EXTERNAL_AI_FALLBACK_ENABLED !== 'true') return {};
  if (!process.env.ANTHROPIC_API_KEY) return {};

  // Data minimisation: strip phone numbers, emails, IDs, names before leaving our servers.
  const safe = redactForExternalProvider({
    message: state.message,
    history: state.history,
    preferredName: state.preferredName,
  });

  const anthropicReply = await generateAnthropicFallback({
    message: safe.message,
    history: safe.history,
    persona: state.persona,
    riskLevel: state.riskLevel || 'low',
    approvedContext: state.approvedContext,
    detectedPrimaryEmotion: state.detectedPrimaryEmotion,
    detectedIntent: state.detectedIntent,
    personaMode: state.personaMode,
    culturalContextNote: state.culturalContextNote,
    interventionText: state.interventionText,
    preferredName: safe.preferredName,
    conversationState: state.conversationState,
  });

  if (!anthropicReply) return {};

  const validated = validateModelOutput(anthropicReply);
  return {
    response: validated.text,
    fallbackReason: validated.fallbackReason,
    aiProvider: 'anthropic',
    piiRedactedKinds: safe.redactedKinds.length > 0 ? safe.redactedKinds : undefined,
  };
}
