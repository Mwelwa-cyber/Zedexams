/**
 * Guards isImmersiveStudioPath — the predicate TeacherLayout uses to suppress
 * the global dashboard dock on a full-screen studio route that renders its own
 * fixed bottom bar, where two stacked bottom bars would otherwise collide.
 *
 * No studio does that any more. The assessment studio switches views from a
 * tab row pinned at the TOP and the lesson-plan wizard's buttons sit in the
 * page, so the dock stays on both. These assertions hold that: a studio route
 * creeping back into the pattern would hide the teacher's main navigation.
 *
 * Run: node scripts/test-immersive-studio-routes.mjs   (npm run test:immersive-routes)
 */
import assert from 'node:assert/strict'
import { isImmersiveStudioPath } from '../src/features/teacherShell/lib/immersiveStudioRoutes.js'

let passed = 0
function check(pathname, expected) {
  assert.equal(
    isImmersiveStudioPath(pathname),
    expected,
    `isImmersiveStudioPath(${JSON.stringify(pathname)}) should be ${expected}`,
  )
  passed++
}

// The assessment studio's routes keep the global nav: its tabs are pinned at
// the top, so there is no second bottom bar to collide with.
check('/teacher/assessment-papers/new', false)
check('/teacher/assessment-papers/abc123/edit', false)
check('/teacher/test-papers/new', false)
check('/teacher/test-papers/abc123/edit', false)
check('/teacher/assessments/new', false)
check('/teacher/assessments/paper-42/edit', false)
check('/teacher/exam-papers/new', false)
check('/teacher/exam-papers/xY9/edit', false)
check('/teacher/test-papers/new/', false) // trailing slash changes nothing

// Every other teacher route keeps it too.
check('/teacher/test-papers', false) // the list route (AssessmentList)
check('/teacher/assessments', false)
check('/teacher/exam-papers', false)
check('/teacher/lesson-plans', false) // redirects to the library, keeps the dock
check('/teacher/lesson-plans/new', false) // the wizard's buttons are in the page; the dock stays
check('/teacher/lesson-plans/lp-77/edit', false)
check('/teacher', false)
check('/teacher/library', false)
check('/teacher/register', false)
check('/teacher/test-papers/abc123', false) // detail without /edit
check('/teacher/test-papers/abc/edit/extra', false) // deeper path
check('/settings', false)
check('', false)

console.log(`✓ immersive-studio-routes: ${passed} assertions passed`)
