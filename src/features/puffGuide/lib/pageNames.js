/**
 * "Open a lesson plan": Puff opens a page by its name. Only words are compared,
 * here on the page: never the AI, never the server, and never a question less
 * for today. The rule is the owner's (2026-12-31). test:puff-pages.
 */
import { PARTS } from './parts.js'

/** What teachers call each part, besides its own name. */
const CALLED = {
  'assessment-papers': 'assessments|assessment|assessment studio|assessment paper studio|test paper|test papers|tests|test|new test|exam|exams|exam paper|exam papers|new test paper',
  'assessment-list': 'my assessment papers|my papers|my test papers|my tests|my exams|assessment papers',
  'question-bank': 'question bank|questions bank',
  'lesson-plans': 'lesson plans|lesson plan|lesson planner|lesson plan studio|new lesson plan|lesson planning',
  schemes: 'schemes of work|scheme of work|schemes|scheme',
  'weekly-focus': 'weekly forecast|weekly forecasts|forecast|forecasts|weekly focus',
  'record-of-work': 'record of work|records of work',
  'class-timetable': 'class timetable|class time table|timetable|time table',
  'past-papers': 'past papers|past paper|ecz papers|ecz past papers|mock papers',
  'exam-timetable': 'exam timetable|examination timetable|exams timetable|exam time table',
  'template-bank': 'template bank|templates',
  zedphonics: 'zedphonics|zed phonics|phonics',
  lessons: 'slide lessons|slides|my slide lessons',
  'notes-guides': 'books and guides|books guides|books|the books|my books|guides|workbooks|worksheets',
  'mark-schedule': 'mark schedule|mark schedules|marks schedule|report cards',
  sba: 'school based assessment|sba|school based assessments',
  'sba-primary': 'primary sba studio|primary sba',
  'sba-secondary': 'secondary sba studio|secondary sba',
  'sba-planner': 'sba year planner|sba planner',
  'sba-tracker': 'sba mark tracker|sba tracker',
  'class-list': 'class list|class lists|my class|my classes|classes|learners|my learners',
  'class-results': 'results and analysis|results analysis|results|class results',
  'class-register': 'class register|register|registers|attendance|attendance register',
  syllabus: 'syllabi studio|syllabus|syllabi',
  curriculum: 'curriculum',
  'school-calendar': 'school calendar|calendar|term dates',
  home: 'go home|take me home|home|home page|homepage|dashboard|my dashboard',
  library: 'my library|library|my documents|documents|saved documents',
  drafts: 'drafts|my drafts',
  notifications: 'notifications|my notifications|the bell|bell',
  account: 'my profile|my account|account',
  subscription: 'subscription page|subscription|my subscription|my plan|plans|payments',
  offline: 'offline library|offline',
  help: 'help and support|help support|help|support',
  settings: 'settings|setting|my settings',
  'set-profile': 'profile settings|profile|my name',
  'set-security': 'security|password|my password|password settings',
  'set-school': 'school|school details|my school|school settings',
  'set-branding': 'branding|logo|school logo|my logo',
  'set-resources': 'resources|school resources',
  'set-teaching-profile': 'teaching profile|my teaching profile',
  'set-timetable': 'my teaching timetable|teaching timetable|my timetable',
  'set-ai': 'ai preferences|ai settings',
  'set-memory': 'ai memory',
  'set-defaults': 'smart defaults',
  'set-notifications': 'notification settings|notifications settings',
  'set-appearance': 'appearance|appearance settings|theme|text size',
  'set-subscription': 'subscription settings',
  'set-advanced': 'advanced|advanced settings',
  'set-puff': 'puff your guide|puff settings',
}
export const NAMES = new Map(Object.entries(CALLED).flatMap(([id, names]) => names.split('|').map((n) => [n, id])))
const partOf = (id) => PARTS.find((p) => p.id === id) ?? null

const flat = (text) => text.toLowerCase().replace(/&/g, ' and ').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
  .replace(/^(?:(?:please|kindly|puff|hello|hi|hey|ok|okay) )+/, '').replace(/(?: (?:please|puff|thanks|thank you|now|for me))+$/, '').trim()

/** The part with this name, or null. "The register page" is the register. */
function named(words) {
  const bare = words.replace(/^(?:(?:a|an|the|me|up|to|new) )+/, '').replace(/ (?:page|pages|studio|tool|section|tab|screen)$/, '')
  const id = [words, bare, bare.replace(/^my /, ''), `my ${bare}`].map((n) => NAMES.get(n)).find(Boolean)
  return id ? partOf(id) : null
}

const ASKED = '(?:(?:can|could|will|would) you |i want (?:you )?to |i would like (?:you )?to |id like (?:you )?to |lets |just |now )*'
const OPENS = new RegExp(`^${ASKED}(?:open|go to|go back to|take me (?:back )?to|bring me to|bring up|launch|visit) (?:up )?(.+)$`)
// These begin a question as often as they ask for a page, so without a page of that name they are a question.
const SHOWS = new RegExp(`^${ASKED}(?:show me|show|see|let me see|find|start) (.+)$`)

/**
 * {page: part} when the words ask for a page, {page: null} when they ask for
 * one that ZedExams does not have, or null when it is a question.
 */
export function pageAskedFor(text) {
  const words = flat(text)
  if (NAMES.has(words)) return { page: partOf(NAMES.get(words)) }
  const opens = words.match(OPENS)
  if (opens) {
    const page = named(opens[1])
    if (page) return { page }
    // "Open a test I made before" tells more than a name: that is for Puff to answer.
    return opens[1].split(' ').length <= 3 ? { page: null } : null
  }
  const shows = words.match(SHOWS)
  const page = shows && named(shows[1])
  return page ? { page } : null
}

/** What Puff says as it opens a page. Written, until it is recorded: docs/puff-answers.md. */
export const hereIs = (part) => {
  if (part.id === 'home') return 'Here is your Home page.'
  if (part.id === 'subscription') return 'Here is the Subscription page.'
  if (part.id === 'notifications') return 'Press the bell at the top to see your notifications.'
  const { name } = part
  return part.group === 'Settings' && part.id !== 'settings' ? `Here is ${name}, in Settings.` : `Here is ${name}.`
}

/** Hello, thank you, who are you: a kind word back, with nothing asked of anyone. */
export function smallTalk(text) {
  const words = flat(text) || text.toLowerCase().replace(/[^a-z ]/g, '').trim()
  if (/^(?:thanks?(?: you)?(?: so much| very much| a lot)?|ok thanks|zikomo(?: kwambiri)?|natotela)$/.test(words)) return 'welcome'
  if (/^(?:hello|hi|hey|good (?:morning|afternoon|evening)|muli bwanji|muli shani|mwabuka(?: bwanji)?|puff|who are you|what (?:are|is) (?:you|puff)|what can (?:you do|i ask(?: you)?)|what do you do)$/.test(words)) return 'whoIAm'
  return null
}
