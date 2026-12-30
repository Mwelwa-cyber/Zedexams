/**
 * Settings > Text size reaches the learner pages because the build multiplies
 * their fixed font sizes by `--tx` (scripts/lib/textScale.mjs). Checked here:
 *
 *   1. which sizes grow, which stay, and that only the number is touched;
 *   2. the real stylesheets, run through the step: every fixed size a learner
 *      page uses grows, and with `--tx` unset each is exactly what it was;
 *   3. postcss.config.js still runs the step, after Tailwind.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import textScale, { isLearnerStylesheet, scaleFontShorthand, scaleFontSize, scaleLineHeight } from './lib/textScale.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let checks = 0
const is = (actual, expected, what) => { assert.equal(actual, expected, what); checks += 1 }
const T = 'var(--tx, 1)'

/* ── 1. The rules ──────────────────────────────────────────────────────── */
for (const v of ['15px', '0.875rem', '.9rem', 'var(--lhx-fs-label)', 'clamp(1rem, 4vw, 1.2rem)', 'calc(15px * var(--rp-scale, 1))', 'min(2rem, 8vw)']) {
  is(scaleFontSize(v), `calc(${v} * ${T})`, `${v} grows`)
}
for (const v of ['inherit', '0', '1em', '0.72em', '120%', '9pt', 'smaller', 'clamp(10px, 5cqi, 20px)', 'calc(var(--h) * .5)', `calc(15px * ${T})`]) {
  is(scaleFontSize(v), null, `${v} stays`)
}
is(scaleLineHeight('20px'), `calc(20px * ${T})`)
is(scaleLineHeight('1.25rem'), `calc(1.25rem * ${T})`)
for (const v of ['1.4', 'normal', '0', 'var(--rp-line)']) is(scaleLineHeight(v), null, `line-height ${v} stays`)
is(scaleFontShorthand('700 15px/1.2 Lexend, sans-serif'), `700 calc(15px * ${T})/1.2 Lexend, sans-serif`)
is(scaleFontShorthand('900 22px/34px Andika'), `900 calc(22px * ${T})/calc(34px * ${T}) Andika`)
is(scaleFontShorthand('italic 700 15px Lexend'), `italic 700 calc(15px * ${T}) Lexend`)
is(scaleFontShorthand('inherit'), null)

const run = (css, from = '/x/src/index.css') => postcss([textScale()]).process(css, { from }).css
is(run('.a { font-size: 12px !important }'), `.a { font-size: calc(12px * ${T}) !important }`, 'keeps !important')
is(run('html { font-size: 16px }'), 'html { font-size: 16px }', 'rem itself never changes')
is(run('@media print { .a { font-size: 12px } }'), '@media print { .a { font-size: 12px } }', 'print stays')
is(run('.a { height: 34px; line-height: 34px }'), '.a { height: 34px; line-height: 34px }', 'one line in a fixed box stays centred')
is(run('.a { --fs: 12px }'), '.a { --fs: 12px }', 'a named size grows where it is used, not twice')

for (const f of ['src/index.css', 'src/features/games/gamesProto.css', 'src/features/notes/reader/reader.css', 'src/shared/styles/learnerTheme.css', 'src/features/papers/quiz/paperQuiz.css', 'src/features/zedphonics/components/ZedphonicsCard.css']) {
  is(isLearnerStylesheet(`/x/${f}`), true, f)
}
for (const f of ['src/features/teacherBooks/teacherBooks.css', 'src/features/adminShell/adminShell.css', 'src/shared/styles/dashboardV2.css', 'src/features/zedphonics/zedphonics.css', 'src/features/notes/guides/teacherGuides.css']) {
  const css = '.a { font-size: 12px }'
  is(run(css, `/x/${f}`), css, `${f} is left alone`)
}

/* ── 2. The real stylesheets ───────────────────────────────────────────── */
const sheets = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })
  .map((f) => path.join(ROOT, 'src', String(f)))
  .filter((f) => f.endsWith('.css') && isLearnerStylesheet(f))
// postcss itself respells a few characters inside comments, so the sheet is
// compared with one that went through postcss and nothing else.
const plain = (css, from) => postcss([{ postcssPlugin: 'nothing', OnceExit() {} }]).process(css, { from }).css
let grown = 0
for (const file of sheets) {
  // reader.css and learnerTextSize.css name --tx themselves; not this test's business.
  const css = fs.readFileSync(file, 'utf8').replaceAll(' * var(--tx, 1)', '')
  const out = run(css, file)
  // Taking the multiplying out again must give back the very same file.
  const back = out.replace(/calc\(((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*) \* var\(--tx, 1\)\)/g, '$1')
  assert.equal(back, plain(css, file), `${file} changed by more than the size`)
  grown += (out.match(/var\(--tx, 1\)/g) || []).length
}
assert.ok(grown > 1500, `only ${grown} learner sizes grow`)
checks += 1

/* ── 3. Wired into the build ───────────────────────────────────────────── */
const config = fs.readFileSync(path.join(ROOT, 'postcss.config.js'), 'utf8')
assert.ok(config.indexOf('textScale()') > config.indexOf('tailwindcss()'), 'textScale must run after Tailwind, or text-sm would not grow')
checks += 1

console.log(`text-scale: ${checks} checks passed, ${grown} sizes in ${sheets.length} stylesheets`)
