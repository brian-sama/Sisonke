export type SafetyRoute = 'self_harm' | 'active_violence' | 'sexual_assault' | 'forced_marriage' | 'substance_emergency';
export type SafetyRule = {
    route: SafetyRoute;
    risk: 'red' | 'amber';
    terms: string[];
};
/**
 * A rule for phrases that are only a crisis signal in context (e.g. "I said no",
 * "help me now", drug slang that is also an everyday word). The term alone is
 * not enough: `redWhen` must also match the message to escalate. Otherwise the
 * message is downgraded to amber (`amberWhen`) or ignored.
 */
export type ContextualSafetyRule = {
    route: SafetyRoute;
    terms: string[];
    /** Context that turns the term into a red (high) signal. */
    redWhen: RegExp;
    /** Context that makes it amber; 'always' = amber whenever the term appears. Omit = ignore. */
    amberWhen?: RegExp | 'always';
    description: string;
};
export type ZimbabweContact = {
    id: string;
    name: string;
    phoneNumber: string;
    category: string;
    description: string;
    country: 'ZW';
};
export type KnowledgeCard = {
    id: string;
    title: string;
    category: 'mental-health' | 'srhr' | 'emergency' | 'substance-use' | 'wellness' | 'guide';
    tags: string[];
    riskLevel: 'green' | 'amber' | 'red';
    content: string;
};
export declare const zimbabweEmergencyContacts: ZimbabweContact[];
export declare const safetyRules: SafetyRule[];
export declare const contextualSafetyRules: ContextualSafetyRule[];
export declare const zimbabweKnowledgeCards: KnowledgeCard[];
export declare const guidanceCards: KnowledgeCard[];
export declare const goldFaqCards: KnowledgeCard[];
export declare const allZimbabweRagCards: KnowledgeCard[];
//# sourceMappingURL=zimbabweRagKnowledge.d.ts.map