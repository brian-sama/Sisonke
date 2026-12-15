import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { knowledgeEmbeddings } from '../db/schema';
import type { IndexableDocument, RankedDocument } from '../ai/bm25Retriever';

async function getDb() {
  return await import('../db');
}

const DEFAULT_EMBED_MODEL = 'bge-m3';
const DEFAULT_EMBED_TIMEOUT_MS = 2000;
const DEFAULT_MIN_SIMILARITY = 0.55;

export function contentHash(doc: Pick<IndexableDocument, 'title' | 'category' | 'content' | 'tags'>): string {
  const payload = JSON.stringify({
    title: doc.title,
    category: doc.category,
    content: doc.content,
    tags: doc.tags || [],
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function buildDocumentEmbeddingText(doc: IndexableDocument): string {
  const tags = doc.tags?.length ? `Tags: ${doc.tags.join(', ')}\n` : '';
  return `${doc.title}\nCategory: ${doc.category}\n${tags}${doc.content}`.slice(0, 4000);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function formatVectorLiteral(vector: number[]): string {
  const safe = vector.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0));
  return `[${safe.join(',')}]`;
}

/**
 * Reciprocal Rank Fusion (RRF) merges lexical BM25 rankings and dense semantic
 * vector rankings into a single robust relevance order without fragile score scaling.
 */
export function reciprocalRankFusion<T extends IndexableDocument>(
  bm25Ranked: RankedDocument<T>[],
  vectorRanked: RankedDocument<T>[],
  options: { k?: number; limit?: number; bm25Weight?: number; vectorWeight?: number } = {},
): RankedDocument<T>[] {
  const { k = 60, limit = 3, bm25Weight = 1.0, vectorWeight = 1.0 } = options;
  const fused = new Map<string, { doc: T; score: number }>();

  bm25Ranked.forEach((item, index) => {
    const prev = fused.get(item.doc.id);
    const add = bm25Weight / (k + index + 1);
    fused.set(item.doc.id, {
      doc: prev?.doc || item.doc,
      score: (prev?.score || 0) + add,
    });
  });

  vectorRanked.forEach((item, index) => {
    const prev = fused.get(item.doc.id);
    const add = vectorWeight / (k + index + 1);
    fused.set(item.doc.id, {
      doc: prev?.doc || item.doc,
      score: (prev?.score || 0) + add,
    });
  });

  return [...fused.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Calls Ollama's embedding endpoint (default: bge-m3, multilingual 1024-dim).
 * Supports both modern `/api/embed` and legacy `/api/embeddings`.
 */
export async function embedText(
  text: string,
  options: { baseUrl?: string; model?: string; timeoutMs?: number } = {},
): Promise<number[] | undefined> {
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  const baseUrl = (options.baseUrl || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = options.model || process.env.OLLAMA_EMBED_MODEL || DEFAULT_EMBED_MODEL;
  const timeoutMs = options.timeoutMs || Number(process.env.RAG_EMBED_TIMEOUT_MS || DEFAULT_EMBED_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: trimmed }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.ok) {
      const data = await response.json() as { embeddings?: number[][]; embedding?: number[] };
      const vec = Array.isArray(data.embeddings?.[0]) ? data.embeddings[0] : data.embedding;
      if (Array.isArray(vec) && vec.length > 0) return vec;
    }

    // Legacy Ollama fallback endpoint
    const legacy = await fetch(`${baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: trimmed }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!legacy.ok) return undefined;
    const legacyData = await legacy.json() as { embedding?: number[] };
    return Array.isArray(legacyData.embedding) && legacyData.embedding.length > 0
      ? legacyData.embedding
      : undefined;
  } catch {
    return undefined;
  }
}

async function hasPgVectorColumn(): Promise<boolean> {
  try {
    const { client } = await getDb();
    const rows = await client`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'knowledge_embeddings'
        AND column_name = 'embedding'
      LIMIT 1
    `;
    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function searchVectorKnowledge(
  query: string,
  options: { limit?: number; minSimilarity?: number } = {},
): Promise<RankedDocument<IndexableDocument>[]> {
  if (process.env.RAG_VECTOR_ENABLED !== 'true') return [];
  const limit = options.limit ?? 5;
  const minSimilarity = options.minSimilarity ?? Number(process.env.RAG_VECTOR_MIN_SIMILARITY || DEFAULT_MIN_SIMILARITY);
  const model = process.env.OLLAMA_EMBED_MODEL || DEFAULT_EMBED_MODEL;

  const queryVector = await embedText(query, { model });
  if (!queryVector) return [];

  try {
    const { client, db } = await getDb();
    if (await hasPgVectorColumn()) {
      const vecLiteral = formatVectorLiteral(queryVector);
      const rows = await client.unsafe(
        `SELECT doc_id, doc_type, title, category, content, tags,
                1 - (embedding <=> $1::vector) AS similarity
         FROM knowledge_embeddings
         WHERE embedding IS NOT NULL AND embedding_model = $2
         ORDER BY embedding <=> $1::vector ASC
         LIMIT $3`,
        [vecLiteral, model, limit],
      ) as Array<{
        doc_id: string;
        doc_type: string;
        title: string;
        category: string;
        content: string;
        tags: string[] | null;
        similarity: number;
      }>;

      return rows
        .filter((row) => Number(row.similarity) >= minSimilarity)
        .map((row) => ({
          doc: {
            id: row.doc_id,
            title: row.title,
            content: row.content,
            category: row.category,
            tags: row.tags || undefined,
            type: row.doc_type === 'resource' ? 'resource' : 'cms',
          },
          score: Number(row.similarity),
        }));
    }

    // Fallback: compute cosine similarity over embedding_json when pgvector extension is not installed.
    const rows = await db
      .select()
      .from(knowledgeEmbeddings)
      .where(eq(knowledgeEmbeddings.embeddingModel, model))
      .limit(200);

    return rows
      .map((row) => {
        const stored = Array.isArray(row.embeddingJson) ? (row.embeddingJson as number[]) : [];
        const score = cosineSimilarity(queryVector, stored);
        return {
          doc: {
            id: row.docId,
            title: row.title,
            content: row.content,
            category: row.category,
            tags: row.tags || undefined,
            type: (row.docType === 'resource' ? 'resource' : 'cms') as 'resource' | 'cms',
          },
          score,
        };
      })
      .filter((item) => item.score >= minSimilarity)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch (error) {
    console.warn('Vector RAG search failed; continuing with BM25 lexical ranking.', error);
    return [];
  }
}

export async function syncKnowledgeEmbeddings(
  docs: IndexableDocument[],
  options: { model?: string; timeoutMs?: number } = {},
): Promise<{ indexed: number; skipped: number; failed: number }> {
  const { client, db } = await getDb();
  const model = options.model || process.env.OLLAMA_EMBED_MODEL || DEFAULT_EMBED_MODEL;
  const timeoutMs = options.timeoutMs || Number(process.env.RAG_EMBED_TIMEOUT_MS || 15000);
  const pgvectorAvailable = await hasPgVectorColumn();

  const existingRows = await db.select().from(knowledgeEmbeddings);
  const existingMap = new Map(existingRows.map((r) => [r.docId, r]));

  let indexed = 0;
  let skipped = 0;
  let failed = 0;

  for (const doc of docs) {
    const hash = contentHash(doc);
    const prev = existingMap.get(doc.id);
    if (prev && prev.contentHash === hash && prev.embeddingModel === model && prev.embeddingJson) {
      skipped++;
      continue;
    }

    const vector = await embedText(buildDocumentEmbeddingText(doc), { model, timeoutMs });
    if (!vector) {
      failed++;
      continue;
    }

    await db
      .insert(knowledgeEmbeddings)
      .values({
        docId: doc.id,
        docType: doc.type,
        title: doc.title,
        category: doc.category,
        content: doc.content,
        tags: doc.tags || [],
        contentHash: hash,
        embeddingModel: model,
        embeddingJson: vector,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: knowledgeEmbeddings.docId,
        set: {
          docType: doc.type,
          title: doc.title,
          category: doc.category,
          content: doc.content,
          tags: doc.tags || [],
          contentHash: hash,
          embeddingModel: model,
          embeddingJson: vector,
          updatedAt: new Date(),
        },
      });

    if (pgvectorAvailable && vector.length === 1024) {
      const vecLiteral = formatVectorLiteral(vector);
      await client.unsafe(
        `UPDATE knowledge_embeddings SET embedding = $1::vector WHERE doc_id = $2`,
        [vecLiteral, doc.id],
      );
    }

    indexed++;
  }

  return { indexed, skipped, failed };
}
