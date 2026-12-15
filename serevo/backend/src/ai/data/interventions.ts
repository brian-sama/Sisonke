export type Intervention = {
  id: string;
  triggerTags: string[];
  exerciseName: string;
  instructionBlocks: string[];
  presentationStyle: 'step_by_step' | 'single_step';
};

export const interventions: Intervention[] = [
  {
    id: 'grounding-54321',
    triggerTags: ['anxiety', 'panic', 'overwhelm', 'kufungisisa', 'panic attack'],
    exerciseName: '5-4-3-2-1 Grounding',
    instructionBlocks: [
      'Look around and name 5 things you can see.',
      'Now notice 4 things you can physically feel.',
      'Take a slow breath and name 3 things you can hear.',
      'Notice 2 things you can smell.',
      'Finally, notice 1 thing you can taste.',
    ],
    presentationStyle: 'step_by_step',
  },
  {
    id: 'box-breathing',
    triggerTags: ['stress', 'heart racing', 'panic', 'tense', 'anxious'],
    exerciseName: 'Box Breathing',
    instructionBlocks: [
      'Breathe in slowly for 4 seconds.',
      'Hold for 4 seconds.',
      'Breathe out slowly for 4 seconds.',
      'Hold empty for 4 seconds.',
    ],
    presentationStyle: 'step_by_step',
  },
  {
    id: 'rest-anchor',
    triggerTags: ['tired', 'exhausted', 'ndakaneta', 'ngikhathele', 'burnout', 'depleted', 'drained'],
    exerciseName: 'Rest Anchor',
    instructionBlocks: [
      'You do not need to solve anything right now.',
      'Place one hand on your chest and feel your breath — slow and quiet. That is enough.',
    ],
    presentationStyle: 'single_step',
  },
  {
    id: 'grief-anchor',
    triggerTags: ['grief', 'loss', 'died', 'passed away', 'bereavement', 'ndinochema', 'ndakasuruvara', 'sad', 'lonely'],
    exerciseName: 'Grief Anchor',
    instructionBlocks: [
      'You are allowed to feel everything you are feeling right now.',
      'Say the name of the person or thing you lost — out loud or quietly — and let yourself acknowledge what they meant to you.',
    ],
    presentationStyle: 'single_step',
  },
  {
    id: 'friendship-bench-one-problem',
    triggerTags: ['overwhelmed', 'stuck', 'stress', 'problem', 'too much'],
    exerciseName: 'One Manageable Problem',
    instructionBlocks: [
      'Let us choose just one small part of this problem for now.',
      'What is the one thing that feels most urgent or most possible to face today?',
    ],
    presentationStyle: 'single_step',
  },
  {
    id: 'cbt-thought-check',
    triggerTags: ['cbt', 'negative thoughts', 'worthless', 'failure', 'always fail', 'self-doubt', 'overthinking'],
    exerciseName: 'CBT 3-Step Thought Check',
    instructionBlocks: [
      'Notice the harsh thought and label it: "My mind is telling me..." rather than treating it as a proven fact.',
      'Ask what one kind, realistic thing you would say to a close friend facing the exact same situation.',
    ],
    presentationStyle: 'step_by_step',
  },
  {
    id: 'behavioral-activation-step',
    triggerTags: ['unmotivated', 'empty', 'numb', 'low mood', 'depression', 'cant get up'],
    exerciseName: 'One Tiny Uplifting Step',
    instructionBlocks: [
      'When energy is low, pick one 5-minute action that needs very little effort — a glass of water, opening a curtain, or texting one trusted person.',
      'Notice how it feels afterwards without expecting perfection.',
    ],
    presentationStyle: 'single_step',
  },
  {
    id: 'trauma-present-anchor',
    triggerTags: ['flashback', 'flashbacks', 'nightmare', 'triggered', 'trauma'],
    exerciseName: 'Present-Moment Safety Anchor',
    instructionBlocks: [
      'Press both feet flat against the floor and notice the solid ground holding you up right now.',
      'Look around the room, silently name today’s day and three ordinary objects you can see, and take one slow exhale.',
    ],
    presentationStyle: 'step_by_step',
  },
];

export function selectIntervention(message: string, emotion?: string) {
  const haystack = `${message} ${emotion || ''}`.toLowerCase();
  return interventions.find((item) =>
    item.triggerTags.some((tag) => haystack.includes(tag.toLowerCase())),
  );
}
