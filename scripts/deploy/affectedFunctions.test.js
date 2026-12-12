/* global console, process */
/**
 * Tests for affectedFunctions.js — the module that decides which Cloud
 * Functions a push deploys.
 *
 * The dangerous direction is a function NOT deployed when its code changed, so
 * most cases here are "this change must select that function" or "this change
 * must fall back to a full deploy". The last block runs against the real
 * functions/ tree and pins the payment functions to their own source files.
 *
 *   node scripts/deploy/affectedFunctions.test.js
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_NAMED_FUNCTIONS,
  TEST_ONLY_DIRECTORIES,
  TEST_ONLY_FILES,
  decideFunctionsTarget,
  fingerprintFunctions,
  onlyFragment,
  resolveFunctionsTarget,
} from './affectedFunctions.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

let passed = 0
const scratchDirs = []
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ✓ ${name}`)
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`)
    process.exitCode = 1
  }
}

/** Write a fake functions/ tree and return its path. */
function tree(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'affected-functions-'))
  scratchDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  }
  return dir
}

const BASE = {
  'index.js': `
    const {setGlobalOptions} = require("firebase-functions/v2");
    const {onCall} = require("firebase-functions/v2/https");
    const {pay} = require("./payments");
    const SHARED_OPTS = {region: "us-central1"};
    setGlobalOptions({maxInstances: 10});
    function helper() { return require("./lazy"); }
    exports.payNow = onCall(SHARED_OPTS, (req) => pay(req));
    exports.other = onCall(SHARED_OPTS, () => helper());
    exports.plain = onCall(() => "ok");
    exports.delegated = require("./delegated").handler;
  `,
  'payments.js': `const {round} = require("./lib/money"); exports.pay = (r) => round(r);`,
  'lib/money.js': `exports.round = (n) => Math.round(n);`,
  'lazy.js': `module.exports = async () => { const m = await import("./shared/rules.mjs"); return m; };`,
  'shared/rules.mjs': `import data from "./data.json" with {type: "json"};\nexport const rules = data;`,
  'shared/data.json': `{"a": 1}`,
  'delegated.js': `exports.handler = () => 1;`,
  'unused.js': `exports.nothing = 1;`,
  'payments.test.js': `require("./payments");`,
}

/** Decide between BASE and BASE with `changes` applied (null deletes a file). */
function decide(changes) {
  const headFiles = { ...BASE }
  for (const [rel, content] of Object.entries(changes)) {
    if (content === null) delete headFiles[rel]
    else headFiles[rel] = content
  }
  return resolveFunctionsTarget({
    baseFunctionsDir: tree(BASE),
    headFunctionsDir: tree(headFiles),
    changedFiles: Object.keys(changes).map((rel) => `functions/${rel}`),
  })
}

console.log('affectedFunctions')

test('an identical tree deploys no function', () => {
  const decision = decide({})
  assert.equal(decision.mode, 'none')
  assert.equal(onlyFragment(decision), '')
})

test('a file change selects exactly the functions that import it', () => {
  const decision = decide({ 'payments.js': BASE['payments.js'] + '// changed' })
  assert.deepEqual(decision.functions, ['payNow'])
  assert.equal(onlyFragment(decision), 'functions:payNow')
})

test('a transitive dependency change selects the function', () => {
  assert.deepEqual(decide({ 'lib/money.js': 'exports.round = (n) => n;' }).functions, ['payNow'])
})

test('a lazy require inside a helper, then a dynamic import() into ESM and JSON, is followed', () => {
  assert.deepEqual(decide({ 'shared/data.json': '{"a": 2}' }).functions, ['other'])
  assert.deepEqual(decide({ 'shared/rules.mjs': 'export const rules = 2;' }).functions, ['other'])
})

test('an `exports.x = require(...).y` delegation is followed', () => {
  assert.deepEqual(decide({ 'delegated.js': 'exports.handler = () => 2;' }).functions, ['delegated'])
})

test('editing one export in index.js selects only that export', () => {
  const index = BASE['index.js'].replace('() => "ok"', '() => "changed"')
  assert.deepEqual(decide({ 'index.js': index }).functions, ['plain'])
})

test('editing a shared declaration in index.js selects every export that names it', () => {
  const index = BASE['index.js'].replace('region: "us-central1"', 'region: "africa-south1"')
  assert.deepEqual(decide({ 'index.js': index }).functions, ['other', 'payNow'])
})

test('editing an ambient statement (setGlobalOptions) selects every export', () => {
  const index = BASE['index.js'].replace('maxInstances: 10', 'maxInstances: 20')
  assert.deepEqual(decide({ 'index.js': index }).functions, ['delegated', 'other', 'payNow', 'plain'])
})

test('a comment between statements in index.js deploys nothing', () => {
  const index = BASE['index.js'].replace('exports.plain', '// a note\n    exports.plain')
  assert.equal(decide({ 'index.js': index }).mode, 'none')
})

test('a new export is deployed by name', () => {
  const index = BASE['index.js'] + '\nexports.added = onCall(() => 1);'
  assert.deepEqual(decide({ 'index.js': index }).functions, ['added'])
})

test('a removed export forces a full deploy (only that deletes a function)', () => {
  const index = BASE['index.js'].replace(/exports\.plain[^\n]*\n/, '')
  const decision = decide({ 'index.js': index })
  assert.equal(decision.mode, 'full')
  assert.match(decision.reason, /plain/)
  assert.equal(onlyFragment(decision), 'functions')
})

test('test files and docs deploy nothing', () => {
  assert.equal(decide({ 'payments.test.js': '// changed', 'README.md': 'hi' }).mode, 'none')
})

test('a changed runtime file that no function imports forces a full deploy', () => {
  const decision = decide({ 'unused.js': 'exports.nothing = 2;' })
  assert.equal(decision.mode, 'full')
  assert.match(decision.reason, /unused\.js/)
})

test('a deleted file that a function used to import selects that function', () => {
  const index = BASE['index.js'].replace('exports.delegated = require("./delegated").handler;', 'exports.delegated = onCall(() => 1);')
  assert.deepEqual(decide({ 'index.js': index, 'delegated.js': null }).functions, ['delegated'])
})

for (const file of [
  'functions/package.json',
  'functions/package-lock.json',
  'functions/.env.examsprepzambia',
  'firebase.json',
  '.firebaserc',
  '.github/workflows/deploy-firebase.yml',
  'scripts/deploy/affectedFunctions.js',
]) {
  test(`${file} changing forces a full deploy`, () => {
    const fingerprints = fingerprintFunctions(tree(BASE))
    const decision = decideFunctionsTarget({ base: fingerprints, head: fingerprints, changedFiles: [file] })
    assert.equal(decision.mode, 'full')
  })
}

test('what cannot be analysed is a full deploy, never a narrowed one', () => {
  const cases = {
    'a non-literal require': BASE['index.js'] + '\nconst dyn = require(process.env.X);',
    'an unrecognised export shape': BASE['index.js'] + '\nObject.assign(exports, require("./delegated"));',
    'a computed export': BASE['index.js'] + '\nexports["computed"] = 1;',
    'module.exports reassigned': BASE['index.js'] + '\nmodule.exports = {};',
    'an unresolvable import': BASE['index.js'] + '\nconst gone = require("./does-not-exist");',
    'a syntax error': BASE['index.js'] + '\nconst = ;',
  }
  for (const [label, index] of Object.entries(cases)) {
    assert.equal(decide({ 'index.js': index }).mode, 'full', label)
  }
})

test('more affected functions than the limit is a full deploy', () => {
  const names = Array.from({ length: MAX_NAMED_FUNCTIONS + 1 }, (_, i) => `fn${i}`)
  const at = (hash) => new Map(names.map((name) => [name, { hash, files: new Set() }]))
  const decision = decideFunctionsTarget({ base: at('a'), head: at('b'), changedFiles: ['functions/index.js'] })
  assert.equal(decision.mode, 'full')
})

// ---------------------------------------------------------------------------
// The real tree.
const functionsDir = path.join(ROOT, 'functions')
const real = fingerprintFunctions(functionsDir)

test('the real functions/index.js is analysable, export for export', () => {
  assert.ok(real.size > 150, `only ${real.size} exports found`)
})

const reachableFromAFunction = new Set()
for (const { files } of real.values()) for (const file of files) reachableFromAFunction.add(file)

test('every test-only file exists and is imported by no function', () => {
  for (const file of TEST_ONLY_FILES) {
    assert.ok(existsSync(path.join(functionsDir, file)), `functions/${file} is listed as test-only but does not exist`)
    assert.ok(
      !reachableFromAFunction.has(file),
      `functions/${file} is listed as test-only but a function imports it — remove it from TEST_ONLY_FILES`,
    )
  }
})

test('no function imports anything from a test-only directory', () => {
  for (const file of reachableFromAFunction) {
    for (const dir of TEST_ONLY_DIRECTORIES) {
      assert.ok(!file.startsWith(dir), `a function imports functions/${file}, inside test-only ${dir}`)
    }
  }
})

test('a change to a test-only file deploys no function', () => {
  const changedFiles = [
    ...TEST_ONLY_FILES.map((file) => `functions/${file}`),
    'functions/testFixtures/modularAdminStub.js',
    'functions/scripts/validate-cbc-kb.mjs',
  ]
  assert.equal(decideFunctionsTarget({ base: real, head: real, changedFiles }).mode, 'none')
})

test('a data file no import reaches still forces a full deploy', () => {
  const changedFiles = ['functions/data/curriculum-data.json']
  assert.equal(decideFunctionsTarget({ base: real, head: real, changedFiles }).mode, 'full')
})

test('a listed file that a function DOES import still deploys that function', () => {
  const head = new Map(real)
  const victim = real.keys().next().value
  const files = new Set([...real.get(victim).files, TEST_ONLY_FILES[0]])
  head.set(victim, { hash: 'changed', files })
  const decision = decideFunctionsTarget({ base: real, head, changedFiles: [`functions/${TEST_ONLY_FILES[0]}`] })
  assert.deepEqual(decision.functions, [victim])
})

/**
 * Payment functions and the source each MUST redeploy for. If one of these
 * files stops being in the function's graph, a change to it would no longer
 * ship that function — find out here, not in production.
 */
const PAYMENT_FUNCTIONS = {
  lencoWebhook: ['lencoService.js', 'lencoWebhookProcessor.js', 'subscriptionActivation.js'],
  getLencoPaymentStatus: ['lencoService.js', 'subscriptionActivation.js'],
  adminConfirmPayment: ['adminPayments.js', 'adminPaymentsCore.js'],
  verifyGooglePlayPurchase: ['googlePlayBilling.js', 'googlePlayBillingCore.js', 'subscriptionActivation.js'],
}

for (const [name, files] of Object.entries(PAYMENT_FUNCTIONS)) {
  test(`${name} redeploys when its own code changes`, () => {
    const fingerprint = real.get(name)
    assert.ok(fingerprint, `exports.${name} not found in functions/index.js`)
    for (const file of files) {
      assert.ok(fingerprint.files.has(file), `${name} no longer depends on functions/${file}`)
      // Simulate that file changing: same tree, a different content hash.
      const head = new Map(real)
      for (const [other, value] of real) {
        if (value.files.has(file)) head.set(other, { ...value, hash: `${value.hash}-changed` })
      }
      const decision = decideFunctionsTarget({ base: real, head, changedFiles: [`functions/${file}`] })
      assert.ok(
        decision.mode === 'full' || decision.functions.includes(name),
        `a change to functions/${file} would not deploy ${name}`,
      )
    }
  })
}

test('every verifyGooglePlay* export depends on the Play billing module', () => {
  const names = [...real.keys()].filter((name) => name.startsWith('verifyGooglePlay'))
  assert.ok(names.length > 0)
  for (const name of names) assert.ok(real.get(name).files.has('googlePlayBilling.js'), name)
})

for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true })
console.log(`\n${passed} passed${process.exitCode ? ' — WITH FAILURES' : ''}`)
