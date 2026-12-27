/**
 * Can this pull request change what `smoke:zedphonics` sees?
 *
 * That check draws every Zedphonics screen at seven sizes in a real Chromium:
 * three machines for about eight minutes. It ran on every pull request, notes
 * and rules included, and took the PR gate from about 4 minutes to 10 or more
 * (and to 25 when several drafts waited for the same 20 machines, Dec 2026).
 *
 * What it draws is known exactly, because scripts/test-zedphonics-layout.mjs
 * bundles it: the Zedphonics pages with everything they import, and the app's
 * entry stylesheet. So the list is READ from the imports, not kept by hand: a
 * shared file that a Zedphonics page starts to import is covered the same day.
 * screenScope.test.js compares it with esbuild's own answer.
 *
 * It errs wide. A false yes costs eight minutes; a false no lets a broken
 * child's screen through. An empty change list means "could not tell", and runs.
 *
 * Plain node with no dependencies: the scope job does no `npm ci`.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { patternToRegExp } from '../visual/printAffectingPaths.js'

/** Where the check starts: the pages it draws. Both are named in its ENTRY. */
export const PAGES = 'src/features/zedphonics/pages/Zedphonics.js'
/** The app's entry. Its CSS becomes dist/assets/index-*.css, which the check loads. */
export const APP_ENTRY = 'src/main.jsx'

/** The check draws stand-ins for these three, so what they import is never on a screen it draws. */
const STAND_INS = [/^src\/contexts\/AuthContext\.jsx?$/, /^src\/features\/zedphonics\/lib\/class\/classStore\.js$/, /^src\/services\/entitlements\/index\.jsx?$/]

/** What the imports cannot show: pictures by address, and the tools that build and draw. */
export const ALWAYS = Object.freeze([
  'src/features/zedphonics/**',
  'public/**/zedphonics/**',
  'public/images/characters/**',
  'package-lock.json',
  '.npmrc',
  '.env.smoke',
  'index.html',
  'vite.config.js',
  'tailwind.config.js',
  'postcss.config.js',
  'scripts/test-zedphonics-layout.mjs',
  'scripts/zedphonics/**',
  'scripts/visual/printAffectingPaths.js',
  '.github/workflows/ci.yml',
])
const COMPILED = ALWAYS.map(patternToRegExp)

const ENDINGS = ['', '.js', '.jsx', '.mjs', '.json', '/index.js', '/index.jsx']
const STATIC = /\b(?:import|export)\b\s*(?:[\w$*{}\s,]*?\bfrom\s*)?['"]([^'"\n]+)['"]/g
const DYNAMIC = /\bimport\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?['"`]([^'"`\n]+)['"`]/g
const CSS = /@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)|url\(\s*['"]?([^'")\s]+)/g

const isFile = (path) => existsSync(path) && statSync(path).isFile()

/** Every file `entry` reaches by a relative import, itself included, as repo paths. */
export function reach(root, entry, { dynamic = true, skip = [] } = {}) {
  const seen = new Set()
  const todo = [entry]
  while (todo.length) {
    const file = todo.pop()
    if (seen.has(file) || skip.some((re) => re.test(file))) continue
    seen.add(file)
    const css = file.endsWith('.css')
    if (!css && !/\.(jsx?|mjs)$/.test(file)) continue
    const text = readFileSync(join(root, file), 'utf8')
    const asked = (css ? [CSS] : dynamic ? [STATIC, DYNAMIC] : [STATIC])
      .flatMap((re) => [...text.matchAll(re)].map((m) => (m[1] ?? m[2]).split(/[?#]/)[0]))
    for (const spec of asked) {
      if (!spec.startsWith('.') && !css) continue
      const base = posix.join(posix.dirname(file), spec)
      const ending = ENDINGS.find((e) => isFile(join(root, base + e)))
      if (ending !== undefined) todo.push(base + ending)
    }
  }
  return seen
}

/** The files on the screens the check draws. */
export function drawnFiles(root) {
  const pages = reach(root, PAGES, { skip: STAND_INS })
  const styles = [...reach(root, APP_ENTRY, { dynamic: false })].filter((f) => f.endsWith('.css'))
  if (pages.size < 2 || !styles.length) throw new Error('the Zedphonics pages or the app stylesheet were not found')
  return new Set([...pages, ...styles])
}

/** package.json changes with nearly every test that is added. Only the rest of it can reach a screen. */
export function packageMatters(before, after) {
  const rest = (text) => {
    const { scripts = {}, ...others } = JSON.parse(text)
    return JSON.stringify([others, scripts['smoke:build'], scripts['smoke:zedphonics']])
  }
  try { return rest(before) !== rest(after) } catch { return true }
}

/**
 * @param {string[]} changedFiles repo paths
 * @param {{drawn: Set<string>, packageMatters: boolean}} known
 * @returns {{run: boolean, why: string, matched: string[]}}
 */
export function decide(changedFiles, { drawn, packageMatters: pkg }) {
  if (!changedFiles.length) return { run: true, why: 'the changed files could not be read', matched: [] }
  const matched = changedFiles.filter((f) => drawn.has(f) || COMPILED.some((re) => re.test(f)) || (f === 'package.json' && pkg))
  return matched.length
    ? { run: true, why: `${matched.length} changed file(s) can reach a Zedphonics screen`, matched }
    : { run: false, why: `none of the ${changedFiles.length} changed file(s) can reach a Zedphonics screen`, matched }
}
