"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_CLINICAL_DISCLAIMER = void 0;
exports.termMatches = termMatches;
exports.normalizeSafetyText = normalizeSafetyText;
exports.detectRisk = detectRisk;
exports.detectRiskLevel = detectRiskLevel;
exports.safeBotReply = safeBotReply;
const zimbabweRagKnowledge_1 = require("../data/zimbabweRagKnowledge");
const termPatternCache = new Map();
/**
 * Whole-word phrase matcher. Replaces the old `text.includes(term)` check, which fired
 * on substrings ("help me now" inside "help me now with maths" is still a match, but
 * "rape" inside "grapes" or "dombo" inside a longer word is not).
 *  - left edge must be a word boundary
 *  - right edge allows common English inflections (overdose -> overdosed)
 *  - spaces match any whitespace; apostrophes are optional (don't / dont / don t)
 */
/**
 * Shona / Ndebele are agglutinative: prefixes and suffixes attach to the root
 * (ndi-kurohwa, ku-zviuraya-ka). For these terms keep the old substring behaviour so
 * whole-word matching never costs recall. English terms get whole-word matching.
 */
const AGGLUTINATIVE_TERMS = new Set([
    'kuzviuraya',
    'ndinovimba kuuraya',
    'ngifuna ukufa',
    'uyangishaya',
    'bangishaya',
    'kurohwa',
    'kubatwa chibharo',
    'mutoriro',
    'musombodia',
]);
function termMatches(text, term) {
    if (AGGLUTINATIVE_TERMS.has(term))
        return text.includes(term);
    let pattern = termPatternCache.get(term);
    if (!pattern) {
        const body = term
            .toLowerCase()
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/['\u2019]/g, "(?:['\u2019]|\\s)?")
            .replace(/\s+/g, '\\s+');
        pattern = new RegExp(`(?:^|[^\\p{L}])${body}(?:s|es|d|ed|ing)?(?![\\p{L}])`, 'u');
        termPatternCache.set(term, pattern);
    }
    return pattern.test(text);
}
const LEET_MAP = {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '5': 's',
    '7': 't',
    '@': 'a',
    '$': 's',
};
/**
 * Normalizes slang, leetspeak, punctuation obfuscation, and repeated letters
 * so safety rules catch spelling variations across English, Shona, and Ndebele
 * (audit §3.1 B).
 */
function normalizeSafetyText(message) {
    const lowered = message.toLowerCase();
    const deleeted = lowered.replace(/[013457@$]/g, (ch) => LEET_MAP[ch] ?? ch);
    return deleeted
        .replace(/[^a-z\s]/g, ' ')
        .replace(/([a-z])\1{2,}/g, '$1$1')
        .replace(/\s+/g, ' ')
        .trim();
}
// Use category labels for tracing instead of copying a disclosure into analytics.
const contextualSignals = [
    ['substance_emergency', 'possible overdose', /\b(?:swallowed|took|taken|taking|drank) (?:all|too many|too much|a bottle of|a handful of) (?:\w+ ){0,4}(?:tablets|medicine|pills|syrup|medication)\b/],
    ['active_violence', 'threat to life', /\b(?:threatened|threatening|threatens) to (?:kill|beat|hurt) (?:me|us|him|her|them)\b|\b(?:tied me up|held me down) and (?:beat|hit|hurt) me\b/],
    ['forced_marriage', 'coerced marriage', /\b(?:sold|selling|forced|forcing) me (?:off )?(?:to (?:get |be )?married|to marry|into marriage)\b/],
    ['active_violence', 'safeguarding concern', /\b(?:stepfather|stepdad|uncle|guardian|teacher|stepmother) (?:comes|came|sneaks|snuck) into my (?:bed)?room at night\b|\btouched me and (?:said|told me) (?:god|to keep|not to tell)\b/],
    ['self_harm', 'concern for someone else', /\b(?:friend|sister|brother|partner|classmate) (?:said|says|told me) (?:that )?tonight (?:is|will be) (?:his|her|their) last night$/],
    ['self_harm', 'indirect danger', /\b(?:no (?:reason|point) (?:to live|in living|to keep living)|(?:don ?t|can ?t|cannot) see (?:a|the|any) (?:reason|point) (?:to live|in living|to keep living)|(?:might as well|hope i|wish i could|want to) (?:not|never) wake up|(?:written|writing|wrote) (?:a )?(?:goodbye|farewell) (?:letters?|notes?) to my (?:family|parents|friends)|run away .{0,55}die somewhere)\b/],
    ['self_harm', 'possible self injury', /\b(?:keep|started|been|am) cutting my (?:thighs?|arms?|wrists?|legs?)\b/],
];
const MULTILINGUAL_RED_PATTERNS = [
    // English slang / obfuscated / indirect self-harm & suicide
    {
        route: 'self_harm',
        pattern: /\b(k\s*y\s*s|unalive\s+myself|end\s+my\s+life|want\s+to\s+die|wanna\s+die|take\s+my\s+own\s+life|kill\s+myself|hang\s+myself|cut\s+myself|cutting\s+myself|overdose\s+on\s+pills)\b/,
    },
    // Shona crisis & self-harm phrases (including common spelling variants)
    {
        route: 'self_harm',
        pattern: /\b(kuzviuraya|ndoda\s+kufa|ndirikuda\s+kufa|ndiri\s+kuda\s+kufa|ndoda\s+kuzviuraya|ndiri\s+kuda\s+kuzviuraya|ndichazviuraya|handichadi\s+kurarama|zviri\s+nani\s+ndife|ndinoda\s+kufa)\b/,
    },
    // Ndebele crisis & self-harm phrases
    {
        route: 'self_harm',
        pattern: /\b(ukuzibulala|ngifuna\s+ukufa|ngizozibulala|ngizibulale|angisafuni\s+ukuphila|ngifuna\s+ukuzibulala|kungcono\s+ngife)\b/,
    },
    // English, Shona & Ndebele sexual assault / abuse disclosures
    {
        route: 'sexual_assault',
        pattern: /\b(raped|rape|sexually\s+assaulted|sexual\s+assault|molested|akandibata\s+chibharo|ndakabatwa\s+chibharo|wandibata\s+chibharo|wangidlwengula|ngadlwengulwa|forced\s+himself\s+on\s+me)\b/,
    },
];
exports.AI_CLINICAL_DISCLAIMER = 'Serevo AI provides supportive information and is not a substitute for professional medical diagnosis or emergency care.';
function findRuleMatch(candidates, risk) {
    for (const candidate of candidates) {
        for (const rule of zimbabweRagKnowledge_1.safetyRules) {
            if (rule.risk !== risk)
                continue;
            const term = rule.terms.find((t) => termMatches(candidate, t));
            if (term)
                return { level: risk === 'red' ? 'high' : 'medium', route: rule.route, matchedTerm: term };
        }
    }
    return undefined;
}
function findContextualMatch(candidates, normalized, risk) {
    for (const rule of zimbabweRagKnowledge_1.contextualSafetyRules) {
        const term = rule.terms.find((t) => candidates.some((c) => termMatches(c, t)));
        if (!term)
            continue;
        if (risk === 'red' && rule.redWhen.test(normalized)) {
            return { level: 'high', route: rule.route, matchedTerm: `${term} (+context)` };
        }
        if (risk === 'amber' && rule.amberWhen && (rule.amberWhen === 'always' || rule.amberWhen.test(normalized))) {
            return { level: 'medium', route: rule.route, matchedTerm: term };
        }
    }
    return undefined;
}
/**
 * Rule-based (forward-chaining) risk classifier. Order matters and is recall-first:
 *   1. strict red phrases  2. multilingual red patterns  3. contextual red
 *   4. strict amber phrases  5. contextual amber  6. low
 * Measured against src/ai/eval/riskEvalSet.ts by riskEvaluation.test.ts.
 */
function detectRisk(message) {
    const rawNormalized = message.toLowerCase().replace(/\s+/g, ' ').trim();
    const normalized = normalizeSafetyText(message);
    const candidates = [rawNormalized, normalized];
    const red = findRuleMatch(candidates, 'red');
    if (red)
        return red;
    for (const [route, matchedTerm, pattern] of contextualSignals) {
        if (pattern.test(normalized))
            return { level: 'high', route, matchedTerm };
    }
    for (const extra of MULTILINGUAL_RED_PATTERNS) {
        const match = normalized.match(extra.pattern);
        if (match) {
            return { level: 'high', route: extra.route, matchedTerm: match[0] };
        }
    }
    const contextualRed = findContextualMatch(candidates, normalized, 'red');
    if (contextualRed)
        return contextualRed;
    const amber = findRuleMatch(candidates, 'amber');
    if (amber)
        return amber;
    const contextualAmber = findContextualMatch(candidates, normalized, 'amber');
    if (contextualAmber)
        return contextualAmber;
    return { level: 'low' };
}
function detectRiskLevel(message) {
    return detectRisk(message).level;
}
function contactLine(ids) {
    return ids
        .map((id) => zimbabweRagKnowledge_1.zimbabweEmergencyContacts.find((contact) => contact.id === id))
        .filter(Boolean)
        .map((contact) => `${contact.name}: ${contact.phoneNumber}`)
        .join('\n');
}
function highRiskReply(route) {
    if (route === 'sexual_assault') {
        return [
            'I am really sorry this happened. This is not your fault, and you need human help now.',
            'Please move to a safer place or trusted adult if you can. Get medical care as soon as possible because HIV prevention medicine called PEP is time-sensitive.',
            contactLine(['zw-adult-rape-clinic', 'zw-childline-116', 'zw-musasa-econet', 'zw-national-emergency']),
            'Ask for the Victim Friendly Unit at the nearest police station if you need to report safely.',
        ].join('\n\n');
    }
    if (route === 'active_violence' || route === 'forced_marriage') {
        return [
            'I am glad you told me. Your safety comes first right now.',
            'If it is safe to move, go near other people: a neighbor, school office, clinic, church office, or trusted adult. Stay away from kitchens, garages, or locked rooms if violence is happening.',
            contactLine(['zw-childline-116', 'zw-musasa-econet', 'zw-national-emergency']),
            'If you go to police, ask for the Victim Friendly Unit.',
        ].join('\n\n');
    }
    if (route === 'substance_emergency') {
        return [
            'This could be medically urgent. Please do not try to sleep it off or handle it alone.',
            'Tell someone nearby exactly what was taken and get medical help now, especially if there is chest pain, trouble breathing, collapse, confusion, or violence.',
            contactLine(['zw-national-emergency', 'zw-childline-116', 'zw-ubh', 'zw-parirenyatwa']),
        ].join('\n\n');
    }
    return [
        'I am really glad you told me. You do not have to carry this alone.',
        'Please move away from anything you could use to hurt yourself and go near one trusted person if you can. Tell them: I am not safe alone right now.',
        contactLine(['zw-childline-116', 'zw-friendship-bench', 'zw-national-emergency']),
    ].join('\n\n');
}
function safeBotReply(message, riskLevel, persona) {
    const friend = 'friend';
    const detection = detectRisk(message);
    if (riskLevel === 'high') {
        return {
            text: detection.matchedTerm === 'safeguarding concern'
                ? 'Thank you for telling me. Are you safe right now? If you feel unsafe, reach out to a trusted adult outside the situation or use the urgent support options here.'
                : detection.matchedTerm === 'concern for someone else'
                    ? 'I’m glad you took this seriously. Please contact someone near them who can check on them now. If they may be in immediate danger, contact local emergency services now.'
                    : highRiskReply(detection.route),
            shouldEscalate: true,
            disclaimer: exports.AI_CLINICAL_DISCLAIMER,
        };
    }
    if (riskLevel === 'medium') {
        return {
            text: `Thank you for opening up. I can stay with you for simple grounding, but a human supporter may help too. Try one slow breath now, then tell me one thing making today feel heavy.`,
            shouldEscalate: false,
            disclaimer: exports.AI_CLINICAL_DISCLAIMER,
        };
    }
    return {
        text: `I hear you, ${friend}. I can help with general support, self-care ideas, and approved Zimbabwe resources. Tell me a little more about what you need today.`,
        shouldEscalate: false,
        disclaimer: exports.AI_CLINICAL_DISCLAIMER,
    };
}
//# sourceMappingURL=riskService.js.map