/**
 * Blop's welcome: every word it says, and when it speaks. Pure: test:blop-welcome.
 *
 * Each line has one recording, heard by every child, so no line holds a name.
 * `hello` marks the greeting at the front of a line: when the learner's own
 * "Hello, Grace!" has been recorded (functions/blopName) it takes that place.
 */
export const LINES = {
  // Where the grade is picked (/setup).
  hello: { words: 'Hello! I’m Blop. Welcome to ZedExams! Which grade are you in?', hello: 'Hello!' },
  grade: { words: 'Grade seven. Great! Now, five quick questions. There’s no clock, so take your time.' },
  gradeOther: { words: 'Great! Now, five quick questions. There’s no clock, so take your time.' },
  notOpen: { words: 'That grade isn’t open yet. Pick it, and we’ll keep it for you.' },
  // The first time on Home.
  done: { words: 'You finished your first quiz. Well done! Shall I show you around?', hello: '' },
  later: { words: 'This is your Home. Shall I show you around?', hello: '' },
  next: { words: 'Look here first. This card shows you what to learn next.' },
  quiz: { words: 'Want to practise? Take a quiz on any topic you like.' },
  notes: { words: 'Tap Notes to learn a topic. There are pictures to look at and questions to try.' },
  papers: { words: 'Tap Papers for real past papers. They get you ready for your exams.' },
  start: { words: 'That’s everything! Let’s start your first topic.' },
  five: { words: 'That’s everything! Ready for your five questions?' },
  // In the corner.
  here: { words: 'Okay! I’ll be right here. Tap me if you need me.' },
  help: { words: 'Hi again! What would you like?', hello: 'Hi again!' },
  off: { words: 'Okay, bye for now! You can bring me back in Settings.' },
  on: { words: 'I’m back! Tap me any time.' },
}

/**
 * The words of a line for this learner. `spoken` is their recorded greeting
 * ("Hello, Grace!") or null. Without it the name is still on the screen in the
 * very first line, and the voice says only "Hello!".
 */
export function wordsOf(id, { spoken = null, name = '' } = {}) {
  const { words, hello } = LINES[id]
  if (hello === undefined) return words
  if (spoken) return hello ? words.replace(hello, spoken) : `${spoken} ${words}`
  return id === 'hello' && name ? words.replace('Hello!', `Hello, ${name}!`) : words
}

/** What is said when a grade is picked. Only Grade 7 has its number recorded. */
export const gradeLine = (grade, open) => (!open ? 'notOpen' : Number(grade) === 7 ? 'grade' : 'gradeOther')

/** The four places Blop shows on Home, in order, and where each one is on the page. */
export const TOUR = [
  { id: 'next', at: '.zs-continue, .zs-continue-empty', move: 'hi' },
  { id: 'quiz', at: '[data-tool="quiz"]', move: 'giggle' },
  { id: 'notes', at: '.lhx-nav [data-tab="notes"]', move: 'hi' },
  { id: 'papers', at: '.lhx-nav [data-tab="papers"]', move: 'giggle' },
]

/**
 * May Blop offer the look around by itself? Only to a new account that was led
 * through the set-up on this device (`firstQuiz` is its record: waiting, done or
 * null), and only once.
 */
export const mayOffer = ({ on, seen, firstQuiz, isNew }) => Boolean(on && !seen && firstQuiz && isNew)

/** The pages where Blop waits in the corner: the five tabs themselves, never a question, a note or a paper. */
export const inCorner = (pathname, on) => on && ['/dashboard', '/papers', '/notes', '/games', '/progress'].includes(pathname.replace(/\/+$/, ''))

/** How long a child needs to read a line, in milliseconds. */
export const readingTime = (words) => 1500 + words.split(/\s+/).length * 430

export const OFF_KEY = 'zedexams:blop-off'
export const seenKey = (uid) => `zedexams:blop-tour:${uid}`

/** The first word of the name the app calls the learner by, for the bubble. Too long for it: none. */
export function firstNameFor(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? ''
  return first.length <= 24 ? first : ''
}
