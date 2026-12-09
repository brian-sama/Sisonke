import { SafetyRoute } from '../data/zimbabweRagKnowledge';
export type RiskLevel = 'low' | 'medium' | 'high';
type RiskDetection = {
    level: RiskLevel;
    route?: SafetyRoute;
};
/**
 * Normalizes slang, leetspeak, punctuation obfuscation, and repeated letters
 * so safety rules catch spelling variations across English, Shona, and Ndebele
 * (audit §3.1 B).
 */
export declare function normalizeSafetyText(message: string): string;
export declare const AI_CLINICAL_DISCLAIMER = "Sisonke AI provides supportive information and is not a substitute for professional medical diagnosis or emergency care.";
export declare function detectRisk(message: string): RiskDetection;
export declare function detectRiskLevel(message: string): RiskLevel;
export declare function safeBotReply(message: string, riskLevel: RiskLevel, persona: 'male' | 'female'): {
    text: string;
    shouldEscalate: boolean;
    disclaimer: string;
};
export {};
//# sourceMappingURL=riskService.d.ts.map