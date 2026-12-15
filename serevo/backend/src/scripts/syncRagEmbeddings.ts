import 'dotenv/config';
import { and, eq, isNull } from 'drizzle-orm';
import { client, db } from '../db';
import { cmsContent, resources } from '../db/schema';
import { allZimbabweRagCards } from '../data/zimbabweRagKnowledge';
import type { IndexableDocument } from '../ai/bm25Retriever';
import { syncKnowledgeEmbeddings } from '../services/embeddingService';

async function main() {
  const model = process.env.OLLAMA_EMBED_MODEL || 'bge-m3';
  console.log(`Syncing Serevo RAG knowledge embeddings using Ollama model "${model}"...`);

  const [resRows, cmsRows] = await Promise.all([
    db.select().from(resources).where(and(eq(resources.status, 'published'), isNull(resources.deletedAt))).limit(200),
    db.select().from(cmsContent).where(eq(cmsContent.status, 'published')).limit(200),
  ]);

  const docs: IndexableDocument[] = [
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
      tags: r.tags || undefined,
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

  const stats = await syncKnowledgeEmbeddings(docs, { model, timeoutMs: 20000 });
  console.log(`Done: ${stats.indexed} indexed, ${stats.skipped} unchanged, ${stats.failed} failed (total ${docs.length}).`);
  if (stats.failed > 0 && stats.indexed === 0 && stats.skipped === 0) {
    console.error(`Ensure Ollama is reachable at ${process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'} and "${model}" is pulled.`);
    process.exitCode = 1;
  }
  await client.end();
}

main().catch(async (error) => {
  console.error('Failed to sync RAG embeddings:', error);
  await client.end().catch(() => {});
  process.exit(1);
});
