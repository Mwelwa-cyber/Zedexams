/**
 * The guided lessons there are, without their words: what the Lessons tab
 * lists. `load` brings the steps (content/) and the list of the recordings (voices/),
 * and is called only when a lesson is opened.
 *
 * A lesson is the first stage of a topic. The stages after it are named so a
 * child can see what is coming; one is opened by giving it a lesson of its own.
 */
export const GUIDED_LESSONS = Object.freeze([
  {
    id: 'verbs',
    grade: 7,
    subject: 'english',
    topic: 'Verbs',
    title: 'What is a verb?',
    learned: ['A verb is an action word', 'Ask what someone does to find it', 'Put a verb in a sentence'],
    next: ['Being words: is, am, are', 'One or many: sings, sing', 'Yesterday, today, tomorrow', 'Show what you know'],
    load: () => Promise.all([import('./content/verbs.js'), import('./voices/verbs.js')]),
  },
  {
    id: 'digestive',
    grade: 7,
    subject: 'science',
    topic: 'The Digestive System',
    title: 'The parts of the food tube',
    learned: ['The 6 parts of the food tube', 'The order food travels in', 'How to label the picture'],
    next: ['The helper organs', 'What each part does', 'The journey of food', 'Show what you know'],
    load: () => Promise.all([import('./content/digestive.js'), import('./voices/digestive.js')]),
  },
])

export const lessonById = (id) => GUIDED_LESSONS.find((l) => l.id === id) ?? null

export const lessonsForGrade = (grade) => GUIDED_LESSONS.filter((l) => l.grade === Number(grade))

/** "Blop, you choose": the first lesson not finished yet, or the first of all. */
export const blopsChoice = (lessons, done) => lessons.find((l) => !done.includes(l.id)) ?? lessons[0] ?? null
