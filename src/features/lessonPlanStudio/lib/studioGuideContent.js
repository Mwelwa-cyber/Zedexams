/**
 * The words in the Lesson Plan Studio's "How this works" guide.
 *
 * One line per wizard step (Setup, Topic and lesson, Check and generate). The
 * last line also covers what happens AFTER the wizard, which the stepper does
 * not show.
 */
export const LESSON_PLAN_GUIDE_ID = 'lesson_plan'

export const LESSON_PLAN_GUIDE_STEPS = [
  {
    title: 'Set up the lesson',
    text: 'Pick your class, subject and how long the lesson is. Today\'s date is filled in for you.',
  },
  {
    title: 'Choose the topic',
    text: 'Pick a topic and subtopic. We show what the syllabus says for it. Then say where the lesson happens.',
  },
  {
    title: 'Check it, then make it yours',
    text: 'Choose how many pages you want and press Generate. Edit anything, then save it or download it as Word.',
  },
]
