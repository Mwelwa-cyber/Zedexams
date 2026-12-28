#!/usr/bin/env node
/* global console, process */
/**
 * Guard: ZedExams has two fonts, and one place that names them.
 *
 * Lexend is for titles, buttons and small words, Andika for what a learner
 * reads and answers (src/shared/styles/fonts.css). Before 28 Dec 2026 the
 * learner pages named Nunito, and the teacher pages five different fonts, so
 * a stylesheet naming its own font is how that comes back. It also costs a
 * download on a slow phone.
 *
 * Left out on purpose, with their own fonts: Zedphonics, the Assessment
 * Studio, the admin pages, the public pages, and everything that is printed or
 * saved as a file.
 *
 * Run: npm run test:font-system   (also via npm run test:all)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHEET = join(ROOT, 'src/shared/styles/fonts.css')
const read = (file) => readFileSync(file, 'utf8')
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

let failed = 0
function check(name, ok, why) {
  if (ok) console.log(`  ok  ${name}`)
  else { failed++; console.error(`  FAIL ${name}\n       ${why}`) }
}

const sheet = bare(read(SHEET))
const faces = [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => ({
  family: m[1].match(/font-family:\s*'([^']+)'/)[1],
  weight: m[1].match(/font-weight:\s*([\d ]+);/)[1].trim(),
  file: m[1].match(/url\('([^']+)'\)/)[1],
  swap: /font-display:\s*swap/.test(m[1]),
}))

check('Lexend stops at 600, so an 800 or 900 in a stylesheet draws the 600 title',
  faces.some((f) => f.family === 'Lexend') && faces.filter((f) => f.family === 'Lexend').every((f) => f.weight === '400 600'),
  'the Lexend faces must say font-weight: 400 600')
check('Andika draws regular up to 600 and bold from 700',
  faces.filter((f) => f.family === 'Andika Reading').map((f) => f.weight).join() === '400 600,700 900',
  "a 600 must not pick Andika's bold: it is the only bold it has, and grey lines looked like titles")
check('text is never hidden while a font loads', faces.every((f) => f.swap), 'every face needs font-display: swap')

let firstVisit = 0
for (const f of faces) {
  const file = resolve(dirname(SHEET), f.file)
  let size = 0
  try { size = statSync(file).size } catch { /* reported below */ }
  check(`${f.file} is in the repo`, size > 0, 'the file is missing')
  if (!f.file.includes('latin-ext')) firstVisit += size
}
check(`the fonts stay light (${Math.round(firstVisit / 1024)} KB)`, firstVisit < 70 * 1024, 'over 70 KB for the Latin files: use the subsets')

for (const name of ['ui', 'title', 'display', 'read']) {
  check(`--zx-font-${name} is set for every page`, new RegExp(`:root\\s*\\{[^}]*--zx-font-${name}:`).test(sheet), `fonts.css must set --zx-font-${name} on :root`)
}
check('main.jsx loads the sheet before index.css',
  /import '\.\/shared\/styles\/fonts\.css'[\s\S]*import '\.\/index\.css'/.test(read(join(ROOT, 'src/main.jsx'))), "import './shared/styles/fonts.css' is missing or late")

/* ── Nobody else names a font ──────────────────────────────────────── */
const LEFT_OUT = [
  /^src\/shared\/styles\/(fonts|assessmentStudio)\.css$/,
  /^src\/features\/(zedphonics|assessmentStudio|visualStudio|admin[A-Z]\w*|marketing|blog)\//,
  /^src\/features\/notes\/styles\/notes\.css$/, // the admin notes editor
]
const NAMED = /'(Nunito|Outfit|Fraunces|Plus Jakarta Sans|Inter|Playfair Display|Sora|Bricolage Grotesque|Geist)'/
function* sheets(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* sheets(path)
    else if (entry.name.endsWith('.css')) yield path
  }
}
const strays = []
for (const path of sheets(join(ROOT, 'src'))) {
  const file = relative(ROOT, path).replaceAll('\\', '/')
  if (LEFT_OUT.some((re) => re.test(file))) continue
  for (const m of bare(read(path)).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const font = m[2].match(/font(?:-family)?:[^;]*/g)?.find((d) => NAMED.test(d.replace(/var\([^)]*\)/g, '')))
    if (font && !/\.marketing-|\.admin-game|@font-face/.test(m[1])) strays.push(`${file}: ${m[1].trim().split('\n').pop()}`)
  }
}
check('no other learner or teacher stylesheet names a font', strays.length === 0, `use var(--zx-font-ui), -title, -display or -read:\n         ${strays.join('\n         ')}`)

if (failed) { console.error(`\n─── ${failed} font-system check(s) failed ───`); process.exit(1) }
console.log('\n─── all font-system checks passed ───')
