import { safeBotReply } from '../../services/riskService';
import { zimbabweEmergencyContacts } from '../../data/zimbabweRagKnowledge';
import { SerevoGraphState } from '../types';

function sustainedDistressReply(persona: 'male' | 'female') {
  const friend = 'friend';
  const contacts = ['zw-friendship-bench', 'zw-childline-116']
    .map((id) => zimbabweEmergencyContacts.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => `${c!.name}: ${c!.phoneNumber}`)
    .join('\n');

  return [
    `Thank you for staying honest with me, ${friend}. You have been carrying a lot of heavy moments in this conversation, and you deserve real human support right now.`,
    'I have flagged this chat so a live counselor can check in with you. You can also reach out directly to someone trained to listen:',
    contacts,
  ].join('\n\n');
}

export async function counselorEscalationNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  const riskLevel = state.riskLevel || 'high';
  const replyText =
    state.escalationReason === 'sustained_amber_distress'
      ? sustainedDistressReply(state.persona)
      : safeBotReply(state.message, riskLevel, state.persona).text;

  const reasonLabel = state.escalationReason || 'current_message_red';
  const triggerLine = state.matchedRuleTerm
    ? `Trigger: route=${state.riskRoute || 'unspecified'}, matched="${state.matchedRuleTerm}"`
    : state.riskRoute
      ? `Trigger: route=${state.riskRoute}`
      : '';
  const sessionLine =
    state.recentAmberCount !== undefined || state.sessionRiskScore !== undefined
      ? `Session risk belief: score=${(state.sessionRiskScore ?? 1).toFixed(2)}, recentAmberTurns=${state.recentAmberCount ?? 0}`
      : '';

  return {
    response: replyText,
    escalationRequired: riskLevel === 'high',
    personaMode: 'hardcoded_escalation',
    conversationState: 'ESCALATE',
    aiProvider: 'rules',
    safetySource: 'rules',
    handoffSummary: [
      `Risk level: ${riskLevel} (${reasonLabel})`,
      triggerLine,
      sessionLine,
      `Primary emotion: ${state.detectedPrimaryEmotion || 'unknown'} | Language: ${state.detectedLanguage || 'unknown'}`,
      `User message: ${state.message.slice(0, 500)}`,
      state.culturalContextNote ? `Cultural context: ${state.culturalContextNote.slice(0, 500)}` : '',
    ].filter(Boolean).join('\n'),
  };
}
