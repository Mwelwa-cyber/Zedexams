/**
 * A made-up Teacher's Guide, for tests only. This repository is public, so no
 * real guide may be written here (guideIndex.js): this one takes its title,
 * subject, grade, quiz letters and number of checks from the learner note it is
 * given, and every other line is invented filler.
 */
const line = (what) => `A made-up ${what}.`
const pair = (q, a) => ({ q: line(q), a: line(a) })

const period = (n, title) => ({
  label: `Period ${n}`,
  title,
  background: [line(`background line for period ${n}`)],
  say: [line(`thing to say in period ${n}`)],
  steps: [
    { when: 'Start', mins: '5 min', what: line('start') },
    { when: 'Teach', mins: '15 min', what: line('teaching step') },
    { when: 'Do', mins: '15 min', what: line('activity step') },
    { when: 'Check', mins: '5 min', what: line('check') },
  ],
  ask: [pair('question', 'answer')],
  activity: { title: `Made-up activity ${n}`, rows: [pair('activity row', 'activity answer')] },
  exit: pair('exit question', 'exit answer'),
  reteach: line('reteach idea'),
  help: line('help idea'),
  stretch: line('stretch idea'),
})

/** The three period titles every made-up guide has. */
export const MADE_UP_PERIODS = ['Made-up period one', 'Made-up period two', 'Made-up period three']

/**
 * A whole guide (guideCore.validateGuide finds nothing) for `note`, a note of
 * the Grade-7 bundle; `seed` is the bundle, for the practice quiz's letters.
 */
export function madeUpGuide(note, seed) {
  const quizBlock = (note.blocks || []).find((b) => b.type === 'quiz')
  const bank = (quizBlock && seed?.quizzes?.[quizBlock.quizKey]) || []
  const count = (type) => (note.blocks || []).filter((b) => b.type === type).length
  return {
    noteKey: note.seedKey,
    title: note.title,
    grade: String(note.grade),
    subject: note.subject,
    minutesPerPeriod: 40,
    outcomes: [line('outcome')],
    bigIdeas: [line('big idea')],
    keyWords: ['made-up'],
    needs: [line('thing to bring')],
    examples: [line('Zambian example')],
    mixups: [{ wrong: line('mix-up'), right: line('right idea') }],
    periods: MADE_UP_PERIODS.map((title, i) => period(i + 1, title)),
    answers: {
      quiz: bank.map((q) => ({ letter: 'ABCD'[q.answer], text: line('quiz answer') })),
      sectionChecks: Array.from({ length: count('sectioncheck') }, () => line('check answer')),
      quickChecks: Array.from({ length: count('quickcheck') }, () => line('quick check answer')),
    },
  }
}
