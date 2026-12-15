/**
 * Multi-tier Ollama model profiles for Serevo.
 *
 * Keeps the shared 12 GB VPS deployment safe by default (4B tier) while letting
 * operators switch cleanly to Gemma 4 E4B, Qwen 3.5 9B, Gemma 4 12B, or Gemma 4 26B/31B
 * via OLLAMA_CHAT_MODEL (with optional env overrides).
 */

export type ModelTier = 'vps-4b' | 'edge-e4b' | 'balanced-9b' | 'specialist-12b' | 'high-capacity';

export type OllamaModelProfile = {
  id: string;
  tier: ModelTier;
  recommendedRamGb: string;
  approxDownloadGb: string;
  defaultNumCtx: number;
  defaultNumPredict: number;
  defaultTemperature: number;
  defaultTopP: number;
  defaultRepeatPenalty: number;
  defaultTimeoutMs: number;
  maxDefaultThreads: number;
  disableThinkingByDefault: boolean;
  supportsMultilingual: boolean;
  notes: string;
};

export const OLLAMA_MODEL_PROFILES: Record<string, OllamaModelProfile> = {
  'serevo:4b-chat-v3': {
    id: 'serevo:4b-chat-v3',
    tier: 'vps-4b',
    recommendedRamGb: '8-12 GB',
    approxDownloadGb: '2.7 GB',
    defaultNumCtx: 4096,
    defaultNumPredict: 160,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.05,
    defaultTimeoutMs: 20000,
    maxDefaultThreads: 6,
    disableThinkingByDefault: true,
    supportsMultilingual: false,
    notes: 'Default 6-vCPU / 12 GB shared VPS build (fine-tuned Qwen 3.5 4B).',
  },
  'qwen3.5:4b-q4_K_M': {
    id: 'qwen3.5:4b-q4_K_M',
    tier: 'vps-4b',
    recommendedRamGb: '8-12 GB',
    approxDownloadGb: '2.7 GB',
    defaultNumCtx: 4096,
    defaultNumPredict: 160,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.05,
    defaultTimeoutMs: 20000,
    maxDefaultThreads: 6,
    disableThinkingByDefault: true,
    supportsMultilingual: false,
    notes: 'Base 4B fallback for constrained VPS hosts.',
  },
  'gemma4:e4b': {
    id: 'gemma4:e4b',
    tier: 'edge-e4b',
    recommendedRamGb: '12-16 GB',
    approxDownloadGb: '6.6 GB',
    defaultNumCtx: 8192,
    defaultNumPredict: 320,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.1,
    defaultTimeoutMs: 22000,
    maxDefaultThreads: 8,
    disableThinkingByDefault: true,
    supportsMultilingual: true,
    notes: 'Resource-constrained Gemma 4 deployment (12-16 GB RAM).',
  },
  'qwen3.5:9b': {
    id: 'qwen3.5:9b',
    tier: 'balanced-9b',
    recommendedRamGb: '16 GB',
    approxDownloadGb: '7.6 GB',
    defaultNumCtx: 8192,
    defaultNumPredict: 384,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.1,
    defaultTimeoutMs: 24000,
    maxDefaultThreads: 8,
    disableThinkingByDefault: true,
    supportsMultilingual: true,
    notes: 'Efficient multilingual conversations (English, Shona, isiNdebele evaluation candidate).',
  },
  'gemma4:12b': {
    id: 'gemma4:12b',
    tier: 'specialist-12b',
    recommendedRamGb: '16-24 GB',
    approxDownloadGb: '8.0 GB',
    defaultNumCtx: 8192,
    defaultNumPredict: 512,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.1,
    defaultTimeoutMs: 24000,
    maxDefaultThreads: 12,
    disableThinkingByDefault: true,
    supportsMultilingual: true,
    notes: 'Recommended higher-capacity starting point for 16-24 GB RAM / GPU hosts.',
  },
  'gemma4:26b': {
    id: 'gemma4:26b',
    tier: 'high-capacity',
    recommendedRamGb: '32 GB',
    approxDownloadGb: '16-19 GB',
    defaultNumCtx: 8192,
    defaultNumPredict: 512,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.1,
    defaultTimeoutMs: 30000,
    maxDefaultThreads: 16,
    disableThinkingByDefault: true,
    supportsMultilingual: true,
    notes: 'More demanding reasoning tier for 32 GB+ servers.',
  },
  'gemma4:31b': {
    id: 'gemma4:31b',
    tier: 'high-capacity',
    recommendedRamGb: '32-48 GB',
    approxDownloadGb: '19-20 GB',
    defaultNumCtx: 8192,
    defaultNumPredict: 512,
    defaultTemperature: 0.4,
    defaultTopP: 0.9,
    defaultRepeatPenalty: 1.1,
    defaultTimeoutMs: 30000,
    maxDefaultThreads: 16,
    disableThinkingByDefault: true,
    supportsMultilingual: true,
    notes: 'Highest-capacity local deployment tier.',
  },
};

export function matchModelProfile(model: string): OllamaModelProfile {
  const normalized = (model || '').trim().toLowerCase();
  if (OLLAMA_MODEL_PROFILES[normalized]) {
    return OLLAMA_MODEL_PROFILES[normalized];
  }
  if (/gemma4[:\-]?31b/.test(normalized)) return OLLAMA_MODEL_PROFILES['gemma4:31b'];
  if (/gemma4[:\-]?26b/.test(normalized)) return OLLAMA_MODEL_PROFILES['gemma4:26b'];
  if (/gemma4[:\-]?12b/.test(normalized) || normalized === 'serevo-mental-health' || normalized === 'lunia-mental-health') {
    return OLLAMA_MODEL_PROFILES['gemma4:12b'];
  }
  if (/gemma4[:\-]?e4b/.test(normalized)) return OLLAMA_MODEL_PROFILES['gemma4:e4b'];
  if (/qwen3\.?5[:\-]?9b/.test(normalized)) return OLLAMA_MODEL_PROFILES['qwen3.5:9b'];
  if (/^(?:serevo|qwen3\.5):4b/.test(normalized)) return OLLAMA_MODEL_PROFILES['serevo:4b-chat-v3'];
  return OLLAMA_MODEL_PROFILES['qwen3.5:4b-q4_K_M'];
}

export function shouldDisableThinking(model: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.OLLAMA_THINK === 'true') return false;
  if (env.OLLAMA_THINK === 'false') return true;
  const normalized = (model || '').trim().toLowerCase();
  return /^(?:qwen3\.5:|serevo:|serevo-|gemma4:|lunia-)/.test(normalized);
}

function parseBoundedNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export type ResolvedOllamaConfig = {
  model: string;
  profile: OllamaModelProfile;
  timeoutMs: number;
  disableThinking: boolean;
  options: {
    temperature: number;
    top_p: number;
    repeat_penalty: number;
    num_predict: number;
    num_ctx: number;
    num_thread: number;
  };
};

export function resolveOllamaModelConfig(
  modelOverride?: string,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedOllamaConfig {
  const model = modelOverride?.trim() || env.OLLAMA_CHAT_MODEL?.trim() || 'qwen3.5:4b-q4_K_M';
  const profile = matchModelProfile(model);

  const maxTimeout = profile.tier === 'high-capacity' ? 35000 : 24000;
  const timeoutMs = Math.round(
    parseBoundedNumber(env.OLLAMA_TIMEOUT_MS, profile.defaultTimeoutMs, 1000, maxTimeout),
  );
  const threads = Math.trunc(
    parseBoundedNumber(env.OLLAMA_NUM_THREAD, Math.min(5, profile.maxDefaultThreads), 1, profile.maxDefaultThreads),
  );
  const numCtx = Math.trunc(
    parseBoundedNumber(env.OLLAMA_NUM_CTX, profile.defaultNumCtx, 1024, 32768),
  );
  const numPredict = Math.trunc(
    parseBoundedNumber(env.OLLAMA_NUM_PREDICT, profile.defaultNumPredict, 64, 1024),
  );
  const temperature = env.OLLAMA_TEMPERATURE?.trim() === '0' ? 0 : parseBoundedNumber(env.OLLAMA_TEMPERATURE, profile.defaultTemperature, 0.05, 1.2);
  const topP = parseBoundedNumber(env.OLLAMA_TOP_P, profile.defaultTopP, 0.1, 1.0);
  const repeatPenalty = parseBoundedNumber(env.OLLAMA_REPEAT_PENALTY, profile.defaultRepeatPenalty, 1.0, 1.5);

  return {
    model,
    profile,
    timeoutMs,
    disableThinking: shouldDisableThinking(model, env),
    options: {
      temperature,
      top_p: topP,
      repeat_penalty: repeatPenalty,
      num_predict: numPredict,
      num_ctx: numCtx,
      num_thread: threads,
    },
  };
}
