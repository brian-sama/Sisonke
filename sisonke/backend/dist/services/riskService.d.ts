import { SafetyRoute } from '../data/zimbabweRagKnowledge';
export type RiskLevel = 'low' | 'medium' | 'high';
export type RiskDetection = {
    level: RiskLevel;
    route?: SafetyRoute;
    /** The rule term/pattern that fired. Logged for audit and shown to counselors (explainability). */
    matchedTerm?: string;
};
export declare function termMatches(text: string, term: string): boolean;
/**
 * Normalizes slang, leetspeak, punctuation obfuscation, and repeated letters
 * so safety rules catch spelling variations across English, Shona, and Ndebele
 * (audit §3.1 B).
 */
export declare function normalizeSafetyText(message: string): string;
export declare const AI_CLINICAL_DISCLAIMER = "Serevo AI provides supportive information and is not a substitute for professional medical diagnosis or emergency care.";
/**
 * Rule-based (forward-chaining) risk classifier. Order matters and is recall-first:
 *   1. strict red phrases  2. multilingual red patterns  3. contextual red
 *   4. strict amber phrases  5. contextual amber  6. low
 * Measured against src/ai/eval/riskEvalSet.ts by riskEvaluation.test.ts.
 */
export declare function detectRisk(message: string): RiskDetection;
export declare function detectRiskLevel(message: string): RiskLevel;
export declare function safeBotReply(message: string, riskLevel: RiskLevel, persona: 'male' | 'female'): {
    text: string;
    shouldEscalate: boolean;
    disclaimer: string;
};
//# sourceMappingURL=riskService.d.ts.map