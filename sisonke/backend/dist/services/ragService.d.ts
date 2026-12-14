/**
 * RAG Service for Serevo
 * Handles grounding of AI responses by retrieving relevant, approved mental health
 * and SRHR content before the LLM generates a reply.
 *
 * Uses field-weighted BM25 (title, tags, category, content) with English/Shona/Ndebele
 * stopwords. When pgvector embeddings are enabled later, this can serve as the lexical
 * half of hybrid search.
 */
export type GroundingResult = {
    context: string;
    sources: Array<{
        id: string;
        title: string;
        category: string;
        score: number;
    }>;
};
export declare class RagService {
    static getGroundingContext(query: string, limit?: number): Promise<string>;
    static getGroundingResult(query: string, limit?: number): Promise<GroundingResult>;
}
//# sourceMappingURL=ragService.d.ts.map