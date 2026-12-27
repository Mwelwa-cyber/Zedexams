/* Plain-node tests for planLocks. The rule belongs to StudioGate and the
   route table; both are read here as text so this copy cannot drift. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GATED_ROUTES, isRouteLocked, isStudioLocked, withoutLocked } from './planLocks.js'
import { ALWAYS_OPEN_STUDIOS, STARTER_KIND } from '../../../engines/payment-engine/teacherPlans.js'

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
const routes = read('app/routes/teacherRoutes.jsx')
const gate = read('app/guards/StudioGate.jsx')

// ── the table is the route table's ───────────────────────────────────
for (const [route, tool] of Object.entries(GATED_ROUTES)) {
  const viaStudio = routes.includes(`studio('${route}', '${tool}'`)
  const viaPage = routes.includes(`page('${route}', <StudioGate tool="${tool}">`)
  assert.ok(viaStudio || viaPage, `${route} is not gated on ${tool} in teacherRoutes.jsx`)
}
// and every studio(...) route is in it.
for (const [, route] of routes.matchAll(/^\s*studio\('([^':]+)', '[^']+'/gm)) {
  assert.ok(GATED_ROUTES[route], `${route} is gated in teacherRoutes.jsx but missing from planLocks`)
}

// ── so is the rule ───────────────────────────────────────────────────
assert.match(gate, /if \(!opensStudio\(tool, userProfile\)\)/)

const free = { role: 'teacher' }
const starter = { role: 'teacher', teacherPlan: 'trial', teacherTrialKind: STARTER_KIND }
const later = '2999-01-01T00:00:00Z'

// ── Free teachers ────────────────────────────────────────────────────
assert.ok(ALWAYS_OPEN_STUDIOS.includes('lesson_plan'), 'saved lesson plans stay open')
assert.equal(isRouteLocked('/teacher/lesson-plans/new', free), false)
assert.equal(isRouteLocked('/teacher/generate/scheme-of-work?grade=G4', free), false)
assert.equal(isRouteLocked('/teacher/assessment-papers/new', free), false)
assert.equal(isRouteLocked('/teacher/generate/weekly-forecast', free), true)
assert.equal(isRouteLocked('/teacher/generate/record-of-work?id=1&week=2', free), true)
// Pages with no gate, saved documents included, are never locked.
assert.equal(isRouteLocked('/teacher/library/abc', free), false)
assert.equal(isRouteLocked('/papers', free), false)

// The Free starter opens the same studios; the rest need Pro.
for (const route of Object.keys(GATED_ROUTES)) {
  assert.equal(isRouteLocked(route, starter), isRouteLocked(route, free), route)
}
// Nobody signed in (the preview page): nothing is tagged.
assert.equal(isRouteLocked('/teacher/generate/weekly-forecast', null), false)

// ── everyone else ────────────────────────────────────────────────────
// An old 3-day trial still running keeps every studio until its date.
for (const profile of [
  { role: 'teacher', teacherPlan: 'trial', teacherTrialEndsAt: later },
  { role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: later },
  { role: 'teacher', teacherPlan: 'max', teacherPlanExpiresAt: later },
  { role: 'admin' },
]) {
  for (const route of Object.keys(GATED_ROUTES)) assert.equal(isRouteLocked(route, profile), false)
}

// ── tiles and checklist rows ─────────────────────────────────────────
const sba = { route: '/teacher/sba', routeAliases: ['/teacher/generate/sba', '/teacher/generate/sba-tracker'] }
assert.equal(isStudioLocked(sba, free), true)
assert.equal(isStudioLocked(sba, { role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: later }), false)
assert.equal(isStudioLocked({ route: '/teacher/syllabi' }, free), false)
assert.equal(isStudioLocked(null, free), false)
const rows = [{ id: 'a', to: '/teacher/lesson-plans/new' }, { id: 'b', to: '/teacher/generate/weekly-forecast' }, { id: 'c' }]
assert.deepEqual(withoutLocked(rows, free).map((r) => r.id), ['a', 'c'])
assert.deepEqual(withoutLocked(rows, { role: 'admin' }).map((r) => r.id), ['a', 'b', 'c'])
assert.deepEqual(withoutLocked(undefined, free), [])

console.log('planLocks: ok')
