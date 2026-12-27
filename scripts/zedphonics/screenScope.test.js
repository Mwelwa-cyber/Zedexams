/* global console, process */
/** test:zedphonics-scope. Which pull requests draw the Zedphonics screens, and that ci.yml cannot let a miss through. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import * as yaml from 'js-yaml'
import { ALWAYS, PAGES, decide, drawnFiles, packageMatters } from './screenScope.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const drawn = drawnFiles(ROOT)
const runs = (files, pkg = false) => decide(files, { drawn, packageMatters: pkg }).run

// 1. The files it finds hold every file esbuild puts in the bundle the check draws.
const harness = readFileSync(join(ROOT, 'scripts/test-zedphonics-layout.mjs'), 'utf8')
assert.ok(harness.includes(`./${PAGES}`), 'the check draws another entry now: change PAGES')
for (const said of ['contexts\\/AuthContext$', 'class\\/classStore$', 'services\\/entitlements$']) assert.ok(harness.includes(said), `${said} is no longer a stand-in: change STAND_INS`)
assert.equal(harness.match(/b\.onResolve\(/g).length, 3, 'the check has another stand-in: look at STAND_INS')
const { metafile } = await esbuild.build({
  entryPoints: [PAGES], absWorkingDir: ROOT, bundle: true, write: false, metafile: true, outdir: '/out', format: 'esm', jsx: 'automatic', logLevel: 'error',
  packages: 'external', loader: { '.js': 'jsx', '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'stand-ins', setup(b) { b.onResolve({ filter: /contexts\/AuthContext$|class\/classStore$|services\/entitlements$/ }, () => ({ path: 'stand-in', external: true })) } }],
})
const bundled = Object.keys(metafile.inputs).filter((f) => existsSync(join(ROOT, f)))
assert.ok(bundled.length > 60, `only ${bundled.length} files in the bundle`)
assert.deepEqual(bundled.filter((f) => !drawn.has(f)), [], 'esbuild bundles files the scope does not know')

// 2. What draws them, and what does not.
const outside = bundled.find((f) => !f.startsWith('src/features/zedphonics/'))
for (const file of [outside, 'src/index.css', 'src/features/zedphonics/zedphonics.css', 'public/images/zedphonics/look/robot-waving.webp', 'tailwind.config.js', 'package-lock.json', '.github/workflows/ci.yml', 'scripts/test-zedphonics-layout.mjs']) {
  assert.ok(runs(['docs/CHANGELOG.md', file]), `${file} must draw the screens`)
}
for (const file of ['docs/CHANGELOG.md', 'firestore.rules', 'functions/index.js', 'public/notes/g7-ea-1-1-contrast.webp', 'src/features/papers/papersTheme.css', 'package.json']) {
  assert.ok(!runs([file]), `${file} cannot change a Zedphonics screen`)
}
assert.ok(runs([]), 'no list of changed files must never read as nothing to draw')
assert.ok(runs(['package.json'], true))
for (const path of ALWAYS.filter((p) => !p.includes('*') && p !== '.npmrc')) assert.ok(existsSync(join(ROOT, path)), `${path} is gone: fix ALWAYS`)

// 3. package.json: a new test script is nothing, a dependency or the check's own commands are.
const pkg = (more, scripts) => JSON.stringify({ name: 'x', scripts: { 'test:a': 'node a', 'smoke:zedphonics': 'node z', ...scripts }, ...more })
assert.equal(packageMatters(pkg(), pkg({}, { 'test:b': 'node b' })), false)
assert.equal(packageMatters(pkg(), pkg({ dependencies: { react: '20' } })), true)
assert.equal(packageMatters(pkg(), pkg({}, { 'smoke:zedphonics': 'true' })), true)
assert.equal(packageMatters('not json', pkg()), true)

// 4. ci.yml: the required job still reports on every pull request, and passes a skip only when the scope asked for one.
const { jobs } = yaml.load(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8'))
const [scope, screens, build] = [jobs['zedphonics-scope'], jobs['zedphonics-screens'], jobs.build]
assert.equal(scope.if, undefined)
assert.equal(scope.steps[0].with['fetch-depth'], 2)
assert.equal(screens.needs, 'zedphonics-scope')
assert.equal(screens.if, "needs.zedphonics-scope.outputs.run == 'true'")
assert.equal(build.name, 'Build + mobile smoke')
assert.equal(build.if, 'always()')
assert.deepEqual(build.needs, ['zedphonics-scope', 'zedphonics-screens'])
const verdict = build.steps.find((s) => s.name === 'Zedphonics screens passed')
assert.equal(verdict.if, 'always()')
const { execFileSync } = await import('node:child_process')
const passes = (SCOPE, RUN, SCREENS) => {
  try { execFileSync('bash', ['-c', verdict.run], { env: { ...process.env, SCOPE, RUN, SCREENS }, stdio: 'ignore' }); return true } catch { return false }
}
assert.ok(passes('success', 'true', 'success'))
assert.ok(passes('success', 'false', 'skipped'))
for (const bad of [['success', 'true', 'failure'], ['success', 'true', 'skipped'], ['success', 'true', 'cancelled'], ['success', 'false', 'failure'], ['failure', '', 'skipped'], ['failure', 'false', 'skipped'], ['success', '', 'skipped']]) {
  assert.ok(!passes(...bad), `scope ${bad.join(', ')} must fail`)
}

console.log(`✓ zedphonics scope: ${drawn.size} files can reach a screen (${bundled.length} bundled)`)
