import { evaluateSessionRisk } from '../sessionRisk';
import { SerevoGraphState } from '../types';

export async function safetyNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  // Always run fresh detection over the current message and recent session turns.
  // Never let the caller downgrade a high-risk state; 3+ amber turns in 5 user turns escalate.
  const belief = evaluateSessionRisk({
    message: state.message,
    history: state.history,
    priorRiskLevel: state.riskLevel,
  });

  return {
    riskLevel: belief.level,
    riskRoute: belief.route,
    matchedRuleTerm: belief.matchedTerm,
    escalationReason: belief.escalationReason,
    recentAmberCount: belief.recentAmberCount,
    sessionRiskScore: belief.sessionRiskScore,
    escalationRequired: belief.level === 'high',
    safetySource: 'rules',
    conversationState: belief.level === 'high' ? 'ESCALATE' : state.conversationState,
  };
}
