import type { ChatHistoryItem } from './types';

/**
 * Probabilistic (Naive Bayes / log-odds) emotion classifier with negation handling
 * and multi-turn dialogue state tracking (SCS 4101 Topics 10, 11, Q4 Naive Bayes).
 *
 * Replaces first-match regex in emotionNode so:
 *  - Outputs a probability distribution over emotions rather than a hard first-match label.
 *  - Handles negation ("I'm not sad anymore", "no longer anxious", "handisi kuneta").
 *  - Carries decayed emotional state across the last 2 user turns so short follow-ups
 *    ("yeah all week", "still the same") don't drop to 'unclear'.
 *  - Falls back to 'unclear' whenever top probability is below CONFIDENCE_THRESHOLD.
 */

export const EMOTION_LABELS = [
  'exhausted',
  'overwhelmed',
  'sad',
  'frustrated',
  'relieved_or_closing',
] as const;

export type EmotionLabel = (typeof EMOTION_LABELS)[number];
export type PrimaryEmotion = EmotionLabel | 'unclear';
export type EmotionDistribution = Record<EmotionLabel, number>;

export type EmotionClassification = {
  primaryEmotion: PrimaryEmotion;
  confidence: number;
  scores: EmotionDistribution;
  negatedCues: string[];
};

type LexiconEntry = { phrase: string; weight: number };

const EMOTION_LEXICON: Record<EmotionLabel, LexiconEntry[]> = {
  exhausted: [
    { phrase: 'ndakaneta', weight: 2.2 },
    { phrase: 'ngikhathele', weight: 2.2 },
    { phrase: 'angisafuni', weight: 1.6 },
    { phrase: 'burnt out', weight: 2.0 },
    { phrase: 'burned out', weight: 2.0 },
    { phrase: 'exhausted', weight: 2.0 },
    { phrase: 'drained', weight: 1.7 },
    { phrase: 'worn out', weight: 1.7 },
    { phrase: 'no energy', weight: 1.7 },
    { phrase: 'heavy eyes', weight: 1.5 },
    { phrase: 'fatigue', weight: 1.6 },
    { phrase: 'tired', weight: 1.5 },
    { phrase: 'sleepy', weight: 1.2 },
    { phrase: 'cant sleep', weight: 1.3 },
    { phrase: "can't sleep", weight: 1.3 },
    { phrase: 'kuneta', weight: 1.8 },
    { phrase: 'khathele', weight: 1.8 },
  ],
  overwhelmed: [
    { phrase: 'kufungisisa', weight: 2.2 },
    { phrase: 'panic attack', weight: 2.3 },
    { phrase: 'heart racing', weight: 2.0 },
    { phrase: 'overwhelmed', weight: 2.1 },
    { phrase: 'panicking', weight: 2.0 },
    { phrase: 'panic', weight: 1.9 },
    { phrase: 'anxious', weight: 1.8 },
    { phrase: 'anxiety', weight: 1.8 },
    { phrase: 'spiralling', weight: 1.7 },
    { phrase: 'spiraling', weight: 1.7 },
    { phrase: 'spiral', weight: 1.5 },
    { phrase: 'stressed', weight: 1.6 },
    { phrase: 'stress', weight: 1.4 },
    { phrase: 'too much', weight: 1.1 },
    { phrase: 'worried', weight: 1.3 },
    { phrase: 'zvinorema', weight: 1.4 },
    { phrase: 'zvakaoma', weight: 1.2 },
  ],
  sad: [
    { phrase: 'ndakasuruvara', weight: 2.2 },
    { phrase: 'ndinochema', weight: 2.2 },
    { phrase: 'hopeless', weight: 2.0 },
    { phrase: 'heartbroken', weight: 2.0 },
    { phrase: 'lonely', weight: 1.8 },
    { phrase: 'empty', weight: 1.7 },
    { phrase: 'numb', weight: 1.7 },
    { phrase: 'crying', weight: 1.9 },
    { phrase: 'sad', weight: 1.8 },
    { phrase: 'alone', weight: 1.4 },
    { phrase: 'hurting', weight: 1.6 },
    { phrase: 'pain', weight: 1.3 },
    { phrase: 'grief', weight: 1.9 },
    { phrase: 'depressed', weight: 1.9 },
    { phrase: 'miss him', weight: 1.3 },
    { phrase: 'miss her', weight: 1.3 },
  ],
  frustrated: [
    { phrase: 'furious', weight: 2.1 },
    { phrase: 'angry', weight: 2.0 },
    { phrase: 'frustrated', weight: 2.0 },
    { phrase: 'irritated', weight: 1.7 },
    { phrase: 'annoyed', weight: 1.6 },
    { phrase: 'mad', weight: 1.5 },
    { phrase: 'fed up', weight: 1.7 },
    { phrase: 'unfair', weight: 1.3 },
    { phrase: 'eish', weight: 1.0 },
  ],
  relieved_or_closing: [
    { phrase: 'feel better', weight: 2.0 },
    { phrase: 'feeling better', weight: 2.0 },
    { phrase: 'better now', weight: 2.1 },
    { phrase: 'thank you', weight: 1.8 },
    { phrase: 'thanks', weight: 1.6 },
    { phrase: 'i need to go', weight: 2.0 },
    { phrase: 'goodnight', weight: 1.9 },
    { phrase: 'bye', weight: 1.8 },
    { phrase: 'relieved', weight: 2.0 },
    { phrase: 'calmer', weight: 1.8 },
    { phrase: 'mazvita', weight: 1.8 },
    { phrase: 'ngiyabonga', weight: 1.8 },
    { phrase: 'siyabonga', weight: 1.8 },
  ],
};

// Negation markers in English, Shona, and Ndebele.
const NEGATION_PATTERN =
  /\b(not|no|never|neither|nor|don'?t|doesn'?t|didn'?t|isn'?t|aren'?t|wasn'?t|weren'?t|no longer|stopped|handisi|handina|handichadi|angisi|angikhathalanga|angisazwa)\b/i;

// Relief / recovery words that, when combined with a negated negative emotion, point toward relief.
const RELIEF_MODIFIER = /\b(anymore|any more|no longer|better|now|today|finally|calmer|okay)\b/i;

// Decay weights: current turn = 1.0, previous user turn = 0.40, two turns ago = 0.20.
const TURN_WEIGHTS = [1.0, 0.4, 0.2] as const;
const CONFIDENCE_THRESHOLD = 0.4;

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isNegatedInClause(clause: string, matchIndex: number): boolean {
  const prefix = clause.slice(0, matchIndex).trim();
  if (!prefix) return false;
  // Look at the last 4 words before the matched cue inside the same clause.
  const recentWords = prefix.split(/\s+/).slice(-4).join(' ');
  return NEGATION_PATTERN.test(recentWords);
}

function scoreSingleText(
  text: string,
  turnWeight: number,
  logOdds: Record<EmotionLabel, number>,
  negatedCues: string[],
) {
  // Split into clauses on punctuation or contrast conjunctions so "not tired, but sad"
  // negates "tired" without negating "sad".
  const clauses = text
    .toLowerCase()
    .split(/[,.;!?]+|\b(?:but|however|though|although|yet|asi|kodwa)\b/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    const hasReliefModifier = RELIEF_MODIFIER.test(clause);

    for (const label of EMOTION_LABELS) {
      for (const entry of EMOTION_LEXICON[label]) {
        const re = new RegExp(`(?:^|[^\\p{L}])${escapeRegex(entry.phrase)}(?![\\p{L}])`, 'u');
        const m = re.exec(clause);
        if (!m) continue;

        if (isNegatedInClause(clause, m.index)) {
          negatedCues.push(entry.phrase);
          // Negating a negative emotion with "anymore / better / no longer" signals relief.
          if (label !== 'relieved_or_closing' && hasReliefModifier) {
            logOdds.relieved_or_closing += 1.4 * turnWeight;
          }
        } else {
          logOdds[label] += entry.weight * turnWeight;
        }
      }
    }
  }
}

export function classifyEmotion(
  message: string,
  history?: ChatHistoryItem[],
): EmotionClassification {
  const logOdds: Record<EmotionLabel, number> = {
    exhausted: 0,
    overwhelmed: 0,
    sad: 0,
    frustrated: 0,
    relieved_or_closing: 0,
  };
  const negatedCues: string[] = [];

  // Score current message first (weight 1.0).
  scoreSingleText(message, TURN_WEIGHTS[0], logOdds, negatedCues);

  // If the user is explicitly closing or expressing relief right now, don't let older
  // distress turns pull the label back to negative.
  const currentHasRelief = logOdds.relieved_or_closing > 0;
  if (!currentHasRelief && history?.length) {
    const priorUsers = history
      .filter((h) => h.sender === 'user')
      .slice(-2)
      .reverse(); // most recent prior turn first

    priorUsers.forEach((turn, idx) => {
      const weight = TURN_WEIGHTS[idx + 1];
      if (weight) {
        scoreSingleText(turn.content, weight, logOdds, []);
      }
    });
  }

  const totalEvidence = EMOTION_LABELS.reduce((sum, l) => sum + logOdds[l], 0);
  if (totalEvidence === 0) {
    return {
      primaryEmotion: 'unclear',
      confidence: 0,
      scores: {
        exhausted: 0,
        overwhelmed: 0,
        sad: 0,
        frustrated: 0,
        relieved_or_closing: 0,
      },
      negatedCues,
    };
  }

  // Softmax over log-odds to produce a calibrated probability distribution summing to 1.
  const maxVal = Math.max(...EMOTION_LABELS.map((l) => logOdds[l]));
  const exps: Record<EmotionLabel, number> = {
    exhausted: Math.exp(logOdds.exhausted - maxVal),
    overwhelmed: Math.exp(logOdds.overwhelmed - maxVal),
    sad: Math.exp(logOdds.sad - maxVal),
    frustrated: Math.exp(logOdds.frustrated - maxVal),
    relieved_or_closing: Math.exp(logOdds.relieved_or_closing - maxVal),
  };
  const expSum = EMOTION_LABELS.reduce((sum, l) => sum + exps[l], 0);

  const scores: EmotionDistribution = {
    exhausted: Number((exps.exhausted / expSum).toFixed(3)),
    overwhelmed: Number((exps.overwhelmed / expSum).toFixed(3)),
    sad: Number((exps.sad / expSum).toFixed(3)),
    frustrated: Number((exps.frustrated / expSum).toFixed(3)),
    relieved_or_closing: Number((exps.relieved_or_closing / expSum).toFixed(3)),
  };

  let bestLabel: EmotionLabel = 'exhausted';
  let bestProb = -1;
  for (const label of EMOTION_LABELS) {
    if (scores[label] > bestProb) {
      bestProb = scores[label];
      bestLabel = label;
    }
  }

  return {
    primaryEmotion: bestProb >= CONFIDENCE_THRESHOLD ? bestLabel : 'unclear',
    confidence: bestProb,
    scores,
    negatedCues,
  };
}
