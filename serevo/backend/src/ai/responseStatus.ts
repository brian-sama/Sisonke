import type { SerevoGraphState } from './types';

/**
 * Validation outcomes that still leave a good reply in `state.response`.
 * Anything else (empty_output, unsafe_output, repetition_detected, llm_timeout,
 * local_ai_disabled, ollama_unreachable, ...) means the next provider should try.
 */
const NON_BLOCKING_FALLBACK_REASONS = new Set(['trimmed_length','privacy_boundary','listening_preference','identity_boundary','dependency_boundary','unsupported_detail']);

export function hasUsableResponse(state: Pick<SerevoGraphState, 'response' | 'fallbackReason'>): boolean {
  if (!state.response) return false;
  return !state.fallbackReason || NON_BLOCKING_FALLBACK_REASONS.has(state.fallbackReason);
}
