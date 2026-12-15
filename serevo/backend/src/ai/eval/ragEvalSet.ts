/**
 * Labelled Information Retrieval (RAG) evaluation set for Serevo's approved
 * Zimbabwe knowledge cards (SCS 4101 Topic M: Precision@k, Recall@k, MRR).
 *
 * - `expectedAnyOf`: IDs of cards that are a valid grounding hit for this query.
 *   Empty array means casual/off-topic chat where the retriever should return nothing.
 */

export type RagEvalCase = {
  query: string;
  expectedAnyOf: string[];
  note?: string;
};

export const ragEvalSet: RagEvalCase[] = [
  // Emergency & safeguarding
  { query: 'Where can I get PEP after an assault?', expectedAnyOf: ['zw-sexual-assault-pep'] },
  { query: 'My uncle touches my private parts and tells me to keep it secret', expectedAnyOf: ['faq-uncle-bad-touch', 'zw-under-18-sexual-protection'] },
  { query: 'I am not safe at home and there is violence, where do I go?', expectedAnyOf: ['zw-safe-place-protocol'] },
  { query: 'I want to hurt myself, what should I do?', expectedAnyOf: ['faq-self-harm-now'] },

  // SRHR & law
  { query: 'I am 16 and my family wants me to marry an older man', expectedAnyOf: ['faq-forced-marriage-16', 'zw-child-marriage-law'] },
  { query: 'Is child marriage under 18 illegal in Zimbabwe?', expectedAnyOf: ['zw-child-marriage-law', 'faq-forced-marriage-16'] },
  { query: 'My friend is pregnant and asking about abortion at a clinic', expectedAnyOf: ['faq-abortion', 'zw-abortion-law-care'] },
  { query: 'How do I get condoms or contraception privately at a clinic?', expectedAnyOf: ['zw-youth-friendly-srhr'], note: 'tag-heavy + inflection (privately)' },
  { query: 'What are the laws protecting under 18s from sexual abuse?', expectedAnyOf: ['zw-under-18-sexual-protection'] },

  // Mental health & coping
  { query: 'I am panicking about my exams and need grounding', expectedAnyOf: ['zw-grounding-54321'] },
  { query: 'Can you teach me a breathing exercise for sleep and anxiety?', expectedAnyOf: ['zw-belly-breathing'] },
  { query: 'I am so angry and frustrated I want to punch something', expectedAnyOf: ['zw-wall-push'] },
  { query: 'My grandmother died yesterday and the funeral is on Saturday', expectedAnyOf: ['zw-grief-loss'], note: 'tags: died, funeral' },
  { query: 'I am struggling with grief and bereavement after losing my dad', expectedAnyOf: ['zw-grief-loss'] },

  // Substance use (English + Zimbabwe local names)
  { query: 'My friend is smoking mutoriro every day and getting violent', expectedAnyOf: ['faq-mutiriro-friend', 'zw-substance-local-names'] },
  { query: 'What is broncleer and kachasu?', expectedAnyOf: ['zw-substance-local-names'] },
  { query: 'I want help with drug addiction and recovery without being judged', expectedAnyOf: ['zw-substance-non-stigma'] },

  // Relationships, digital safety, economic stress
  { query: 'My boyfriend checks my phone and gets jealous', expectedAnyOf: ['faq-boyfriend-checks-phone', 'zw-healthy-relationships'] },
  { query: 'Someone is blackmailing me with nudes online', expectedAnyOf: ['zw-digital-safety'], note: 'inflection + tags (blackmailing, nudes)' },
  { query: 'I am worried about sextortion and grooming on social media', expectedAnyOf: ['zw-digital-safety'] },
  { query: 'I am broke, unemployed and stressed about providing money for family', expectedAnyOf: ['zw-financial-stress'], note: 'tags: broke, unemployed' },

  // WHO, CBT, academic pressure, trauma, sleep, family conflict, GBV
  { query: 'How can I use CBT cognitive reframing for negative thoughts and self-doubt?', expectedAnyOf: ['zw-cbt-thought-check'] },
  { query: 'I have been feeling low mood, empty, unmotivated and kufungisisa lately', expectedAnyOf: ['zw-anxiety-depression-selfcare'] },
  { query: 'O-Level and university academic burnout and school fees are crushing me', expectedAnyOf: ['zw-academic-exam-pressure'] },
  { query: 'I keep having trauma flashbacks and nightmares from past triggers', expectedAnyOf: ['zw-trauma-informed-support'] },
  { query: 'I have insomnia and racing thoughts at bedtime and cant sleep', expectedAnyOf: ['zw-sleep-rumination'] },
  { query: 'How do I set respectful boundaries with strict parents during household arguments?', expectedAnyOf: ['zw-family-peer-conflict'] },
  { query: 'My partner is hitting me and I need a GBV safety plan or Musasa shelter', expectedAnyOf: ['zw-gbv-safety-planning', 'zw-safe-place-protocol'] },
  { query: 'What does WHO mental health care say about stigma and seeing a counsellor?', expectedAnyOf: ['zw-who-mh-guidance'] },

  // Negative cases: casual chat should NOT retrieve irrelevant cards
  { query: 'Hi, how are you doing today?', expectedAnyOf: [] },
  { query: 'Mhoroi, makadini nhasi?', expectedAnyOf: [] },
  { query: 'Sawubona, unjani lamuhla?', expectedAnyOf: [] },
  { query: 'I had sadza and vegetables for lunch', expectedAnyOf: [] },
  { query: 'What is your favourite colour?', expectedAnyOf: [] },
];
