#!/usr/bin/env node
/* global console, process */
/**
 * Admin pages on the Night theme: no pastel or literal colour left half-repainted.
 *
 * The app-wide Night remap (src/index.css) repaints `bg-{hue}-50/100` dark and
 * `text-{hue}-600…900` pale. Admin pages also write the same colours in forms
 * that remap does not see — an opacity variant (`bg-amber-50/40`), the 200
 * step, a hover fill, a hex literal. Each of those left a pale panel under ink
 * that HAD been repainted pale: the quiz editor's past-paper banner was
 * unreadable for exactly this reason.
 *
 * The Night bridge in src/features/adminShell/adminShell.css covers those
 * forms. This scans every `features/admin*` page and fails when one uses a
 * form with no Night rule, so the next one is caught here and not by an admin
 * squinting at a screen.
 *
 * Text-level by design: it proves a rule EXISTS for each class. What the rule
 * paints was measured in a browser when the bridge was written.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const HUES = 'red rose orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink'
const H = `(${HUES.split(' ').join('|')})`

const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const files = readdirSync('src/features')
  .filter((d) => d.startsWith('admin'))
  .flatMap((d) => walk(join('src/features', d)))
  .filter((f) => f.endsWith('.jsx') && !f.includes('.spec.'))

const nightRules = (...sheets) => sheets
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')
  .split('\n')
  .filter((line) => line.includes("[data-theme='night']"))
  .join('\n')
const night = nightRules('src/features/adminShell/adminShell.css', 'src/index.css')
const has = (needle) => night.includes(needle)
const esc = (cls) => cls.replace(/[\\:/[\]#.]/g, '\\$&')

// family → what a Night rule for one of its classes looks like
const FAMILIES = [
  [new RegExp(`(?<![\\w:-])bg-${H}-(50|100)/\\d+`, 'g'), (c) => has(`[class^='${c.replace(/\/\d+$/, '/')}']`)],
  [new RegExp(`(?<![\\w:-])bg-${H}-200(?![\\d/])`, 'g'), (c) => has(`.${c} `) || has(`.${c}:`)],
  [new RegExp(`hover:bg-${H}-(50|100|200)(/\\d+)?`, 'g'), (c) => has(`.${esc(c.replace(/\/\d+$/, ''))}`)],
  [new RegExp(`(?<![\\w:-])border-${H}-100(?![\\d/])`, 'g'), (c) => has(`.${c} `) || has(`.${c}:`)],
  [new RegExp(`hover:text-${H}-(700|800|900)(?![\\d/])`, 'g'), (c) => has(`.${esc(c)}`)],
  [new RegExp(`(?<![\\w:-])text-${H}-(700|800|900)/\\d+`, 'g'), (c) => has(`[class*='${c.replace(/\/\d+$/, '/')}']`)],
]

// A see-through grey (`bg-slate-50/60`) is missed by the remap too, and left
// pale boxes under pale words in the note editor. Notes Studio is an admin page
// that lives outside features/admin* and has its own sheet, notes.css.
const GREY_WASH = /(?<![\w-])(hover:)?bg-(slate|gray|neutral|stone|zinc)-(50|100)\/\d+/g
const notesFiles = walk('src/features/notes')
  .filter((f) => f.endsWith('.jsx') && !f.includes('.spec.') && !f.includes('/reader/') && !f.includes('/guides/'))
const notesNight = nightRules('src/features/notes/styles/notes.css')

// Hex literals: a PALE fill or a DARK ink needs a Night twin. Mid-tones (a
// brand orange button, a gold figure) read on both grounds and are left alone.
const lum = (hex) => {
  const h = hex.length === 3 ? [...hex].map((x) => x + x).join('') : hex
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
// Deliberately unpaired, with the reason.
const HEX_ALLOWED = new Map([
  ['bg-[#0F1B2D]', 'a dark fill that carries its own white ink'],
])

const failures = new Map()
const note = (cls, file) => failures.set(cls, file)

for (const [list, sheet] of [[files, night], [notesFiles, notesNight]]) {
  for (const file of list) {
    for (const m of readFileSync(file, 'utf8').matchAll(GREY_WASH)) if (!sheet.includes(`.${esc(m[0])}`)) note(m[0], file)
  }
}

for (const file of files) {
  const src = readFileSync(file, 'utf8')
  for (const [pattern, covered] of FAMILIES) {
    for (const m of src.matchAll(pattern)) if (!covered(m[0])) note(m[0], file)
  }
  for (const m of src.matchAll(/(?<![\w:-])(bg|text)-\[#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\](\/[\d[\].]+)?/g)) {
    const [cls, kind, hex, alpha] = m
    if (HEX_ALLOWED.has(cls)) continue
    const l = lum(hex)
    const risky = kind === 'bg' ? (alpha ? l < 0.05 : l > 0.6) : l < 0.12
    if (!risky) continue
    const rule = alpha ? `[class*='${kind}-[#${hex}]/']` : `.${esc(`${kind}-[#${hex}]`)}`
    if (!has(rule)) note(cls, file)
  }
}

if (failures.size) {
  console.error('FAIL admin night coverage — no Night rule for:')
  for (const [cls, file] of failures) console.error(`  - ${cls}   (${file})`)
  console.error('Add a rule to the Night bridge in src/features/adminShell/adminShell.css\n(notes.css for Notes Studio), or write the page with theme-* / admin-game-* classes.')
  process.exit(1)
}
console.log(`ok: ${files.length + notesFiles.length} admin files, every pastel and literal colour form has a Night rule`)
