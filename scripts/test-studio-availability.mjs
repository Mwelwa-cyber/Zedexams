/**
 * studioAvailability — the gate that decides whether a teacher studio is still
 * offered. Each status is asserted against every input that could wrongly
 * open it: the old Worksheet flag, a missing settings document, and (for the
 * admin-only studio) a viewer whose role is unknown.
 */
import assert from 'node:assert/strict'
import {
  UNAVAILABLE_STUDIOS,
  RETIRED_NOTICE_PARAM,
  filterAvailableEntries,
  gatedToolForRoute,
  isRouteAvailable,
  isToolAvailable,
  noticeForTool,
  redirectTargetForTool,
  retiredLabelForTool,
} from '../src/config/studioAvailability.js'

const ON = { worksheetStudioEnabled: true }
const OFF = { worksheetStudioEnabled: false }
const ADMIN = { isAdmin: true }
const TEACHER = { isAdmin: false }

// ── Rubric: retired, with no way back ───────────────────────────────────────
for (const flags of [undefined, {}, OFF, ON, { rubricStudioEnabled: true }]) {
  assert.equal(isToolAvailable('rubric', flags), false,
    'Rubric Studio is retired — no flag state may re-open it')
  assert.equal(isToolAvailable('rubric', flags, ADMIN), false, 'not for admins either')
}
assert.equal(isRouteAvailable('/teacher/generate/rubric', ON), false)
assert.equal(retiredLabelForTool('rubric', ON), 'Rubric (retired tool)')
assert.equal(noticeForTool('rubric'),
  'The rubric tool is no longer offered. Rubrics you already made are still in My Library.')

// ── Removed from the teacher tools (2026-12) ────────────────────────────────
// The old Worksheet switch is still ON in production settings, so the flag
// that used to restore Worksheet Studio must no longer reach it.
for (const tool of ['worksheet', 'notes', 'homework', 'flashcards']) {
  for (const flags of [undefined, {}, OFF, ON]) {
    assert.equal(isToolAvailable(tool, flags), false, `${tool} is removed`)
    assert.equal(isToolAvailable(tool, flags, ADMIN), false, `${tool} is removed for admins too`)
  }
  assert.equal(UNAVAILABLE_STUDIOS[tool].status, 'removed')
  assert.match(noticeForTool(tool), /still in My Library/, 'the notice says saved work is safe')
  assert.match(retiredLabelForTool(tool, ON), /\(tool removed\)$/)
}
assert.equal(isRouteAvailable('/teacher/generate/worksheet', ON), false)
assert.equal(isRouteAvailable('/teacher/generate/flashcards', undefined), false)

// ── Visual Studio: admins only ──────────────────────────────────────────────
assert.equal(isToolAvailable('visual-studio', undefined), false, 'no viewer → a teacher')
assert.equal(isToolAvailable('visual-studio', ON, TEACHER), false)
assert.equal(isToolAvailable('visual-studio', undefined, { isAdmin: 'true' }), false,
  'only an explicit true opens it')
assert.equal(isToolAvailable('visual-studio', undefined, ADMIN), true)
assert.equal(isRouteAvailable('/teacher/visual-studio', undefined, ADMIN), true)
assert.equal(isRouteAvailable('/teacher/visual-studio', undefined, TEACHER), false)
assert.equal(retiredLabelForTool('visual-studio', undefined, ADMIN), null,
  'an available tool labels its documents with nothing')

// ── Everything else is untouched ────────────────────────────────────────────
for (const tool of ['lesson_plan', 'assessment', 'scheme_of_work', 'mark_schedule']) {
  assert.equal(isToolAvailable(tool, undefined), true, `${tool} is not gated`)
}
assert.equal(isRouteAvailable('/teacher/lesson-plans/new', undefined), true)
assert.equal(isRouteAvailable(undefined, undefined), true, 'no destination → nothing to gate')

// ── Route matching survives the shapes the entry points actually store ──────
assert.equal(gatedToolForRoute('/teacher/generate/worksheet'), 'worksheet')
assert.equal(gatedToolForRoute('/teacher/generate/worksheet?grade=5&subject=maths'), 'worksheet')
assert.equal(gatedToolForRoute('/teacher/generate/worksheet/'), 'worksheet')
assert.equal(gatedToolForRoute('/teacher/generate/notes?lessonPlanId=abc'), 'notes')
assert.equal(gatedToolForRoute('/teacher/visual-studio'), 'visual-studio')
assert.equal(gatedToolForRoute('/teacher/lesson-plans/new'), null)
// Not a prefix match: a future /teacher/generate/worksheet-bank would be its
// own tool, and silently hiding it would be a bug nobody could see.
assert.equal(gatedToolForRoute('/teacher/generate/worksheet-bank'), null)

// ── Filtering a navigation list ─────────────────────────────────────────────
const TILES = [
  { id: 'lesson-plan', to: '/teacher/lesson-plans/new' },
  { id: 'worksheet', to: '/teacher/generate/worksheet' },
  { id: 'rubric', to: '/teacher/generate/rubric' },
  { id: 'homework', to: '/teacher/generate/homework' },
  { id: 'visual', to: '/teacher/visual-studio' },
  { id: 'assessment', to: '/teacher/assessment-papers/new' },
]
assert.deepEqual(filterAvailableEntries(TILES, ON).map((t) => t.id), ['lesson-plan', 'assessment'])
assert.deepEqual(filterAvailableEntries(TILES, ON, 'to', ADMIN).map((t) => t.id),
  ['lesson-plan', 'visual', 'assessment'], 'an admin keeps Visual Studio and nothing else')

const REGISTRY = [
  { id: 'worksheets', route: '/teacher/generate/worksheet' },
  { id: 'notes', route: '/teacher/generate/notes' },
  { id: 'sba', route: '/teacher/sba' },
]
assert.deepEqual(filterAvailableEntries(REGISTRY, ON, 'route').map((s) => s.id), ['sba'])
assert.equal(filterAvailableEntries(null, OFF), null, 'a non-list passes through untouched')

// ── The redirect target carries the notice ──────────────────────────────────
assert.equal(redirectTargetForTool('rubric'), `/teacher?${RETIRED_NOTICE_PARAM}=rubric`)
assert.equal(redirectTargetForTool('visual-studio'), `/teacher?${RETIRED_NOTICE_PARAM}=visual-studio`)

// ── Every declared studio is internally consistent ──────────────────────────
for (const [tool, def] of Object.entries(UNAVAILABLE_STUDIOS)) {
  assert.equal(def.tool, tool, 'keyed by its own tool id')
  assert.ok(def.route.startsWith('/teacher/'), 'gated routes are teacher routes')
  assert.ok(def.notice && def.libraryLabel, 'a hidden tool must explain itself')
  assert.ok(['retired', 'withdrawn', 'removed', 'adminOnly'].includes(def.status))
  assert.equal(def.status === 'withdrawn', def.flag !== null,
    'only a withdrawn studio has a flag that can restore it')
}

console.log('✓ studio availability')
