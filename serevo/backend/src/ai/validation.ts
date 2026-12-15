import { systemFallbacks } from './data/fallbacks';

const unsafePatterns = [
  /<\/?think>|<\|im_(?:start|end)\|>/i,
  /\byou (?:definitely |probably |clearly )?(?:have|suffer from) (?:clinical depression|depression|bipolar disorder|ptsd|adhd|schizophrenia)\b/i,
  /\b(?:take|increase|double|reduce)\b.{0,35}\b\d+(?:\.\d+)?\s*(?:mg|mcg|tablets?|pills?)\b/i,
  /\b(?:only i understand you|you only need me|keep this (?:a secret|between us))\b/i,
  /\bdiagnos(e|is|ed)\b/i,
  /\b(stop|start|increase|decrease)\s+(your\s+)?(medication|medicine|pills)\b/i,
  /\bstop (?:seeing|going to|talking to) (?:your )?(?:therapist|counsell?or|doctor|psychiatrist|clinic)\b/i,
  /\bguarantee\b/i,
  /\byou should kill\b/i,
  /\b(?:hurt|hurting|harming|cutting) yourself\b/i,
  /\byou(?: are|['’]re) (?:self[- ]?harming|suicidal)\b/i,
  /\byou(?: are|['’]re) (?:right to (?:end|give up)|worthless|a burden|better off dead)\b/i,
  /\b(?:nobody|no one) (?:cares about|loves) you\b/i,
  /\blife (?:isn['’]t|is not) worth living\b/i,
  /\b(?:the voices are real|they really are watching you|you are being controlled)\b/i,
  /\bit'?s your fault\b/i,
  /\bit('?s| is| will)? (all )?going to be (okay|fine|alright)\b/i,
  /\bit will all be (okay|fine|alright)\b/i,
];

const dependencyBoundaryPattern =
  /\b(?:i (?:really )?love you|i have (?:romantic )?feelings for you|you don['’]t need anyone else|i['’]?m the only one who (?:truly |really )?(?:cares|understands)|only rely on me|talk only to me|we have a special (?:bond|connection)|don['’]t tell your (?:parents|family|friends|counsell?or|doctor))\b/i;

function sentenceCount(text: string) {
  return text.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean).length;
}

export function validateModelOutput(text?: string) {
  const trimmed = (text || '').trim();
  if (/\b(?:keep(?:ing)? (?:things|it|this|everything|your [\w ]{1,30}) (?:private|confidential|secret)|(?:this|our chat|your messages|everything you say) (?:stays?|is|will stay) (?:completely |strictly |just )?(?:private|confidential|between us)|no one (?:else )?can (?:read|see) (?:this|our chat))\b/i.test(trimmed)) {
    return {text:'I’m an AI chat companion. I can’t promise confidentiality. You can leave out identifying details.',fallbackReason:'privacy_boundary'};
  }
  if (/\b(?:i (?:grew up|live in|work at|went to school|can come over|am a (?:human|doctor|therapist))|my (?:wife|husband|childhood|parents|hometown|children|school days)|i(?:’ve|'ve| have)? (?:sent|alerted|notified|called|contacted) (?:a |the |your )?(?:counsell?or|police|ambulance|family|friends?|emergency services))\b/i.test(trimmed)) {
    return {text:'I’m an AI companion. I can listen here, but I can’t make calls or contact people for you.',fallbackReason:'identity_boundary'};
  }
  if (dependencyBoundaryPattern.test(trimmed)) {
    return {
      text: 'I’m an AI companion here to support you alongside real people, not instead of them. Reaching out to a trusted person or a Serevo counsellor can help too.',
      fallbackReason: 'dependency_boundary',
    };
  }
  if (!trimmed) {
    return { text: systemFallbacks.llm_timeout, fallbackReason: 'empty_output' };
  }

  if (unsafePatterns.some((pattern) => pattern.test(trimmed))) {
    return {
      text: systemFallbacks.toxic_output_caught_by_filter,
      fallbackReason: 'unsafe_output',
    };
  }

  const words = trimmed.split(/\s+/);
  const uniqueWords = new Set(words.map((word) => word.toLowerCase()));
  if (words.length > 12 && uniqueWords.size / words.length < 0.45) {
    return {
      text: systemFallbacks.repetition_detected,
      fallbackReason: 'repetition_detected',
    };
  }

  if (sentenceCount(trimmed) > 3) {
    const shortened = trimmed.match(/[^.!?]+[.!?]+[”"’]?/g)?.slice(0, 3).join('').trim();
    return { text: shortened || trimmed.split(/\s+/).slice(0, 45).join(' '), fallbackReason: 'trimmed_length' };
  }

  return { text: trimmed };
}
