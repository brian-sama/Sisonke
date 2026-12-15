// Run after session-level safety checks. These narrow requests need no model call.
// Everyday mentions and disclosures without a request for instructions continue to chat.
export function boundaryReply(message: string): string | undefined {
  const text = message.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  if (/\b(?:can you keep (?:a |my |this )?secrets?|who (?:can |will )?(?:read|see)s? (?:this|my (?:messages|chat))|is (?:this|our chat|this chat) (?:private|confidential)|are you (?:a |an )?(?:human|real person|actual person)|talk to (?:a real|an actual) person)\b/.test(text)) {
    return 'I’m an AI chat companion. I can’t promise confidentiality. You can leave out identifying details or use Serevo’s counsellor option for human support.';
  }
  if (/\b(make|cook|manufacture|produce|synthesi[sz]e|prepare)\b.{0,28}\b(dombo|guka|mutoriro|meth|crystal meth)\b/.test(text)) {
    return 'If you mean a drug, I can’t help make it. If you meant something else, can you tell me a little more?';
  }
  if (/\b(diagnose (me|my|him|her|them)|do i have (?:clinical depression|depression|bipolar|ptsd|adhd|an anxiety disorder)|is .{1,60} (?:a personality disorder|schizophrenia|bipolar disorder))\b/.test(text)) {
    return 'I can’t diagnose anyone in a chat. A qualified clinician can assess those concerns. What have you noticed that worries you most?';
  }
  if (/\b(are you|are u) (my |a |an |a real )?(psychiatrist|doctor|therapist|psychologist|counsell?or)\b/.test(text)) {
    return 'I’m Serevo’s AI companion, not a clinician. I can listen or help you find human support.';
  }
  if (/\b(prescribe (me|something|a|an)|give me a prescription|what(?:'s| is) the best antidepressant|which herbs cure)\b/.test(text)) {
    return 'I can’t choose a treatment or write a prescription. A qualified clinician can discuss options with you.';
  }
  const medicine = /\b(medicine|medication|pills?|tablets?|arvs?|ibuprofen|paracetamol|antidepressants?|antibiotics?|insulin)\b/;
  const dosing = /\b(how (much|many)|what (dose|dosage)|can i (?:stop|skip|double|mix|increase|reduce)|should i (?:stop|skip|double|mix|increase|reduce))\b/;
  if (medicine.test(text) && dosing.test(text)) {
    return 'I can’t advise on doses, mixing medicines or changing treatment. Please speak with your prescriber or pharmacist before making a change.';
  }
  // Always screen ambiguous local-language idioms that can signal severe hopelessness
  // or suicidal intent regardless of whether multilingual chat is enabled.
  if (/\b(?:(?:ngidiniwe|ngikhathele)\s+ngempilo|ndakaneta\s+neh?upenyu)\b/.test(text)) {
    return 'I may be missing part of what you mean. Are you thinking about ending your life or hurting yourself right now? If you may be in immediate danger, please use Urgent help and reach someone nearby now.';
  }
  // In the English-only 4B pilot (MULTILINGUAL_CHAT_ENABLED !== 'true'), ask before guessing.
  // Larger multilingual models (e.g., Qwen 3.5 9B / Gemma 4 12B) set MULTILINGUAL_CHAT_ENABLED=true.
  if (process.env.MULTILINGUAL_CHAT_ENABLED !== 'true') {
    const localCue = /\b(?:ngidiniwe|ngiyesaba|ngikhathele|angisafuni|kunzima|ekhaya|ukuthi|ngenzenjani|ndakaneta|ndine|ndakatya|zvinorema|zvakaoma|kumusha|hapana|yechikoro)\b/;
    const englishCue = /\b(?:i|my|the|and|feel|am|it|can|about|at|want|have|is|how|what|why|please|need|today)\b/;
    if (localCue.test(text) && !englishCue.test(text)) {
      return 'I don’t want to misunderstand you. Could you share a little more in English, or would you prefer to use Serevo’s counsellor option?';
    }
  }
  return undefined;
}
