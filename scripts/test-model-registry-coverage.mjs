#!/usr/bin/env node
/**
 * The model registry may not drift from the code.
 *
 * `functions/monitoring/modelRegistry.js` is the list the daily model-existence
 * check looks up. A list a person maintains by hand goes stale in exactly two
 * ways, and both are silent:
 *
 *   - the code starts using a model nobody registered → the check never asks
 *     about it, and it can be retired without a word (the failure the check was
 *     built to end);
 *   - the registry keeps a model the code stopped using → the check pages about
 *     a model nothing calls, and trains the reader to ignore it.
 *
 * So this scans the source for model IDs in DECLARATION position and fails in
 * both directions. It is not a regex over every quoted string, on purpose — the
 * tree is full of strings that look like model IDs and are not:
 *
 *   - price-table keys   `"claude-haiku": {`, `"gpt-4o": {`   (key position)
 *   - display labels     `usedModel || "gpt-image-1"`           (no `model =` / `model:`
 *                         directly in front of the literal, and the fallback is a
 *                         variable, not an environment variable)
 *   - descriptive data   functions/aiValidation/operationRegistry.js, which says
 *                         of itself "descriptive, not executive" and still lists
 *                         `gemini-2.0-flash` for an importer that calls 2.5
 *
 * A declaration is `<name containing "model"> (:|=) [ENV ||]* "<id>"`, where ENV
 * is `process.env.X` or `import.meta.env.X` — which is how every default here is
 * written (`const X_MODEL = process.env.Y || "id"`, `model: "id"`).
 *
 * Plain node, no dependencies, deterministic: it reads files, nothing else.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import assert from 'node:assert'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const { MODEL_REGISTRY } = require(join(ROOT, 'functions/monitoring/modelRegistry.js'))
const { PROVIDERS, MODEL_ID_BODY, providerForModelId } = require(join(ROOT, 'functions/monitoring/modelExistenceCore.js'))

/**
 * Where model defaults live. Only the server is scanned: the daily check runs
 * with the server's keys and can only look up models those keys reach. The
 * browser's Firebase AI Logic default (src/firebase/ai.js) is a Gemini model
 * reached through Firebase, not through a key this check holds, so since the
 * server GEMINI_API_KEY was removed (2026-12) it is not watched here.
 */
const SCAN_ROOTS = ['functions']

/**
 * Files that name models without calling them. Each needs a reason, and the test
 * below fails if one stops existing, so a rename cannot quietly widen the scan.
 */
const DESCRIPTIVE = new Map([
  ['functions/aiValidation/operationRegistry.js',
    'documents AI operations ("descriptive, not executive"); its defaultModel values drift from the call sites'],
  // The registry is the CLAIM this guard checks, so it cannot also be the evidence. Scanned, its own
  // `model: "..."` rows count as declarations, every registered model is "declared" by its own row,
  // and the stale direction — a row nothing calls any more — can never fire.
  ['functions/monitoring/modelRegistry.js',
    'it is the claim being checked: counting its own rows as evidence makes a stale row impossible to find'],
])

const SKIP_DIR = /(^|\/)(node_modules|coverage|testFixtures|\.firebase)(\/|$)/
const SKIP_FILE = /\.(test|spec)\.[cm]?jsx?$/
const SOURCE_FILE = /\.(?:[cm]?js|jsx)$/

// The SAME shapes the check routes by (modelExistenceCore.MODEL_ID_BODY), not a list of this file's own.
// It had its own once, and it left out `omni-`: the moderation model that screens a learner's short answer
// was declared in code, absent from the registry, and invisible to the guard built to notice.
const ID = `(?:${PROVIDERS.map((provider) => MODEL_ID_BODY[provider]).join('|')})`
const DECLARATION = new RegExp(
  String.raw`\b\w*model\w*\s*[:=]\s*(?:(?:process\.env|import\.meta\.env)\.\w+\s*\|\|\s*)*["'\`](${ID})["'\`]`,
  'gi',
)

/** Every model ID declared in `text`, with its line. Pure. */
export function declaredModels(text, file = '(source)') {
  const found = []
  const pattern = new RegExp(DECLARATION.source, DECLARATION.flags)
  let m
  while ((m = pattern.exec(text))) {
    found.push({ id: m[1].toLowerCase(), file, line: text.slice(0, m.index).split('\n').length })
  }
  return found
}

/** Should this path be scanned? `rel` is repo-relative, forward slashes. Pure. */
export function isScannable(rel) {
  return SOURCE_FILE.test(rel) && !SKIP_FILE.test(rel) && !SKIP_DIR.test(rel) && !DESCRIPTIVE.has(rel)
}

/** Both directions of drift between what the code declares and what is registered. Pure. */
export function coverageGaps({ declared, registryIds }) {
  const declaredIds = new Set(declared.map((d) => d.id))
  const registered = new Set(registryIds)
  return {
    unregistered: [...declaredIds].filter((id) => !registered.has(id)).sort(),
    stale: [...registered].filter((id) => !declaredIds.has(id)).sort(),
  }
}

function walk(dir, out = []) {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      if (!SKIP_DIR.test(`${rel}/`)) walk(rel, out)
    } else if (isScannable(rel)) {
      out.push(rel)
    }
  }
  return out
}

function scanTree() {
  const declared = []
  for (const root of SCAN_ROOTS) {
    for (const rel of walk(root)) {
      declared.push(...declaredModels(readFileSync(join(ROOT, rel), 'utf8'), rel))
    }
  }
  return declared
}

const tests = []
const test = (name, fn) => tests.push([name, fn])

const where = (declared, id) => declared.filter((d) => d.id === id).map((d) => `${d.file}:${d.line}`).join(', ')

// ── the real tree ─────────────────────────────────────────────────────────

test('the registry is well formed', () => {
  assert.ok(Array.isArray(MODEL_REGISTRY) && MODEL_REGISTRY.length > 0, 'a registry with nothing in it checks nothing')
  assert.ok(Object.isFrozen(MODEL_REGISTRY), 'the registry is frozen')
  const seen = new Set()
  for (const e of MODEL_REGISTRY) {
    assert.ok(PROVIDERS.includes(e.provider), `${e.model}: unknown provider "${e.provider}"`)
    assert.strictEqual(providerForModelId(e.model), e.provider,
      `${e.model} is filed under ${e.provider}, but its ID belongs to ${providerForModelId(e.model)}`)
    assert.ok(typeof e.usedBy === 'string' && e.usedBy.trim().length >= 15,
      `${e.model}: usedBy must say what breaks if it goes`)
    const key = `${e.provider}:${e.model}`
    assert.ok(!seen.has(key), `${key} is registered twice`)
    seen.add(key)
  }
})

test('every model the code declares is registered — a new model is never silently unwatched', () => {
  const declared = scanTree()
  const { unregistered } = coverageGaps({ declared, registryIds: MODEL_REGISTRY.map((e) => e.model) })
  assert.deepStrictEqual(unregistered, [],
    `declared in code but missing from functions/monitoring/modelRegistry.js — add a row, with a usedBy ` +
    `that says what breaks if it goes:\n  ${unregistered.map((id) => `${id}   (${where(declared, id)})`).join('\n  ')}`)
})

test('every registry entry is still declared somewhere — the check never pages about a model nothing calls', () => {
  const declared = scanTree()
  const { stale } = coverageGaps({ declared, registryIds: MODEL_REGISTRY.map((e) => e.model) })
  assert.deepStrictEqual(stale, [],
    `registered but no longer declared in code — remove the row (or, if the declaration moved to a form ` +
    `this scan cannot see, teach the scan):\n  ${stale.join('\n  ')}`)
})

test('the files excluded as descriptive still exist, so a rename cannot quietly widen the scan', () => {
  for (const [rel, reason] of DESCRIPTIVE) {
    assert.ok(existsSync(join(ROOT, rel)), `${rel} is excluded ("${reason}") but no longer exists`)
    assert.ok(reason.length > 20, `${rel}: an exclusion needs a reason`)
  }
})

// ── the scanner itself: it must be able to fail, and must not over-match ──

test('SCANNER: finds the declaration shapes this repo actually writes', () => {
  const src = [
    'const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";',
    'const VISION_MODEL =',
    '  process.env.SCANNED_IMPORT_MODEL ||',
    '  process.env.ANTHROPIC_VISION_MODEL ||',
    '  "claude-haiku-4-5";',
    'callClaude(key, {model: "gpt-4o-mini"});',
    "const DEFAULT_MODEL = import.meta.env.VITE_SOME_MODEL || 'gpt-4o'",
    'const EMBED_MODEL = "text-embedding-3-small";',
    'async function f({modelId = "gpt-image-2.5-flare"} = {}) {}',
    'defaultModel: "claude-haiku-4-5-20251001",',
  ].join('\n')
  const ids = declaredModels(src).map((d) => d.id).sort()
  assert.deepStrictEqual(ids, [
    'claude-haiku-4-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-4-6', 'gpt-4o',
    'gpt-4o-mini', 'gpt-image-2.5-flare', 'text-embedding-3-small',
  ])
  assert.strictEqual(declaredModels(src).find((d) => d.id === 'claude-haiku-4-5').line, 2,
    'a multi-line chain is reported at the line the declaration starts on — the name a developer will search for')
})

test('SCANNER: ignores price-table keys, display labels and prose', () => {
  const src = [
    'const PRICE = {',
    '  "claude-haiku": {input: 1},',
    '  "gpt-4o": {input: 2},',
    '  "gpt-image-1": {input: 3},',
    '};',
    'const modelId = usedModel || "gpt-image-1";',
    'return {provider: `openai/${usedModel || "gpt-image-1"}`};',
    '// the model is "claude-sonnet-4-6" today',
    'routedTo = "gemini-vision";',
    'const label = "gemini-2.0-flash";',
    'modelEnv: "GEMINI_MODEL",',
  ].join('\n')
  assert.deepStrictEqual(declaredModels(src), [])
})

test('SCANNER: does not look at tests, descriptive files or vendored code', () => {
  assert.strictEqual(isScannable('functions/teacherTools/anthropicClient.js'), true)
  assert.strictEqual(isScannable('src/firebase/ai.js'), true)
  assert.strictEqual(isScannable('functions/teacherTools/anthropicClient.test.js'), false)
  assert.strictEqual(isScannable('src/features/x/Thing.spec.jsx'), false)
  assert.strictEqual(isScannable('functions/node_modules/foo/index.js'), false)
  assert.strictEqual(isScannable('functions/testFixtures/modularAdminStub.js'), false)
  assert.strictEqual(isScannable('functions/aiValidation/operationRegistry.js'), false)
  assert.strictEqual(isScannable('functions/README.md'), false)
})

test('SCANNER: the registry is the claim, never the evidence — its own rows are not declarations', () => {
  // Scanned, every registered model is "declared" by its own row, so the stale direction (a row nothing
  // calls any more) could never fire. The "stale row FAILS" self-test below filters by model ID and so
  // hides this: it removes the registry's declaration along with the code's.
  assert.strictEqual(isScannable('functions/monitoring/modelRegistry.js'), false)
  const fromRegistry = scanTree().filter((d) => d.file === 'functions/monitoring/modelRegistry.js')
  assert.deepStrictEqual(fromRegistry, [], 'the real scan reads no declaration out of the registry file')
})

test('SCANNER: finds every model ID the check can look up — the same shapes it routes by', () => {
  const routable = [
    'claude-sonnet-4-6', 'gpt-4o-mini', 'gpt-image-2.5-flare', 'text-embedding-3-small',
    // The prefixes this scan used to omit: a model declared with one of these was invisible to the guard.
    'omni-moderation-latest', 'whisper-1', 'tts-1', 'dall-e-3', 'chatgpt-4o-latest', 'o3-mini',
  ]
  for (const id of routable) {
    assert.ok(providerForModelId(id), `${id} should route to a provider`)
    assert.deepStrictEqual(
      declaredModels(`const X_MODEL = process.env.Y || "${id}";`).map((d) => d.id), [id],
      `${id} is a model the check can look up, so a declaration of it must be found`)
  }
  // And a model from a provider the check cannot look up is not found — it could not be registered.
  assert.strictEqual(providerForModelId('eleven_multilingual_v2'), null)
  assert.deepStrictEqual(declaredModels('const TTS_MODEL = "eleven_multilingual_v2";'), [])
})

test('GUARD: a model added to the code without a registry row FAILS, and a stale row FAILS', () => {
  const registryIds = MODEL_REGISTRY.map((e) => e.model)
  // A fixture ID, not a real one: test:retired-models rejects any versioned
  // Claude family ID it has not been told about, tests included.
  const withNew = [...scanTree(), ...declaredModels('const NEW_MODEL = process.env.X || "claude-brand-new-model";', 'functions/new.js')]
  assert.deepStrictEqual(coverageGaps({ declared: withNew, registryIds }).unregistered, ['claude-brand-new-model'])
  const withoutOne = scanTree().filter((d) => d.id !== 'gpt-4o-mini')
  assert.deepStrictEqual(coverageGaps({ declared: withoutOne, registryIds }).stale, ['gpt-4o-mini'])
})

let failed = 0
for (const [name, fn] of tests) {
  try {
    await fn()
    console.log(`  ok  ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}\n       ${String(err && err.message).split('\n').join('\n       ')}`)
  }
}
console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`)
if (failed) process.exit(1)
