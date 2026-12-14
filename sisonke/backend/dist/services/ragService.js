"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RagService = void 0;
const drizzle_orm_1 = require("drizzle-orm");
const db_1 = require("../db");
const schema_1 = require("../db/schema");
const zimbabweRagKnowledge_1 = require("../data/zimbabweRagKnowledge");
const bm25Retriever_1 = require("../ai/bm25Retriever");
class RagService {
    static async getGroundingContext(query, limit = 3) {
        const result = await this.getGroundingResult(query, limit);
        return result.context;
    }
    static async getGroundingResult(query, limit = 3) {
        if (!query.trim())
            return { context: '', sources: [] };
        // Fetch potential DB candidates, but keep the graph useful during local
        // development when Postgres content has not been migrated or seeded yet.
        const dbLookup = Promise.all([
            db_1.db.select().from(schema_1.resources).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema_1.resources.status, 'published'), (0, drizzle_orm_1.isNull)(schema_1.resources.deletedAt))).limit(50),
            db_1.db.select().from(schema_1.cmsContent).where((0, drizzle_orm_1.eq)(schema_1.cmsContent.status, 'published')).limit(50),
        ]);
        const timeoutMs = Number(process.env.RAG_DB_TIMEOUT_MS || 1500);
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('RAG DB lookup timed out')), timeoutMs));
        const [resRows, cmsRows] = await Promise.race([dbLookup, timeout]).catch((error) => {
            console.warn('RAG DB lookup failed; using bundled approved cards only.', error);
            return [[], []];
        });
        const candidates = [
            ...zimbabweRagKnowledge_1.allZimbabweRagCards.map((card) => ({
                id: card.id,
                title: card.title,
                content: card.content,
                category: card.category,
                tags: card.tags,
                type: 'cms',
            })),
            ...resRows.map((r) => ({
                id: r.id,
                title: r.title,
                content: r.content || r.description || '',
                category: r.category || 'General',
                type: 'resource',
            })),
            ...cmsRows.map((c) => ({
                id: c.id,
                title: c.title,
                content: c.body,
                category: c.category,
                type: 'cms',
            })),
        ];
        const ranked = (0, bm25Retriever_1.rankDocumentsBM25)(query, candidates, { limit });
        if (ranked.length === 0)
            return { context: '', sources: [] };
        const context = ranked
            .map(({ doc }) => `SOURCE [${doc.type.toUpperCase()}]: ${doc.title}\nCATEGORY: ${doc.category}\nCONTENT: ${doc.content.slice(0, 800)}`)
            .join('\n---\n');
        return {
            context,
            sources: ranked.map(({ doc, score }) => ({
                id: doc.id,
                title: doc.title,
                category: doc.category,
                score,
            })),
        };
    }
}
exports.RagService = RagService;
//# sourceMappingURL=ragService.js.map