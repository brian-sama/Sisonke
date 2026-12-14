import { generateGeminiFallback } from '../../services/geminiService';
import { SerevoGraphState } from '../types';
import { validateModelOutput } from '../validation';
import { hasUsableResponse } from '../responseStatus';
import { redactForExternalProvider } from '../privacy';

export async function geminiFallbackNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  if (state.riskLevel === 'high') return {};
  if (hasUsableResponse(state)) return {};
  if (process.env.EXTERNAL_AI_FALLBACK_ENABLED !== 'true') return {};
  if (!process.env.GEMINI_API_KEY) return {};

  // Data minimisation: strip phone numbers, emails, IDs, names before leaving our servers.
  const safe = redactForExternalProvider({
    message: state.message,
    history: state.history,
    preferredName: state.preferredName,
  });

  const geminiReply = await generateGeminiFallback({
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

  if (!geminiReply) return {};
  const validated = validateModelOutput(geminiReply);
  return {
    response: validated.text,
    fallbackReason: validated.fallbackReason,
    aiProvider: 'gemini',
    piiRedactedKinds: safe.redactedKinds.length > 0 ? safe.redactedKinds : undefined,
  };
}
