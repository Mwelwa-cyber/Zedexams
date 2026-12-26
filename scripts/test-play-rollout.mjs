#!/usr/bin/env node
/**
 * How many people a Google Play release goes to: runs the "Compute release
 * parameters" step of android-play-release.yml with every kind of input. A live
 * production release goes to 20% unless somebody typed something else.
 * Run: npm run test:play-rollout
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const yml = readFileSync(new URL('../.github/workflows/android-play-release.yml', import.meta.url), 'utf8')
const step = yml.slice(yml.indexOf('- name: Compute release parameters'), yml.indexOf('- name: Build web bundle'))
const script = step.slice(step.indexOf('run: |\n') + 7).replace(/^ {10}/gm, '')
assert.match(script, /^set -euo pipefail/)
assert.doesNotMatch(script, /\$\{\{/, 'typed text reaches the script through env only')

const dir = mkdtempSync(join(tmpdir(), 'zed-rollout-'))
function run(inputs) {
  const out = join(dir, 'out')
  const env = join(dir, 'env')
  writeFileSync(out, '')
  writeFileSync(env, '')
  const { status, stdout } = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, GITHUB_ENV: env, EVENT: 'workflow_dispatch', TAG: 'main', IN_VERSIONCODE: '7', ...inputs },
  })
  if (status !== 0) return { failed: true, stdout }
  const got = Object.fromEntries(readFileSync(out, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
  return { ...got, env: readFileSync(env, 'utf8') }
}
const says = (inputs, track, status, fraction) => {
  const got = run(inputs)
  assert.deepEqual([got.track, got.status, got.user_fraction], [track, status, fraction], JSON.stringify(inputs))
  return got
}
const live = { IN_UPLOAD: 'true', IN_TRACK: 'production', IN_STATUS: 'completed' }

says(live, 'production', 'inProgress', '0.2')
says({ ...live, IN_FRACTION: '100' }, 'production', 'completed', '')
says({ ...live, IN_FRACTION: '100%' }, 'production', 'completed', '')
for (const [typed, fraction] of [['0.1', '0.1'], ['.5', '0.5'], ['50', '0.5'], ['50%', '0.5'], [' 5 % ', '0.05'], ['1%', '0.01'], ['99.9', '0.999']]) {
  says({ ...live, IN_FRACTION: typed }, 'production', 'inProgress', fraction)
}
for (const typed of ['1', '0', '101', '-5', 'all', '0,2', '20; echo hi', '$(id)']) {
  const got = run({ ...live, IN_FRACTION: typed })
  assert.ok(got.failed && got.stdout.includes('::error::user_fraction'), typed)
}
// As before: a draft waits for a person, a number on a draft starts the rollout,
// and the other tracks have no share of people.
says({ ...live, IN_STATUS: 'draft' }, 'production', 'draft', '')
says({ ...live, IN_STATUS: 'draft', IN_FRACTION: '0.1' }, 'production', 'inProgress', '0.1')
says({ ...live, IN_STATUS: 'draft', IN_FRACTION: '100' }, 'production', 'draft', '')
says({ IN_UPLOAD: 'true', IN_TRACK: 'beta', IN_STATUS: 'completed', IN_FRACTION: '0.1' }, 'beta', 'completed', '')
says({}, 'alpha', 'draft', '')
const tag = says({ EVENT: 'push', TAG: 'v9.8.7', ...live }, 'alpha', 'completed', '')
assert.equal(tag.upload, 'true')
assert.match(tag.env, /ZED_VERSION_NAME=9\.8\.7\nZED_VERSION_CODE=\d+/)
assert.match(run({ ...live, IN_VERSION: '1.7.0' }).env, /ZED_VERSION_NAME=1\.7\.0\nZED_VERSION_CODE=7/)
assert.match(yml, /userFraction: \$\{\{ steps\.cfg\.outputs\.user_fraction \}\}/)
assert.match(readFileSync(new URL('../docs/ANDROID-RELEASE.md', import.meta.url), 'utf8'), /20% first, then everyone/)
rmSync(dir, { recursive: true, force: true })
console.log('play rollout: all passed')
