/**
 * The phone's Back button closes the window on top, never the page behind it.
 *
 * The app does that by sending an Escape to the top `[aria-modal="true"]`
 * (src/shared/utils/backHandlerCore.js). So a full-screen window in the teacher
 * tools needs both: the mark, and something that answers Escape. Without them
 * Back leaves the studio and the work in it, which is what happened with the
 * camera, the picture bank and the class list pages.
 *
 * Run: node scripts/test-overlay-back.test.js  (npm run test:overlay-back)
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FEATURES = ['adminContent', 'adminShell', 'assessmentStudio', 'classList', 'classTimetable', 'flashcards', 'lessonPlanStudio', 'lessons', 'papers', 'quizEditor', 'register', 'teacherLibrary', 'teacherSettings']

const OVERLAY = /fixed inset-0|sv-modal-bg|sv-crop-root|tset-tp-modal\b|role="dialog"/
const ANSWERS = /\buse(?:StudioDialog|FocusTrap|BackHandler)\(|['"]Escape['"]|<ResponsiveModal\b/
const withoutComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** What is wrong with this file's window, or null. */
export function overlayProblem(source) {
  const code = withoutComments(source)
  if (!OVERLAY.test(code)) return null
  if (!ANSWERS.test(code)) return 'nothing answers Escape or Back (use src/shared/hooks/useStudioDialog.js)'
  // A window that takes the button itself, or a pop-up menu, which Back finds
  // by the button that opened it.
  if (/\buseBackHandler\(/.test(code) || (/aria-haspopup="menu"/.test(code) && !/role="dialog"/.test(code))) return null
  return /aria-modal/.test(code) || /<ResponsiveModal\b/.test(code) ? null : 'no aria-modal="true", so Back does not see it'
}

// The rule itself.
assert.ok(overlayProblem('<div className="fixed inset-0" role="dialog" aria-modal="true" />'))
assert.ok(overlayProblem("useStudioDialog(ref); <div className='x' role=\"dialog\" />"))
assert.equal(overlayProblem('useStudioDialog(ref); <div role="dialog" aria-modal="true" />'), null)
assert.equal(overlayProblem('<div className="card" />'), null)

let windows = 0
const problems = []
for (const feature of FEATURES) {
  const dir = join(ROOT, 'src/features', feature)
  for (const entry of readdirSync(dir, { recursive: true })) {
    if (!/\.jsx$/.test(entry) || /\.spec\.jsx$/.test(entry)) continue
    const file = join(dir, entry)
    const source = readFileSync(file, 'utf8')
    if (OVERLAY.test(withoutComments(source))) windows += 1
    const problem = overlayProblem(source)
    if (problem) problems.push(`${relative(ROOT, file)}: ${problem}`)
  }
}
assert.ok(windows > 25, `only ${windows} windows found: the pattern no longer matches the code`)
assert.deepEqual(problems, [])
console.log(`overlay-back: ${windows} windows answer the phone's Back button`)
