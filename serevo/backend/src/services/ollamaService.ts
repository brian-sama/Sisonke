import { RiskLevel } from './riskService';
import { resolveOllamaModelConfig } from '../ai/modelProfiles';

const defaultBaseUrl = 'http://127.0.0.1:11434';

type OllamaResponse = {
  response?: string;
};

export async function generateLocalChatReply(input: {
  message: string;
  history?: Array<{ sender: 'user' | 'bot'; content: string }>;
  persona: 'male' | 'female';
  riskLevel: RiskLevel;
  approvedContext?: string;
}) {
  if (process.env.LOCAL_AI_ENABLED !== 'true') return undefined;
  if (input.riskLevel === 'high') return undefined;

  const baseUrl = (process.env.OLLAMA_BASE_URL || defaultBaseUrl).replace(/\/$/, '');
  const resolved = resolveOllamaModelConfig(process.env.OLLAMA_CHAT_MODEL);
  const model = resolved.model;
  const personaLabel = input.persona === 'male' ? 'male peer supporter' : 'female peer supporter';

  const historyLines = input.history?.map(h => 
    `${h.sender === 'user' ? 'User' : 'Serevo'}: ${h.content}`
  ).join('\n') || '';

  const prompt = [
    `You are Serevo, a warm ${personaLabel} for a youth wellness app in Zimbabwe.`,
    'Style: Warm, respectful, brief. Use plain Grade 7 English.',
    'Guidance: Emotional support and approved resource navigation only. No therapy or diagnosis.',
    'Rules: If crisis is detected, tell user they need a live counselor now.',
    '',
    input.approvedContext ? `Approved context:\n${input.approvedContext}\n` : '',
    historyLines ? `Previous Conversation:\n${historyLines}\n` : '',
    `User: ${input.message}`,
    'Serevo:',
  ].join('\n');

  try {
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        ...(resolved.disableThinking ? { think: false } : {}),
        prompt,
        stream: false,
        options: {
          ...resolved.options,
          num_predict: Math.min(resolved.options.num_predict, 256),
        },
      }),
      signal: AbortSignal.timeout(resolved.timeoutMs),
    });

    if (!response.ok) return undefined;

    const data = await response.json() as OllamaResponse;
    return data.response?.trim() || undefined;
  } catch {
    return undefined;
  }
}
