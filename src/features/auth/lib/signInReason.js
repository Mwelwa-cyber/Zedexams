/**
 * The line under "Welcome back" when a page sent the person here (`?next=`):
 * what signing in opens. Anything not listed gets the plain line.
 */
const REASONS = [
  [/^\/notes(\/|$)/, 'Sign in to open your notes'],
  [/^\/progress$/, 'Sign in to see your progress'],
  [/^\/my-papers$/, 'Sign in to see your past attempts'],
  [/^\/(papers|games|daily)\/leaderboard$/, 'Sign in to see the leaderboard'],
  [/^\/papers\/./, 'Sign in, then carry on with your past paper'],
  [/^\/topics\/./, 'Sign in, then carry on with your quiz'],
  [/^\/games(\/|$)/, 'Sign in, then carry on with your game'],
  [/^\/daily$/, 'Sign in to do today’s quiz'],
  [/^\/(take-quiz|quizzes)(\/|$)/, 'Sign in to take a quiz'],
  [/^\/timetable$/, 'Sign in to see the exam timetable'],
]

/** @param {string|null} path the page they asked for, query allowed */
export function signInReason(path) {
  const bare = String(path || '').split(/[?#]/)[0]
  return REASONS.find(([pattern]) => pattern.test(bare))?.[1] || 'Sign in to your account'
}
