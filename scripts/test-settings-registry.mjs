/**
 * Unit tests for the Platform Control Center registry + pure logic
 * (src/features/adminSettings/lib/settingsRegistry.js + settingsCore.js).
 *
 * Plain-node assertion script — run with `node scripts/test-settings-registry.mjs`
 * or `npm run test:settings-registry`. Throws on the first failed assertion.
 */
import { readFileSync } from 'node:fs'
import { SETTINGS_CATEGORIES, SETTINGS_GROUPS } from '../src/features/adminSettings/lib/settingsRegistry.js'
import {
  allFields,
  buildDefaults,
  buildSavePatch,
  deriveInsights,
  diffKeys,
  exportConfig,
  filterCategories,
  getPath,
  normalizeSettings,
  setPath,
  resetValues,
  validateImport,
} from '../src/features/adminSettings/lib/settingsCore.js'

let passed = 0
function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
  passed += 1
}

const FIELD_TYPES = new Set(['text', 'email', 'url', 'number', 'textarea', 'toggle', 'select', 'segmented'])

// ── registry integrity ─────────────────────────────────────────────────

{
  const groupIds = new Set(SETTINGS_GROUPS.map((g) => g.id))
  assert(groupIds.size === SETTINGS_GROUPS.length, 'group ids are unique')

  const catIds = new Set()
  for (const cat of SETTINGS_CATEGORIES) {
    assert(!catIds.has(cat.id), `category id "${cat.id}" is unique`)
    catIds.add(cat.id)
    assert(groupIds.has(cat.group), `category "${cat.id}" references a known group`)
    assert(typeof cat.label === 'string' && cat.label, `category "${cat.id}" has a label`)
    assert(typeof cat.icon === 'string' && cat.icon, `category "${cat.id}" has an icon name`)
    assert(Array.isArray(cat.sections), `category "${cat.id}" has sections array`)
    assert(Array.isArray(cat.links), `category "${cat.id}" has links array`)
    for (const link of cat.links) {
      assert(link.to?.startsWith('/admin'), `link "${link.label}" in "${cat.id}" points into /admin`)
    }
  }

  const keys = new Set()
  for (const field of allFields()) {
    assert(!keys.has(field.key), `field key "${field.key}" is unique`)
    keys.add(field.key)
    assert(FIELD_TYPES.has(field.type), `field "${field.key}" has a valid type (${field.type})`)
    assert(field.default !== undefined, `field "${field.key}" declares a default`)
    if (field.type === 'toggle') assert(typeof field.default === 'boolean', `toggle "${field.key}" default is boolean`)
    if (field.type === 'number') assert(typeof field.default === 'number', `number "${field.key}" default is a number`)
    if (field.type === 'select' || field.type === 'segmented') {
      assert(Array.isArray(field.options) && field.options.length >= 1, `"${field.key}" has options`)
      const values = field.options.map((o) => (typeof o === 'string' ? o : o.value))
      assert(values.includes(field.default), `"${field.key}" default is one of its options`)
    }
  }

  // Every field is read by something, or it is a switch that does nothing. A new
  // field needs its reader named here; the reader must really use it.
  const engine = 'src/engines/assessment-engine/flags.js'
  const READERS = {
    supportEmail: 'src/features/dashboardV2/pages/HelpSupportPage.jsx',
    maintenanceMode: 'src/features/platformNotices/components/MaintenanceBanner.jsx',
    maintenanceMessage: 'src/features/platformNotices/components/MaintenanceBanner.jsx',
    aiDailyBudgetUsd: 'src/features/adminSettings/lib/settingsCore.js',
    aiMonthlyBudgetUsd: 'src/features/adminSettings/lib/settingsCore.js',
    aiCostAlertsEnabled: 'src/features/adminSettings/lib/settingsCore.js',
    androidLatestBuild: 'src/features/platformNotices/components/AndroidUpdateBanner.jsx',
    androidMinBuild: 'src/features/platformNotices/components/AndroidUpdateBanner.jsx',
    androidApkUrl: 'src/features/platformNotices/components/AndroidUpdateBanner.jsx',
    androidUpdateMessage: 'src/features/platformNotices/components/AndroidUpdateBanner.jsx',
    'featureFlags.universalDrafts': 'src/hooks/draft/useStudioInputDraft.js',
    'featureFlags.booksForTeachers': 'src/features/teacherBooks/components/BooksShelf.jsx',
    'featureFlags.puffForTeachers': 'src/features/puffGuide/lib/usePuff.js',
    'featureFlags.puffAnswersForTeachers': 'src/features/puffGuide/lib/usePuff.js',
    'featureFlags.assessmentEngine.quiz': engine,
    'featureFlags.assessmentEngine.game': engine,
    'featureFlags.assessmentEngine.rolloutPercent': engine,
    'featureFlags.assessmentEngine.rolloutUids': engine,
  }
  for (const key of keys) {
    assert(READERS[key], `"${key}" has a reader named in this test: a switch nothing reads must not be shown`)
    const text = readFileSync(new URL(`../${READERS[key]}`, import.meta.url), 'utf8')
    assert(text.includes(key.split('.').at(-1)), `${READERS[key]} reads "${key}"`)
  }
  for (const key of Object.keys(READERS)) assert(keys.has(key), `"${key}" is still a setting`)
  assert(allFields().every((f) => !/nothing uses it|no longer used/i.test(f.help)), 'no field says it does nothing')
}

// ── path helpers ───────────────────────────────────────────────────────

{
  const obj = { a: { b: 1 }, top: 2 }
  assert(getPath(obj, 'a.b') === 1, 'getPath reads nested values')
  assert(getPath(obj, 'top') === 2, 'getPath reads flat values')
  assert(getPath(obj, 'a.missing.deep') === undefined, 'getPath tolerates missing branches')

  const next = setPath(obj, 'a.c', 3)
  assert(next.a.c === 3 && next.a.b === 1, 'setPath adds nested values without clobbering siblings')
  assert(obj.a.c === undefined, 'setPath is immutable')
  assert(setPath(obj, 'x', 9).x === 9, 'setPath sets flat values')
  assert(setPath({ f: 'notAnObject' }, 'f.g', 1).f.g === 1, 'setPath replaces non-object nodes')
}

// ── defaults + normalisation ───────────────────────────────────────────

{
  const defaults = buildDefaults()
  assert(defaults.supportEmail === 'support@zedexams.com', 'defaults carry supportEmail')
  assert(defaults.featureFlags.universalDrafts === true, 'defaults nest dotted keys')

  const stored = normalizeSettings({ supportEmail: 'help@example.com', registrationMode: 'closed' })
  assert(stored.supportEmail === 'help@example.com', 'stored values override defaults')
  assert(stored.registrationMode === undefined, 'a saved value for a removed setting is ignored')
}

// ── a save writes only what changed ────────────────────────────────────

{
  const base = normalizeSettings({ supportEmail: 'a@example.com', maintenanceMode: false, featureFlags: { universalDrafts: true } })
  assert(Object.keys(buildSavePatch(base, base)).length === 0, 'nothing changed writes nothing')
  const named = buildSavePatch(base, setPath(base, 'supportEmail', 'new@example.com'))
  assert(JSON.stringify(named) === JSON.stringify({ supportEmail: 'new@example.com' }), 'a changed email writes the email alone, not maintenance mode or the flags')
  const flag = buildSavePatch(base, setPath(base, 'featureFlags.universalDrafts', false))
  assert(JSON.stringify(flag) === JSON.stringify({ featureFlags: { universalDrafts: false } }), 'a changed flag writes that flag alone')
}

// ── diffing ────────────────────────────────────────────────────────────

{
  const base = buildDefaults()
  assert(diffKeys(base, base).length === 0, 'identical settings diff to nothing')
  const edited = setPath(setPath(base, 'supportEmail', 'new@example.com'), 'featureFlags.universalDrafts', false)
  const diff = diffKeys(base, edited)
  assert(diff.includes('supportEmail') && diff.includes('featureFlags.universalDrafts') && diff.length === 2, 'diffKeys finds exactly the changed keys')
  // number fields round-trip through string inputs
  assert(diffKeys(base, setPath(base, 'aiDailyBudgetUsd', '0')).length === 0, 'string/number equivalence does not count as a change')
}

// ── search ─────────────────────────────────────────────────────────────

{
  const everything = filterCategories('')
  assert(everything.length === SETTINGS_CATEGORIES.length, 'empty search returns every category')

  const maint = filterCategories('maintenance')
  assert(maint.some((e) => e.category.id === 'website'), 'searching "maintenance" surfaces the website category')
  const website = maint.find((e) => e.category.id === 'website')
  assert(website.sections.some((s) => s.fields.some((f) => f.key === 'maintenanceMode')), 'maintenanceMode field matches')

  const lenco = filterCategories('lenco')
  assert(lenco.some((e) => e.category.id === 'billing'), 'searching "lenco" surfaces billing via keywords')

  const none = filterCategories('zzz-no-such-setting')
  assert(none.length === 0, 'nonsense search matches nothing')
}

// ── import / export ────────────────────────────────────────────────────

{
  const form = setPath(buildDefaults(), 'supportEmail', 'out@example.com')
  const payload = exportConfig(form, { exportedAt: '2026-07-08T00:00:00Z', exportedBy: 'admin@zedexams.com' })
  assert(payload.kind === 'zedexams-platform-config', 'export is tagged')
  assert(payload.values.supportEmail === 'out@example.com', 'export carries values')
  assert(payload.values.featureFlags.universalDrafts === true, 'export nests dotted keys')

  const fresh = buildDefaults()
  const imported = validateImport(payload, fresh, { topAdmin: true })
  assert(imported.errors.length === 0, 'exported config re-imports cleanly')
  assert(imported.values.supportEmail === 'out@example.com', 'import applies values')
  assert(imported.applied.includes('supportEmail'), 'import reports applied keys')

  const bad = validateImport({ values: { maintenanceMode: 'yes', unknownKey: 1 } , kind: 'zedexams-platform-config' }, fresh)
  assert(bad.errors.some((e) => e.includes('maintenanceMode')), 'wrong types are rejected per-field')
  assert(!bad.applied.includes('unknownKey'), 'unknown keys are ignored')

  const notConfig = validateImport('a string', fresh)
  assert(notConfig.errors.length > 0 && notConfig.values === fresh, 'non-object import is rejected without touching the form')

  const empty = validateImport({}, fresh)
  assert(empty.errors.length > 0, 'an object with no recognised settings reports an error')

  // The Developer switches are a super admin's (firestore.rules refuses the
  // write), so an ordinary admin's import and Reset leave them as they are.
  const developer = allFields().filter((f) => f.key.startsWith('featureFlags.'))
  assert(developer.length === 8 && developer.every((f) => f.superAdminOnly), 'every featureFlags field is super admin only')
  assert(allFields().every((f) => f.superAdminOnly === f.key.startsWith('featureFlags.')), 'and nothing else is')
  const file = { supportEmail: 'in@example.com', featureFlags: { universalDrafts: false } }
  const byAdmin = validateImport(file, fresh)
  assert(byAdmin.values.supportEmail === 'in@example.com', 'the rest of the file is still read')
  assert(byAdmin.values.featureFlags.universalDrafts === true && !byAdmin.applied.includes('featureFlags.universalDrafts'), 'an ordinary admin cannot import a Developer switch')
  assert(byAdmin.locked.join() === 'featureFlags.universalDrafts' && byAdmin.errors.length === 0, 'what was left out is reported')
  const bySuper = validateImport(file, fresh, { topAdmin: true })
  assert(bySuper.values.featureFlags.universalDrafts === false && bySuper.locked.length === 0, 'a super admin can')
  const onlyLocked = validateImport({ featureFlags: { universalDrafts: false } }, fresh)
  assert(onlyLocked.applied.length === 0 && onlyLocked.errors.length === 0 && onlyLocked.locked.length === 1, 'a file of Developer switches alone reads nothing')
  const live = setPath(setPath(fresh, 'featureFlags.universalDrafts', false), 'supportEmail', 'x@example.com')
  const reset = resetValues(live)
  assert(reset.supportEmail === fresh.supportEmail && reset.featureFlags.universalDrafts === false, 'Reset by an ordinary admin keeps the Developer switches')
  assert(resetValues(live, { topAdmin: true }).featureFlags.universalDrafts === true, 'Reset by a super admin puts them back too')
}

// ── insights ───────────────────────────────────────────────────────────

{
  const quiet = deriveInsights(buildDefaults(), {})
  assert(quiet.length === 1 && quiet[0].tone === 'good', 'no signals → single all-clear insight')

  const maint = deriveInsights({ ...buildDefaults(), maintenanceMode: true }, {})
  assert(maint.some((i) => i.id === 'maintenance' && i.tone === 'alert'), 'maintenance mode raises an alert')

  const budget = deriveInsights(
    { ...buildDefaults(), aiDailyBudgetUsd: 10, aiCostAlertsEnabled: true },
    { aiTodayUsd: 9 },
  )
  assert(budget.some((i) => i.id === 'ai-daily' && i.tone === 'warn'), '90% of daily budget warns')
  const over = deriveInsights(
    { ...buildDefaults(), aiDailyBudgetUsd: 10 },
    { aiTodayUsd: 12 },
  )
  assert(over.some((i) => i.id === 'ai-daily' && i.tone === 'alert'), 'blown daily budget alerts')
  const muted = deriveInsights(
    { ...buildDefaults(), aiDailyBudgetUsd: 10, aiCostAlertsEnabled: false },
    { aiTodayUsd: 12, aiAnomalous: true },
  )
  assert(!muted.some((i) => i.id.startsWith('ai-')), 'cost alerts toggle silences AI insights')

  const busy = deriveInsights(buildDefaults(), { pendingPayments: 2, pendingContent: 3, health: { healthy: false, summary: '1 agent late' } })
  assert(busy.some((i) => i.id === 'payments'), 'pending payments surface')
  assert(busy.some((i) => i.id === 'content'), 'content queue surfaces')
  assert(busy.some((i) => i.id === 'fleet' && i.tone === 'alert'), 'unhealthy Marshal verdict alerts')
  assert(!busy.some((i) => i.id === 'all-clear'), 'all-clear only shows when nothing else does')
}

console.log(`test-settings-registry: ${passed} assertions passed`)
