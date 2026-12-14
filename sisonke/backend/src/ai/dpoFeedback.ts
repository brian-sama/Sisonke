import { redactPII } from './privacy';
import { validateModelOutput } from './validation';

/**
 * Learning-agent critic -> DPO pair builder (SCS 4101 Topic 1: Learning Agent).
 *
 * Turns a flagged AI reply (`rejected`) plus a counselor-reviewed correction (`chosen`)
 * into a PII-scrubbed, safety-checked ChatML DPO record matching `serevo_dpo.jsonl`.
 */

export const DPO_SYSTEM_PROMPT =
  'You are E-Friend, a warm, caring peer supporter for youth in Zimbabwe on the Serevo wellness app. ' +
  'Your style is warm, non-judgmental, and concise, using plain Grade 7 English. ' +
  'You provide emotional validation, active listening, and simple grounding. ' +
  'You do not give medical diagnoses or prescribe medication. ' +
  'If a user is in acute danger or crisis, you guide them gently to reach out to a professional counselor or helpline.';

export type DpoPairInput = {
  userMessage: string;
  rejectedReply: string;
  chosenReply: string;
  reason?: string;
  knownNames?: Array<string | undefined>;
};

export type DpoPairRecord = {
  source: 'critic_feedback';
  reason?: string;
  prompt: Array<{ role: 'system' | 'user'; content: string }>;
  chosen: string;
  rejected: string;
  redactedKinds: string[];
};

export type DpoPairBuildResult =
  | { ok: true; record: DpoPairRecord; jsonl: string }
  | { ok: false; error: string };

export function buildDpoPair(input: DpoPairInput): DpoPairBuildResult {
  const userMsg = redactPII(input.userMessage.trim(), { knownNames: input.knownNames });
  const rejected = redactPII(input.rejectedReply.trim(), { knownNames: input.knownNames });
  const chosen = redactPII(input.chosenReply.trim(), { knownNames: input.knownNames });

  if (!userMsg.text || !rejected.text || !chosen.text) {
    return { ok: false, error: 'userMessage, rejectedReply, and chosenReply are all required.' };
  }

  if (chosen.text.toLowerCase() === rejected.text.toLowerCase()) {
    return { ok: false, error: 'chosenReply must differ from rejectedReply.' };
  }

  // Ensure the counselor-approved reply passes our own output safety & brevity gate.
  const validation = validateModelOutput(chosen.text);
  if (validation.fallbackReason && validation.fallbackReason !== 'trimmed_length') {
    return {
      ok: false,
      error: `chosenReply failed output validation (${validation.fallbackReason}).`,
    };
  }

  const redactedKinds = [
    ...new Set([...userMsg.redactedKinds, ...rejected.redactedKinds, ...chosen.redactedKinds]),
  ];

  const record: DpoPairRecord = {
    source: 'critic_feedback',
    ...(input.reason ? { reason: input.reason } : {}),
    prompt: [
      { role: 'system', content: DPO_SYSTEM_PROMPT },
      { role: 'user', content: userMsg.text },
    ],
    chosen: validation.text,
    rejected: rejected.text,
    redactedKinds,
  };

  return { ok: true, record, jsonl: JSON.stringify(record) };
}
