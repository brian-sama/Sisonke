import { RiskLevel } from '../services/riskService';
import type { SafetyRoute } from '../data/zimbabweRagKnowledge';
import type { EscalationReason } from './sessionRisk';
import type { EmotionDistribution } from './emotionClassifier';

export type ConversationState =
  | 'INIT'
  | 'EXPLORE'
  | 'SUPPORT_OR_LISTEN'
  | 'GROUNDING'
  | 'WIND_DOWN'
  | 'ESCALATE';

export type PersonaMode =
  | 'gentle_listener'
  | 'warm_validation'
  | 'grounding_presence'
  | 'practical_support'
  | 'hardcoded_escalation';

export type LocalExpressionMatch = {
  phrase: string;
  language: string;
  literal: string;
  emotionalWeight: string;
  targetMode: PersonaMode;
  suggestedResponseStyle: string;
};

export type ChatHistoryItem = {
  sender: 'user' | 'bot';
  content: string;
};

export type SerevoGraphInput = {
  mode?: 'listen'|'think'|'auto'|'distract';
  memory?: Partial<Record<'nickname'|'preference'|'interests'|'goal'|'event',string>>;
  userId?: string;
  deviceId?: string;
  sessionId?: string;
  message: string;
  persona: 'male' | 'female';
  riskLevel?: RiskLevel;
  turnsElapsed?: number;
  history?: ChatHistoryItem[];
  approvedContext?: string;
  currentSessionState?: ConversationState;
  preferredName?: string;
};

export type RetrievedSourceSummary = {
  id: string;
  title: string;
  category: string;
  score: number;
};

/**
 * Structured explainability (XAI) record of why the AI graph took each decision
 * on a turn. Logged to analytics (without PII) and surfaced to counselors on handoff.
 */
export type DecisionTrace = {
  riskLevel: RiskLevel;
  riskRoute?: SafetyRoute;
  matchedRuleTerm?: string;
  escalationReason?: EscalationReason;
  recentAmberCount: number;
  sessionRiskScore: number;
  primaryEmotion?: string;
  emotionConfidence?: number;
  emotionScores?: EmotionDistribution;
  intent?: string;
  language?: string;
  matchedLocalExpressions: string[];
  conversationState?: ConversationState;
  personaMode?: PersonaMode;
  retrievedSourceIds: string[];
  retrievedSourceTitles: string[];
  interventionId?: string;
  aiProvider?: 'ollama' | 'anthropic' | 'gemini' | 'rules';
  fallbackReason?: string;
  piiRedactedKinds?: string[];
};

export type SerevoGraphState = SerevoGraphInput & {
  detectedPrimaryEmotion?: string;
  emotionConfidence?: number;
  emotionScores?: EmotionDistribution;
  detectedIntent?: string;
  detectedLanguage?: string;
  conversationState?: ConversationState;
  personaMode?: PersonaMode;
  matchedLocalExpressions?: LocalExpressionMatch[];
  culturalContextNote?: string;
  interventionId?: string;
  interventionText?: string;
  response?: string;
  fallbackReason?: string;
  escalationRequired?: boolean;
  safetySource?: 'rules' | 'model' | 'fallback';
  aiProvider?: 'ollama' | 'anthropic' | 'gemini' | 'rules';
  handoffSummary?: string;
  // Session-level risk belief & XAI fields
  riskRoute?: SafetyRoute;
  matchedRuleTerm?: string;
  escalationReason?: EscalationReason;
  recentAmberCount?: number;
  sessionRiskScore?: number;
  retrievedSources?: RetrievedSourceSummary[];
  piiRedactedKinds?: string[];
};
