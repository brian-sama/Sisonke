/**
 * Field-weighted BM25 retriever for Serevo RAG (SCS 4101 Topic M: Information Retrieval).
 *
 * Replaces raw keyword hit counting so:
 *  - rare, high-signal domain terms ("pep", "sextortion", "mutoriro", "contraception")
 *    outweigh common words ("feel", "help", "people") via IDF
 *  - card titles and tags carry higher field weight than body text
 *  - English, Shona, and Ndebele stopwords are filtered out
 *  - light English inflection normalisation catches "blackmailing" -> "blackmail",
 *    "condoms" -> "condom", "exams" -> "exam", without mangling Shona/Ndebele words
 */

export type IndexableDocument = {
  id: string;
  title: string;
  content: string;
  category: string;
  tags?: string[];
  type: 'resource' | 'cms';
};

export type RankedDocument<T extends IndexableDocument = IndexableDocument> = {
  doc: T;
  score: number;
};

const STOP_WORDS = new Set([
  // English
  'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves', 'you', 'your', 'yours',
  'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'they', 'them', 'their',
  'what', 'which', 'who', 'whom', 'this', 'that', 'these', 'those', 'am', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does',
  'did', 'doing', 'a', 'an', 'the', 'and', 'but', 'if', 'or', 'because', 'as', 'until',
  'while', 'of', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
  'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down',
  'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'can',
  'could', 'should', 'would', 'will', 'just', 'very', 'really', 'some', 'any', 'how',
  'when', 'where', 'why', 'not', 'don', 'dont', 'get', 'got', 'want', 'need', 'like',
  'know', 'think', 'feel', 'feeling', 'today', 'yesterday', 'tomorrow', 'now', 'here',
  // Shona common function words
  'ini', 'iwe', 'iye', 'isu', 'imi', 'ivo', 'kuti', 'kana', 'asi', 'uye', 'zvino',
  'saka', 'chete', 'here', 'nhasi', 'nezuro', 'mangwana', 'ndiri', 'vari', 'ari',
  // Ndebele common function words
  'mina', 'wena', 'yena', 'thina', 'lina', 'bona', 'ukuthi', 'kodwa', 'futhi',
  'njalo', 'loba', 'kuphela', 'nje', 'kakhulu', 'lamuhla', 'izolo', 'kusasa',
]);

// Short tokens (2 chars) that carry real domain meaning in Serevo.
const ALLOWED_SHORT_TOKENS = new Set(['16', '18']);

// Terms that should never be suffix-stripped (e.g. Shona/Ndebele/domain words ending in -ed/-ing/-es).
const STEM_PROTECTED = new Set([
  'mutoriro', 'broncleer', 'musombodia', 'kachasu', 'mbanje', 'kuzviuraya',
  'childline', 'musasa', 'nudes', 'stress', 'loss', 'class', 'parents', 'rights',
  'needs', 'pills', 'condoms', 'exams', 'drugs', 'friends', 'died', 'tired',
]);

/** Conservative English stemmer so inflections match without corrupting local terms. */
export function normalizeToken(raw: string): string {
  const w = raw.toLowerCase();
  if (w.length <= 3) return w;
  if (w === 'nudes') return 'nude';
  if (w === 'condoms') return 'condom';
  if (w === 'exams') return 'exam';
  if (w === 'drugs') return 'drug';
  if (w === 'pills') return 'pill';
  if (w === 'friends') return 'friend';
  if (w === 'relationships') return 'relationship';
  if (w === 'periods') return 'period';
  if (w === 'privately' || w === 'private') return 'privacy';
  if (w === 'pregnant') return 'pregnancy';
  if (w === 'panicking') return 'panic';
  if (w === 'anxious') return 'anxiety';
  if (w === 'angry') return 'anger';
  if (w === 'frustrated') return 'frustration';
  if (w === 'violent') return 'violence';
  if (w === 'abusive' || w === 'abused') return 'abuse';
  if (w === 'addicted') return 'addiction';
  if (w === 'unemployment') return 'unemployed';
  if (w === 'marrying' || w === 'married') return 'marriage';
  if (STEM_PROTECTED.has(w)) return w;

  if (w.length > 6 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 5 && w.endsWith('ied')) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith('ed') && !w.endsWith('eed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    return w.slice(0, -1);
  }
  return w;
}

export function tokenizeForSearch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => (t.length > 2 || ALLOWED_SHORT_TOKENS.has(t)) && !STOP_WORDS.has(t))
    .map(normalizeToken);
}

const FIELD_WEIGHTS = {
  title: 2.5,
  tags: 2.0,
  category: 1.2,
  content: 1.0,
} as const;

const K1 = 1.5;
const B = 0.75;
export const DEFAULT_MIN_BM25_SCORE = 1.8;

/**
 * Ranks `documents` against `query` using field-weighted Okapi BM25.
 * Pure and synchronous so it can be unit-tested and benchmarked offline.
 */
export function rankDocumentsBM25<T extends IndexableDocument>(
  query: string,
  documents: T[],
  options: { limit?: number; minScore?: number } = {},
): RankedDocument<T>[] {
  const { limit = 3, minScore = DEFAULT_MIN_BM25_SCORE } = options;
  const queryTokens = [...new Set(tokenizeForSearch(query))];
  if (queryTokens.length === 0 || documents.length === 0) return [];

  // Build weighted term-frequency maps and document lengths.
  const docStats = documents.map((doc) => {
    const tf = new Map<string, number>();
    let length = 0;

    const addField = (text: string, weight: number) => {
      const tokens = tokenizeForSearch(text);
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + weight);
        length += weight;
      }
    };

    addField(doc.title, FIELD_WEIGHTS.title);
    if (doc.tags?.length) addField(doc.tags.join(' '), FIELD_WEIGHTS.tags);
    addField(doc.category, FIELD_WEIGHTS.category);
    addField(doc.content, FIELD_WEIGHTS.content);

    return { doc, tf, length };
  });

  const N = docStats.length;
  const avgLen = docStats.reduce((sum, d) => sum + d.length, 0) / N || 1;

  // Document frequency for each unique query token.
  const df = new Map<string, number>();
  for (const tok of queryTokens) {
    let count = 0;
    for (const d of docStats) {
      if (d.tf.has(tok)) count += 1;
    }
    df.set(tok, count);
  }

  const scored: RankedDocument<T>[] = [];
  for (const d of docStats) {
    let score = 0;
    for (const tok of queryTokens) {
      const freq = d.tf.get(tok) || 0;
      if (freq === 0) continue;
      const docFreq = df.get(tok) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const norm = freq * (K1 + 1) / (freq + K1 * (1 - B + B * (d.length / avgLen)));
      score += idf * norm;
    }
    if (score >= minScore) {
      scored.push({ doc: d.doc, score: Number(score.toFixed(3)) });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
