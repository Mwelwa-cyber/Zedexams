/**
 * What Premium adds for a learner. THE one list: every learner screen that says
 * what paying gets reads it from here, so two screens cannot promise different
 * things.
 *
 * Each line must be something a free learner does NOT have. Marking, results,
 * progress, weak topics and leaderboards are free on every plan, so they are
 * never listed. Held by test:plan-claims.
 *
 * No imports, so the node suites and any surface can read it.
 */
export const LEARNER_BENEFITS = Object.freeze([
  'Every note, right to the end',
  'Listen to notes read aloud',
  'All the questions in every past paper quiz',
  'Exam mode with the clock',
  'Every quiz and game',
])

/**
 * What a plan opens for a learner whose own grade is not open yet: the past
 * papers only. Their notes, quizzes and games are still "coming soon", so no
 * screen may list those lines to them. Each line is one of LEARNER_BENEFITS.
 */
export const LEARNER_PAPER_BENEFITS = Object.freeze([
  'All the questions in every past paper quiz',
  'Exam mode with the clock',
])

/** What a learner has without paying. */
export const LEARNER_FREE = Object.freeze([
  'Today’s Quiz, every day',
  'The start of every note',
  'Free questions in every past paper quiz',
  'Your scores, weak topics and progress',
])
