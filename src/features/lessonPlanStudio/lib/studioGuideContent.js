/**
 * The words in the Lesson Plan Studio's "How this works" guide.
 *
 * Four steps, not the wizard's five: Lesson Context and Format & Options are
 * one decision to a teacher reading this for the first time ("how should it
 * look"), and the last line covers what happens AFTER the wizard, which the
 * stepper does not show.
 */
export const LESSON_PLAN_GUIDE_ID = 'lesson_plan'

export const LESSON_PLAN_GUIDE_STEPS = [
  {
    title: 'Set up the lesson',
    text: 'Pick your class, subject, the date and how long the lesson is.',
  },
  {
    title: 'Choose the topic',
    text: 'Pick a topic and subtopic. We show what the syllabus says for it.',
  },
  {
    title: 'Choose how it should look',
    text: 'Pick where the lesson happens, how many pages you want and the layout.',
  },
  {
    title: 'Create it, then make it yours',
    text: 'Check your choices and press Generate. Edit anything, then save it or download it as Word.',
  },
]
