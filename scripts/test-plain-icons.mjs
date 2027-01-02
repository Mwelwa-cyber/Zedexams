/**
 * The sparkle star stays off the teacher and admin sides (owner, 2027-01-02).
 *
 * A star on a button says "made with AI" and nothing about what the button
 * does. Every teacher and admin place has a plain icon that does say it, or no
 * icon. The learners' side and the public pages are not part of the rule.
 *
 * Three forms are looked for, because all three were in use: the Sparkles icon
 * of either icon set, the sparkles emoji, and the four-pointed star character.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const STAR = /\b(?:Icon)?Sparkles(?:Icon)?\b|[✨✦]/u

/** Folders only teachers and admins open. */
const FEATURES = readdirSync('src/features').filter((name) => name.startsWith('admin') || [
  'assessmentStudio', 'classList', 'classTimetable', 'curriculumBrowsers', 'dashboardV2', 'drafts',
  'flashcards', 'homework', 'lessonPlanStudio', 'markSchedule', 'puffAnswers', 'puffGuide', 'quizEditor',
  'recordOfWork', 'register', 'rubric', 'sba', 'schemeOfWork', 'studioFeedback', 'teacherBooks',
  'teacherHome', 'teacherLibrary', 'teacherNotes', 'teacherPaywall', 'teacherSettings', 'teacherShell',
  'templateBank', 'visualStudio', 'weeklyForecast', 'worksheet',
].includes(name)).map((name) => `src/features/${name}`)

/** Single files: shared studio pieces, and admin pages kept beside learner ones. */
const FILES = [
  'src/shared/components/StudioPageHeader.jsx',
  'src/shared/components/StudioHeader.jsx',
  'src/shared/components/studioFields.jsx',
  'src/shared/components/GeneratorStudioShell.jsx',
  'src/shared/components/ImageEditorModal.jsx',
  'src/app/guards/LearnerOnlyRoute.jsx',
  'src/app/guards/LockedStudio.jsx',
  'src/features/notes/components/PublishToggle.jsx',
  'src/features/subscription/components/TeacherTrialOfferCard.jsx',
  'src/features/subscription/components/TopUpModal.jsx',
  'src/features/subscription/components/SubscriptionStatusBanner.jsx',
  'src/features/subscription/lib/upgradeScenarios.js',
  'src/utils/teacherLibraryService.js',
  'src/utils/adminGenerationsService.js',
  'src/utils/teacherDashboardIntel.js',
  ...readdirSync('src/features/notes/pages').filter((f) => f.startsWith('Admin')).map((f) => `src/features/notes/pages/${f}`),
]

function walk(path, out = []) {
  if (statSync(path).isDirectory()) for (const name of readdirSync(path)) walk(join(path, name), out)
  else if (/\.jsx?$/.test(path)) out.push(path)
  return out
}

/** Comments may speak of the star; only what is drawn counts. */
const isComment = (line) => /^\s*(?:\/\/|\*|\/\*|\{\/\*)/.test(line)

const files = [...FEATURES, ...FILES].flatMap((path) => walk(path))
assert.ok(files.length > 200, `only ${files.length} files looked at: have the folders moved?`)

const found = files.flatMap((file) => readFileSync(file, 'utf8').split('\n')
  .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
  .filter(({ line }) => STAR.test(line) && !isComment(line)))

assert.deepEqual(
  found.map(({ at, line }) => `${at}  ${line.trim().slice(0, 90)}`), [],
  'The sparkle star is back on the teacher or admin side. Use an icon that says what the button does.',
)

// A studio heading carries an icon from the menu, never an emoji mascot.
// LockedStudio draws the sample pages' own glyphs and is the one exception.
const mascots = files.filter((file) => !file.endsWith('LockedStudio.jsx') && !file.endsWith('.spec.jsx'))
  .filter((file) => /<StudioPageHeader\b[^>]*?\bemoji=/s.test(readFileSync(file, 'utf8')))
assert.deepEqual(mascots, [], 'These studio headings draw an emoji. Pass `icon` instead.')

console.log(`plain icons: ${files.length} teacher and admin files, no star and no mascot headings`)
