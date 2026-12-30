/**
 * Everything the teacher search can open besides the teacher's own work: the
 * menu, the tools, the settings pages, and words for tools that were taken
 * away (they lead to what a teacher can use instead).
 *
 * Built from the menu, the studio registry and the all-tools list, so a tool
 * added to any of those is found without a line here.
 */
import { ALL_TOOLS, TEACHER_NAV_GROUPS } from './dashboardV2Config'
import { TEACHER_STUDIOS } from './teacherStudios'
import { mergeByAddress } from '../utils/teacherSearchCore'

/** Settings pages (features/teacherSettings/settingsSections.js, asserted by
 *  teacherSearchEntries.spec.js). */
export const SETTINGS_ENTRIES = [
  { id: 'set-school', label: 'School', to: '/settings/school', detail: 'Settings', keywords: ['school name', 'address', 'province'] },
  { id: 'set-branding', label: 'Branding', to: '/settings/branding', detail: 'Settings', keywords: ['badge', 'logo', 'letterhead'] },
  { id: 'set-resources', label: 'Resources', to: '/settings/resources', detail: 'Settings', keywords: ['teaching aids', 'equipment'] },
  { id: 'set-teaching-profile', label: 'Teaching Profile', to: '/settings/teaching-profile', detail: 'Settings', keywords: ['my classes', 'grades', 'subjects', 'term'] },
  { id: 'set-puff', label: 'Puff, your guide', to: '/settings/puff', detail: 'Settings', keywords: ['puff voice', 'turn puff off'] },
  { id: 'set-timetable', label: 'My Teaching Timetable', to: '/settings/timetable', detail: 'Settings', keywords: ['periods', 'today', 'lessons'] },
  { id: 'set-ai', label: 'AI Preferences', to: '/settings/ai', detail: 'Settings', keywords: ['language', 'writing style'] },
  { id: 'set-memory', label: 'AI Memory', to: '/settings/memory', detail: 'Settings', keywords: ['usage', 'remember'] },
  { id: 'set-defaults', label: 'Smart Defaults', to: '/settings/defaults', detail: 'Settings', keywords: ['difficulty', 'duration'] },
  { id: 'set-security', label: 'Security', to: '/settings/security', detail: 'Settings', keywords: ['password', 'devices', 'login', 'delete account'] },
  { id: 'set-notifications', label: 'Notification settings', to: '/settings/notifications', detail: 'Settings', keywords: ['alerts', 'email'] },
  { id: 'set-appearance', label: 'Appearance', to: '/settings/appearance', detail: 'Settings', keywords: ['theme', 'night', 'dark', 'colour', 'text size'] },
  { id: 'set-subscription', label: 'Subscription settings', to: '/settings/subscription', detail: 'Settings', keywords: ['plan', 'payment'] },
  { id: 'set-advanced', label: 'Advanced', to: '/settings/advanced', detail: 'Settings', keywords: ['autosave', 'drafts', 'share', 'sharing', 'templates'] },
]

/** Search words for menu pages that are not studios. */
const PAGE_WORDS = {
  '/teacher': ['home', 'start'],
  '/teacher/library': ['saved', 'documents', 'files', 'folders'],
  '/teacher/assessment-papers': ['tests', 'papers', 'exams', 'topic test', 'end of term', 'question bank', 'marking key'],
  '/teacher/attendance': ['mark register', 'attendance', 'absent'],
  '/teacher/register': ['pupils', 'learners', 'names'],
  '/teacher/subscription': ['plan', 'pay', 'upgrade', 'mobile money', 'receipt', 'invoice'],
  '/teacher/help': ['whatsapp', 'contact', 'problem', 'support', 'questions'],
  '/teacher/drafts': ['recover', 'unsaved', 'lost work'],
  '/settings/profile': ['name', 'photo'],
  '/settings': ['preferences', 'account'],
}

const ACTIONS = [
  { id: 'new-assessment', label: 'New assessment', to: '/teacher/assessment-papers/new', detail: 'Make a test or an exam paper', keywords: ['create', 'test', 'exam', 'paper'] },
  { id: 'new-class', label: 'New class', to: '/teacher/register/new', detail: 'Add a class and its learners', keywords: ['create', 'class list', 'register', 'pupils'] },
  { id: 'my-lessons', label: 'Slide lessons', to: '/teacher/lessons', detail: 'Lessons with slides', keywords: ['slides', 'presentation'] },
  { id: 'sba-secondary', label: 'Secondary SBA', to: '/teacher/generate/sba-secondary', detail: 'Language tasks for Forms 2 and 3', keywords: ['form', 'english', 'literature', 'zambian languages'] },
]

/** Tools that were taken away, by tool id (config/studioAvailability.js). */
export const REMOVED_TOOL_ENTRIES = [
  { id: 'was-homework', tool: 'homework', label: 'Homework', to: '/teacher/assessment-papers/new', detail: 'No longer a tool. Set the questions in Assessments.' },
  { id: 'was-worksheet', tool: 'worksheet', label: 'Worksheets', to: '/teacher/assessment-papers/new', detail: 'No longer a tool. Set the questions in Assessments.', keywords: ['exercise', 'practice'] },
  { id: 'was-notes', tool: 'notes', label: 'Teacher Notes', to: '/teacher/library', detail: 'No longer a tool. Yours are in My Library.', keywords: ['notes studio'] },
  { id: 'was-flashcards', tool: 'flashcards', label: 'Flashcards', to: '/teacher/library', detail: 'No longer a tool. Yours are in My Library.', keywords: ['cards'] },
  { id: 'was-rubric', tool: 'rubric', label: 'Rubrics', to: '/teacher/library', detail: 'No longer a tool. Yours are in My Library.', keywords: ['rubric'] },
]

/**
 * @param {{ filterEntries: Function, isAvailable: Function }} availability
 *   from useStudioAvailability, so a tool that is not offered is not found.
 */
export function buildToolEntries({ filterEntries, isAvailable }) {
  const menu = TEACHER_NAV_GROUPS.flatMap((g) => g.items).map((item) => ({
    id: item.id, label: item.label, to: item.to, keywords: PAGE_WORDS[item.to] || [],
  }))
  const studios = TEACHER_STUDIOS
    .filter((s) => s.route !== '/teacher/assessment-papers/new')
    .map((s) => ({ id: s.id, label: s.title, to: s.route, detail: s.description, keywords: s.keywords }))
  const tools = ALL_TOOLS.map((t) => ({ id: t.id, label: t.label, to: t.to, keywords: PAGE_WORDS[t.to] || [] }))
  return [
    ...mergeByAddress(filterEntries([...menu, ...studios, ...tools, ...ACTIONS, ...SETTINGS_ENTRIES])),
    ...REMOVED_TOOL_ENTRIES.filter((e) => !isAvailable(e.tool)),
  ]
}
