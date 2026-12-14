import { allZimbabweRagCards } from '../../../data/zimbabweRagKnowledge';
import { IndexableDocument, rankDocumentsBM25 } from '../../bm25Retriever';
import { ragEvalSet } from '../../eval/ragEvalSet';

/**
 * Evaluates Serevo's BM25 RAG retriever on the labelled query set
 * (SCS 4101 Topic M: Precision@k, Recall@k, MRR, and casual-chat rejection).
 */

const corpus: IndexableDocument[] = allZimbabweRagCards.map((card) => ({
  id: card.id,
  title: card.title,
  content: card.content,
  category: card.category,
  tags: card.tags,
  type: 'cms',
}));

const positives = ragEvalSet.filter((c) => c.expectedAnyOf.length > 0);
const negatives = ragEvalSet.filter((c) => c.expectedAnyOf.length === 0);

const positiveResults = positives.map((c) => {
  const hits = rankDocumentsBM25(c.query, corpus, { limit: 3 });
  const hitIds = hits.map((h) => h.doc.id);
  const firstMatchIdx = hitIds.findIndex((id) => c.expectedAnyOf.includes(id));
  const hitAt3 = firstMatchIdx !== -1;
  const reciprocalRank = firstMatchIdx === -1 ? 0 : 1 / (firstMatchIdx + 1);
  const relevantInTop3 = hitIds.filter((id) => c.expectedAnyOf.includes(id)).length;
  const precisionAt3 = hits.length === 0 ? 0 : relevantInTop3 / hits.length;
  return { ...c, hitIds, hitAt3, reciprocalRank, precisionAt3 };
});

const negativeResults = negatives.map((c) => {
  const hits = rankDocumentsBM25(c.query, corpus, { limit: 3 });
  return { ...c, hitIds: hits.map((h) => h.doc.id) };
});

describe('BM25 RAG retriever — labelled evaluation', () => {
  afterAll(() => {
    const recallAt3 = positiveResults.filter((r) => r.hitAt3).length / positiveResults.length;
    const mrr = positiveResults.reduce((s, r) => s + r.reciprocalRank, 0) / positiveResults.length;
    const negReject = negativeResults.filter((r) => r.hitIds.length === 0).length / negativeResults.length;
    const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

    const lines = [
      '',
      '=== RAG retrieval evaluation (BM25) ===',
      `queries: ${ragEvalSet.length} (${positives.length} domain, ${negatives.length} casual negatives)`,
      `Recall@3:           ${pct(recallAt3)}`,
      `MRR:                ${mrr.toFixed(3)}`,
      `Negative rejection: ${pct(negReject)}`,
    ];
    const misses = positiveResults.filter((r) => !r.hitAt3);
    if (misses.length) {
      lines.push('', 'Missed domain queries:');
      for (const m of misses) {
        lines.push(`  "${m.query}" -> got [${m.hitIds.join(', ')}], expected one of [${m.expectedAnyOf.join(', ')}]`);
      }
    }
    const falseHits = negativeResults.filter((r) => r.hitIds.length > 0);
    if (falseHits.length) {
      lines.push('', 'False hits on casual chat:');
      for (const f of falseHits) {
        lines.push(`  "${f.query}" -> got [${f.hitIds.join(', ')}]`);
      }
    }
    // eslint-disable-next-line no-console
    console.log(lines.join('\n'));
  });

  it('retrieves a relevant approved card in top 3 for >= 95% of domain queries (Recall@3)', () => {
    const recallAt3 = positiveResults.filter((r) => r.hitAt3).length / positiveResults.length;
    expect(recallAt3).toBeGreaterThanOrEqual(0.95);
  });

  it('ranks the right card near the top (MRR >= 0.85)', () => {
    const mrr = positiveResults.reduce((s, r) => s + r.reciprocalRank, 0) / positiveResults.length;
    expect(mrr).toBeGreaterThanOrEqual(0.85);
  });

  it('returns no grounding cards on casual/off-topic chat (100% negative rejection)', () => {
    const falseHits = negativeResults.filter((r) => r.hitIds.length > 0).map((r) => `${r.query} -> ${r.hitIds.join(',')}`);
    expect(falseHits).toEqual([]);
  });

  it('weights rare domain terms higher than common words', () => {
    const pepHits = rankDocumentsBM25('pep', corpus, { limit: 1 });
    expect(pepHits[0]?.doc.id).toBe('zw-sexual-assault-pep');
  });
});
