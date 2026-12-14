import type { ChatHistoryItem } from './types';

/**
 * Data minimisation before any message leaves our infrastructure (external LLM APIs).
 * SCS 4101 Topic 3 (privacy & data protection) + Topic 13 (rule-based information extraction).
 *
 * This is a regex/gazetteer layer: precise for fixed formats (phones, emails, IDs, links)
 * and common self-introduction patterns. It cannot find every name of a third person
 * ("my friend Tendai") — that needs an NER model. Treat it as a floor, not a guarantee.
 */

type Replacer = string | ((match: string, ...groups: string[]) => string);
type Redaction = { pattern: RegExp; replacement: Replacer; kind: string };

const startsUpper = (w: string) => /^\p{Lu}/u.test(w);

/** Keep the intro phrase; redact only the capitalised words that follow ("call me later" is untouched). */
function redactIntroducedName(match: string, intro: string, rest: string): string {
  const words = rest.split(/(\s+)/);
  if (!startsUpper(words[0])) return match;
  // words alternates [word, space, word, ...]; allow at most two capitalised name words
  const second = words[2];
  const nameWordCount = second && startsUpper(second) ? 3 : 1;
  return `${intro} [name]${words.slice(nameWordCount).join('')}`;
}

const REDACTIONS: Redaction[] = [
  // Emails first so their digits are not mistaken for phone numbers
  { kind: 'email', pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, replacement: '[email]' },
  // URLs
  { kind: 'url', pattern: /\bhttps?:\/\/\S+|\bwww\.\S+/gi, replacement: '[link]' },
  // Zimbabwe national ID, e.g. 63-123456A78 / 63 123456 A 78 / 63123456A78
  { kind: 'national_id', pattern: /\b\d{2}[\s-]?\d{6,7}[\s-]?[A-Za-z][\s-]?\d{2}\b/g, replacement: '[id-number]' },
  // Phone numbers: +263 77 123 4567, 0771234567, 077-123-4567, and other 9+ digit runs
  { kind: 'phone', pattern: /(?:\+|00)?\d[\d\s().-]{7,}\d/g, replacement: '[phone]' },
  // Social handles
  { kind: 'handle', pattern: /(^|\s)@[A-Za-z0-9_.]{2,}/g, replacement: '$1[handle]' },
  // Self-introductions in English, Shona, Ndebele: keep the phrase, drop the name
  {
    kind: 'self_name',
    pattern: /\b(my name is|my name's|call me|i am called|i'm called|ndinonzi|zita rangu ndi|zita rangu|ibizo lami ngu|igama lami ngu|ngingu)\s+([\p{L}'-]+(?:\s+[\p{L}'-]+)?)/giu,
    replacement: redactIntroducedName,
  },
  // Schools: "at Prince Edward High School", "Mabelreign Girls High"
  {
    kind: 'school',
    pattern: /\b(?:[A-Z][\p{L}'-]+\s+){1,4}(?:High School|Primary School|Secondary School|High|College|Academy|University|Polytechnic)\b/gu,
    replacement: '[school]',
  },
];

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type RedactionResult = { text: string; redactedKinds: string[] };

export function redactPII(text: string, opts: { knownNames?: Array<string | undefined> } = {}): RedactionResult {
  if (!text) return { text, redactedKinds: [] };
  let out = text;
  const kinds = new Set<string>();

  // Run structural patterns (including self-introductions like "my name is Tendai Moyo")
  // before knownNames so replacing a first name doesn't leave an unredacted surname behind.
  for (const r of REDACTIONS) {
    r.pattern.lastIndex = 0;
    const next = out.replace(r.pattern, r.replacement as string);
    if (next !== out) kinds.add(r.kind);
    out = next;
  }

  for (const name of opts.knownNames || []) {
    const trimmed = name?.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.toLowerCase() === 'friend') continue;
    const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(trimmed)}(?![\\p{L}])`, 'giu');
    if (re.test(out)) {
      kinds.add('known_name');
      out = out.replace(re, '[name]');
    }
  }

  return { text: out, redactedKinds: [...kinds] };
}

/**
 * Fields sent to an external LLM provider, with personal data removed.
 * The user's preferred name is replaced by "friend" so the reply never echoes it
 * back through a third party; the local model still receives the real name.
 */
export function redactForExternalProvider<T extends {
  message: string;
  history?: ChatHistoryItem[];
  preferredName?: string;
}>(input: T): T & { redactedKinds: string[] } {
  const knownNames = [input.preferredName];
  const kinds = new Set<string>();

  if (input.preferredName && input.preferredName.trim().toLowerCase() !== 'friend') {
    kinds.add('preferred_name');
  }

  const msgResult = redactPII(input.message, { knownNames });
  msgResult.redactedKinds.forEach((k) => kinds.add(k));

  const history = input.history?.map((h) => {
    const res = redactPII(h.content, { knownNames });
    res.redactedKinds.forEach((k) => kinds.add(k));
    return { ...h, content: res.text };
  });

  return {
    ...input,
    message: msgResult.text,
    history,
    preferredName: undefined,
    redactedKinds: [...kinds],
  };
}
