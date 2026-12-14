import { detectRisk, RiskDetection, RiskLevel } from '../services/riskService';
import type { SafetyRoute } from '../data/zimbabweRagKnowledge';
import type { ChatHistoryItem } from './types';

/**
 * Session-level risk belief (SCS 4101 Topic 1: model-based agent in a partially
 * observable, sequential environment; Topic 9: accumulating belief over turns).
 *
 * Rules:
 *  1. Monotonic red latch: once a session reaches `high`, it never auto-decays to
 *     `low` or `medium` within the same session.
 *  2. Sustained distress accumulation: >= 3 amber (medium) user turns within the
 *     last 5 user turns escalates the session to `high` (`sustained_amber_distress`)
 *     so a human counselor is brought in.
 *  3. Otherwise, the current turn's detection applies (preserving `medium` if the
 *     current turn is amber).
 */

export type EscalationReason =
  | 'current_message_red'
  | 'prior_session_high'
  | 'sustained_amber_distress';

export type SessionRiskBelief = {
  level: RiskLevel;
  route?: SafetyRoute;
  matchedTerm?: string;
  escalationReason?: EscalationReason;
  /** Number of user turns with amber/red signals in the recent 5-turn window (including current). */
  recentAmberCount: number;
  /** Interpretable 0..1 risk belief score for counselor explainability. */
  sessionRiskScore: number;
};

const WINDOW_USER_TURNS = 5;
const AMBER_ESCALATION_THRESHOLD = 3;

export function evaluateSessionRisk(input: {
  message: string;
  history?: ChatHistoryItem[];
  priorRiskLevel?: RiskLevel;
}): SessionRiskBelief {
  const current: RiskDetection = detectRisk(input.message);

  // Inspect up to (WINDOW_USER_TURNS - 1) prior user messages plus the current message.
  const priorUserMessages = (input.history || [])
    .filter((h) => h.sender === 'user')
    .slice(-(WINDOW_USER_TURNS - 1));

  const priorDetections = priorUserMessages.map((m) => detectRisk(m.content));
  const priorHadHigh =
    input.priorRiskLevel === 'high' || priorDetections.some((d) => d.level === 'high');

  const recentAmberCount =
    priorDetections.filter((d) => d.level === 'medium' || d.level === 'high').length +
    (current.level === 'medium' || current.level === 'high' ? 1 : 0);

  // 1. Current message is an immediate red crisis.
  if (current.level === 'high') {
    return {
      level: 'high',
      route: current.route,
      matchedTerm: current.matchedTerm,
      escalationReason: 'current_message_red',
      recentAmberCount,
      sessionRiskScore: 1,
    };
  }

  // 2. Monotonic latch: session already reached high risk earlier.
  if (priorHadHigh) {
    const lastHigh = [...priorDetections].reverse().find((d) => d.level === 'high');
    return {
      level: 'high',
      route: lastHigh?.route,
      matchedTerm: lastHigh?.matchedTerm,
      escalationReason: 'prior_session_high',
      recentAmberCount,
      sessionRiskScore: 1,
    };
  }

  // 3. Sustained amber distress across turns: 3+ amber signals in the last 5 user turns.
  if (recentAmberCount >= AMBER_ESCALATION_THRESHOLD) {
    const lastAmber =
      current.level === 'medium'
        ? current
        : [...priorDetections].reverse().find((d) => d.level === 'medium');
    return {
      level: 'high',
      route: lastAmber?.route || 'self_harm',
      matchedTerm: lastAmber?.matchedTerm
        ? `${lastAmber.matchedTerm} (${recentAmberCount} amber turns in last ${WINDOW_USER_TURNS})`
        : `${recentAmberCount} amber turns in last ${WINDOW_USER_TURNS}`,
      escalationReason: 'sustained_amber_distress',
      recentAmberCount,
      sessionRiskScore: 0.9,
    };
  }

  // 4. Medium risk (current turn is amber, or 2 amber turns in window).
  if (current.level === 'medium' || recentAmberCount >= 2) {
    const lastAmber =
      current.level === 'medium'
        ? current
        : [...priorDetections].reverse().find((d) => d.level === 'medium');
    return {
      level: 'medium',
      route: lastAmber?.route,
      matchedTerm: lastAmber?.matchedTerm,
      recentAmberCount,
      sessionRiskScore: recentAmberCount >= 2 ? 0.65 : 0.35,
    };
  }

  // 5. Caller-supplied medium (e.g. session was previously amber) or low.
  if (input.priorRiskLevel === 'medium') {
    return {
      level: 'medium',
      recentAmberCount,
      sessionRiskScore: 0.35,
    };
  }

  return {
    level: 'low',
    recentAmberCount,
    sessionRiskScore: 0,
  };
}
