/* Plain-node tests for planLocks. The rule belongs to StudioGate and the
   route table; both are read here as text so this copy cannot drift. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GATED_ROUTES, OPEN_WITHOUT_AI, isRouteLocked, isStudioLocked, withoutLocked } from './planLocks.js'
import { PLAN_LIMITS } from '../../../engines/payment-engine/teacherPlans.js'

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
const routes = read('app/routes/teacherRoutes.jsx')
const gate = read('app/guards/StudioGate.jsx')

// ── the table is the route table's ───────────────────────────────────
for (const [route, tool] of Object.entries(GATED_ROUTES)) {
  const esc = route.replace(/[-/]/g, '\\$&')
  const viaStudio = new RegExp(`studio\\('${esc}', '${tool}'`)
  const viaPage = new RegExp(`page\\('${esc}', <StudioGate tool="${tool}">`)
  assert.ok(viaStudio.test(routes) || viaPage.test(routes), `${route} is not gated on ${tool} in teacherRoutes.jsx`)
}
// and every studio(...) route is in it.
for (const [, route] of routes.matchAll(/^\s*studio\('([^':]+)', '[^']+'/gm)) {
  assert.ok(GATED_ROUTES[route], `${route} is gated in teacherRoutes.jsx but missing from planLocks`)
}

// ── so is the rule ───────────────────────────────────────────────────
const open = gate.match(/OPEN_WITHOUT_AI = new Set\(\[([^\]]*)\]\)/)
assert.ok(open, 'StudioGate no longer declares OPEN_WITHOUT_AI')
assert.deepEqual([...open[1].matchAll(/'([^']+)'/g)].map((m) => m[1]), [...OPEN_WITHOUT_AI])
assert.match(gate, /resolveTeacherPlan\(userProfile\) === 'free' && !isOpenOnFree\(tool\)/)
assert.match(gate, /freeAllowanceFor\(tool\) > 0/)

// ── Free teachers ────────────────────────────────────────────────────
assert.ok(PLAN_LIMITS.free.lesson_plan > 0)
assert.equal(isRouteLocked('/teacher/lesson-plans/new', 'free'), false)
assert.equal(isRouteLocked('/teacher/generate/scheme-of-work?grade=G4', 'free'), false)
assert.equal(isRouteLocked('/teacher/assessment-papers/new', 'free'), false)
assert.equal(isRouteLocked('/teacher/generate/weekly-forecast', 'free'), true)
assert.equal(isRouteLocked('/teacher/generate/record-of-work?id=1&week=2', 'free'), true)
// Pages with no gate, saved documents included, are never locked.
assert.equal(isRouteLocked('/teacher/library/abc', 'free'), false)
assert.equal(isRouteLocked('/papers', 'free'), false)

// ── everyone else ────────────────────────────────────────────────────
for (const plan of ['trial', 'pro', 'max']) {
  for (const route of Object.keys(GATED_ROUTES)) assert.equal(isRouteLocked(route, plan), false)
}

// ── tiles and checklist rows ─────────────────────────────────────────
const sba = { route: '/teacher/sba', routeAliases: ['/teacher/generate/sba', '/teacher/generate/sba-tracker'] }
assert.equal(isStudioLocked(sba, 'free'), true)
assert.equal(isStudioLocked(sba, 'pro'), false)
assert.equal(isStudioLocked({ route: '/teacher/syllabi' }, 'free'), false)
assert.equal(isStudioLocked(null, 'free'), false)
const rows = [{ id: 'a', to: '/teacher/lesson-plans/new' }, { id: 'b', to: '/teacher/generate/weekly-forecast' }, { id: 'c' }]
assert.deepEqual(withoutLocked(rows, 'free').map((r) => r.id), ['a', 'c'])
assert.deepEqual(withoutLocked(rows, 'max').map((r) => r.id), ['a', 'b', 'c'])
assert.deepEqual(withoutLocked(undefined, 'free'), [])

console.log('planLocks: ok')
