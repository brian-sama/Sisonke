import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { DecisionTrace, SerevoGraphInput, SerevoGraphState } from './types';
import { safetyNode } from './nodes/safetyNode';
import { emotionNode } from './nodes/emotionNode';
import { stageNode } from './nodes/stageNode';
import { ragNode } from './nodes/ragNode';
import { localModelNode } from './nodes/localModelNode';
import { anthropicFallbackNode } from './nodes/anthropicFallbackNode';
import { geminiFallbackNode } from './nodes/geminiFallbackNode';
import { counselorEscalationNode } from './nodes/counselorEscalationNode';
import { ruleFallbackNode } from './nodes/ruleFallbackNode';

const SerevoState = Annotation.Root({
  mode: Annotation<SerevoGraphState['mode']>(),
  memory: Annotation<SerevoGraphState['memory']>(),
  userId: Annotation<string | undefined>(),
  deviceId: Annotation<string | undefined>(),
  sessionId: Annotation<string | undefined>(),
  message: Annotation<string>(),
  persona: Annotation<'male' | 'female'>(),
  riskLevel: Annotation<SerevoGraphState['riskLevel']>(),
  turnsElapsed: Annotation<number | undefined>(),
  history: Annotation<SerevoGraphState['history']>(),
  approvedContext: Annotation<string | undefined>(),
  currentSessionState: Annotation<SerevoGraphState['currentSessionState']>(),
  preferredName: Annotation<string | undefined>(),
  detectedPrimaryEmotion: Annotation<string | undefined>(),
  emotionConfidence: Annotation<number | undefined>(),
  emotionScores: Annotation<SerevoGraphState['emotionScores']>(),
  detectedIntent: Annotation<string | undefined>(),
  detectedLanguage: Annotation<string | undefined>(),
  conversationState: Annotation<SerevoGraphState['conversationState']>(),
  personaMode: Annotation<SerevoGraphState['personaMode']>(),
  matchedLocalExpressions: Annotation<SerevoGraphState['matchedLocalExpressions']>(),
  culturalContextNote: Annotation<string | undefined>(),
  interventionId: Annotation<string | undefined>(),
  interventionText: Annotation<string | undefined>(),
  response: Annotation<string | undefined>(),
  fallbackReason: Annotation<string | undefined>(),
  escalationRequired: Annotation<boolean | undefined>(),
  safetySource: Annotation<SerevoGraphState['safetySource']>(),
  aiProvider: Annotation<SerevoGraphState['aiProvider']>(),
  handoffSummary: Annotation<string | undefined>(),
  riskRoute: Annotation<SerevoGraphState['riskRoute']>(),
  matchedRuleTerm: Annotation<SerevoGraphState['matchedRuleTerm']>(),
  escalationReason: Annotation<SerevoGraphState['escalationReason']>(),
  recentAmberCount: Annotation<number | undefined>(),
  sessionRiskScore: Annotation<number | undefined>(),
  retrievedSources: Annotation<SerevoGraphState['retrievedSources']>(),
  piiRedactedKinds: Annotation<string[] | undefined>(),
});

function routeAfterEmotion(state: SerevoGraphState) {
  return state.riskLevel === 'high' ? 'escalate' : 'stage';
}

function routeAfterStage(state: SerevoGraphState) {
  return state.response ? 'done' : 'rag';
}

export const serevoGraph = new StateGraph(SerevoState)
  .addNode('safety', safetyNode)
  .addNode('emotion', emotionNode)
  .addNode('stage', stageNode)
  .addNode('rag', ragNode)
  .addNode('localModel', localModelNode)
  .addNode('anthropicFallback', anthropicFallbackNode)
  .addNode('geminiFallback', geminiFallbackNode)
  .addNode('ruleFallback', ruleFallbackNode)
  .addNode('escalate', counselorEscalationNode)
  .addEdge(START, 'safety')
  .addEdge('safety', 'emotion')
  .addConditionalEdges('emotion', routeAfterEmotion, {
    escalate: 'escalate',
    stage: 'stage',
  })
  .addConditionalEdges('stage', routeAfterStage, {
    done: END,
    rag: 'rag',
  })
  .addEdge('rag', 'localModel')
  // Local-first: the self-hosted fine-tuned model answers when it can, so user messages
  // only reach third-party APIs (redacted) when the local model is down or its reply fails validation.
  .addEdge('localModel', 'anthropicFallback')
  .addEdge('anthropicFallback', 'geminiFallback')
  .addEdge('geminiFallback', 'ruleFallback')
  .addEdge('ruleFallback', END)
  .addEdge('escalate', END)
  .compile();

export function buildDecisionTrace(state: SerevoGraphState): DecisionTrace {
  return {
    riskLevel: state.riskLevel || 'low',
    riskRoute: state.riskRoute,
    matchedRuleTerm: state.matchedRuleTerm,
    escalationReason: state.escalationReason,
    recentAmberCount: state.recentAmberCount ?? 0,
    sessionRiskScore: state.sessionRiskScore ?? 0,
    primaryEmotion: state.detectedPrimaryEmotion,
    emotionConfidence: state.emotionConfidence,
    emotionScores: state.emotionScores,
    intent: state.detectedIntent,
    language: state.detectedLanguage,
    matchedLocalExpressions: state.matchedLocalExpressions?.map((m) => m.phrase) || [],
    conversationState: state.conversationState,
    personaMode: state.personaMode,
    retrievedSourceIds: state.retrievedSources?.map((s) => s.id) || [],
    retrievedSourceTitles: state.retrievedSources?.map((s) => s.title) || [],
    interventionId: state.interventionId,
    aiProvider: state.aiProvider,
    fallbackReason: state.fallbackReason,
    piiRedactedKinds: state.piiRedactedKinds,
  };
}

export async function invokeSerevoGraph(input: SerevoGraphInput) {
  return await serevoGraph.invoke(input);
}
