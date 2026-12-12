/**
 * Fails on a declaration initialised from itself — `const FieldValue = FieldValue;`.
 *
 * The inner name shadows the import above it and is read inside its own
 * temporal dead zone, so it throws "Cannot access 'X' before initialization"
 * the first time the line runs, and never at load. No-undef cannot see it (the
 * name IS defined) and no-use-before-define is too noisy to enable here, so
 * two of these sat in functions/teacherTools/templateBankFunctions.js after the
 * firebase-admin modular migration and broke every Template Bank "use"/"rate"
 * call and the lesson-plan → template trigger, silently, for weeks.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const SELF_INIT = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\1\s*;/

// Self-check: the pattern catches the shape it exists for and not a near miss.
assert.ok(SELF_INIT.test('  const FieldValue = FieldValue;'))
assert.ok(!SELF_INIT.test('  const FieldValue = admin.FieldValue;'))
assert.ok(!SELF_INIT.test('  const value = valueOf;'))

const SKIP = new Set(['node_modules', 'dist', 'coverage', 'coverage-src', 'coverage-functions', '.git'])
function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* walk(p)
    else if (/\.(c|m)?jsx?$/.test(name)) yield p
  }
}

const SELF = fileURLToPath(import.meta.url)
const hits = []
for (const top of ['src', 'functions', 'scripts']) {
  for (const file of walk(join(root, top))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (file === SELF) return
      if (SELF_INIT.test(line)) hits.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`)
    })
  }
}
assert.deepEqual(hits, [], `self-initialising declaration(s):\n${hits.join('\n')}`)
console.log('no-self-init: no self-initialising declarations')
