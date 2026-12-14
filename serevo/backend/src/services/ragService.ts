import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db';
import { resources, cmsContent } from '../db/schema';
import { allZimbabweRagCards } from '../data/zimbabweRagKnowledge';
import { IndexableDocument, rankDocumentsBM25 } from '../ai/bm25Retriever';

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
  sources: Array<{ id: string; title: string; category: string; score: number }>;
};

export class RagService {
  static async getGroundingContext(query: string, limit = 3): Promise<string> {
    const result = await this.getGroundingResult(query, limit);
    return result.context;
  }

  static async getGroundingResult(query: string, limit = 3): Promise<GroundingResult> {
    if (!query.trim()) return { context: '', sources: [] };

    // Fetch potential DB candidates, but keep the graph useful during local
    // development when Postgres content has not been migrated or seeded yet.
    const dbLookup = Promise.all([
      db.select().from(resources).where(and(eq(resources.status, 'published'), isNull(resources.deletedAt))).limit(50),
      db.select().from(cmsContent).where(eq(cmsContent.status, 'published')).limit(50),
    ]);
    const timeoutMs = Number(process.env.RAG_DB_TIMEOUT_MS || 1500);
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('RAG DB lookup timed out')), timeoutMs),
    );
    const [resRows, cmsRows] = await Promise.race([dbLookup, timeout]).catch((error) => {
      console.warn('RAG DB lookup failed; using bundled approved cards only.', error);
      return [[], []] as const;
    });

    const candidates: IndexableDocument[] = [
      ...allZimbabweRagCards.map((card) => ({
        id: card.id,
        title: card.title,
        content: card.content,
        category: card.category,
        tags: card.tags,
        type: 'cms' as const,
      })),
      ...resRows.map((r) => ({
        id: r.id,
        title: r.title,
        content: r.content || r.description || '',
        category: r.category || 'General',
        type: 'resource' as const,
      })),
      ...cmsRows.map((c) => ({
        id: c.id,
        title: c.title,
        content: c.body,
        category: c.category,
        type: 'cms' as const,
      })),
    ];

    const ranked = rankDocumentsBM25(query, candidates, { limit });
    if (ranked.length === 0) return { context: '', sources: [] };

    const context = ranked
      .map(({ doc }) =>
        `SOURCE [${doc.type.toUpperCase()}]: ${doc.title}\nCATEGORY: ${doc.category}\nCONTENT: ${doc.content.slice(0, 800)}`,
      )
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
