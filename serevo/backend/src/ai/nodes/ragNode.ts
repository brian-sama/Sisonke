import { RagService } from '../../services/ragService';
import { selectIntervention } from '../data/interventions';
import { SerevoGraphState } from '../types';

export async function ragNode(state: SerevoGraphState): Promise<Partial<SerevoGraphState>> {
  if (state.response || state.riskLevel === 'high') return {};

  let approvedContext = state.approvedContext;
  let retrievedSources = state.retrievedSources;

  if (!approvedContext) {
    if (typeof RagService.getGroundingResult === 'function') {
      const result = await RagService.getGroundingResult(state.message);
      approvedContext = result.context;
      retrievedSources = result.sources;
    } else {
      approvedContext = await RagService.getGroundingContext(state.message);
    }
  }

  const intervention = selectIntervention(state.message, state.detectedPrimaryEmotion);

  return {
    approvedContext,
    retrievedSources,
    interventionId: intervention?.id,
    interventionText: intervention
      ? `${intervention.exerciseName}: ${intervention.instructionBlocks.slice(0, 2).join(' ')}`
      : undefined,
    personaMode: intervention && state.conversationState === 'GROUNDING'
      ? 'practical_support'
      : state.personaMode,
  };
}
