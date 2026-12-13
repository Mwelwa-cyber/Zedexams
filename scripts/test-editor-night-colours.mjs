#!/usr/bin/env node
/* global console, process */
/**
 * Every text colour the editor's picker offers must have a Night twin.
 *
 * On Night the quiz editor's rich fields have a dark canvas (the "NIGHT
 * CANVAS" block in src/editor/editor.css). The picker's colours were chosen
 * for white paper, so each is displayed in a lighter twin there. A colour
 * added to the picker without one is dark ink on a dark field — and nothing
 * else would notice, because the stored colour is valid.
 *
 * Also checks each twin is readable on the canvas (WCAG AA, 4.5:1) and that
 * the hook class the block hangs on is still on QuizRichField.
 */
import { readFileSync } from 'node:fs'

const toolbar = readFileSync('src/editor/components/EditorToolbar.jsx', 'utf8')
const css = readFileSync('src/editor/editor.css', 'utf8')
const field = readFileSync('src/features/quizEditor/components/QuizRichField.jsx', 'utf8')

const failures = []
const fail = (m) => failures.push(m)

const list = toolbar.match(/const TX_COLORS = \[([\s\S]*?)\]/)
if (!list) fail('TX_COLORS not found in EditorToolbar.jsx')
const picker = list ? [...list[1].matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0].toLowerCase()) : []
if (list && picker.length === 0) fail('TX_COLORS parsed as empty')

const start = css.indexOf('NIGHT CANVAS')
if (start < 0) fail('the NIGHT CANVAS block is missing from editor.css')
const block = start < 0 ? '' : css.slice(start)

const canvas = block.match(/\.qrf \.editor-area \{ background: (#[0-9a-fA-F]{6})/)
if (!canvas) fail('the Night canvas background was not found')

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

for (const hex of picker) {
  const [r, g, b] = rgb(hex)
  const needle = `[style*='rgb(${r}, ${g}, ${b})']`
  const at = block.indexOf(needle)
  if (at < 0) { fail(`picker colour ${hex} has no Night twin (${needle})`); continue }
  const twin = block.slice(at).match(/color: (#[0-9a-fA-F]{6}) !important/)
  if (!twin) { fail(`picker colour ${hex}: twin rule sets no colour`); continue }
  if (canvas) {
    const ratio = contrast(twin[1], canvas[1])
    if (ratio < 4.5) fail(`picker colour ${hex}: twin ${twin[1]} is ${ratio.toFixed(2)}:1 on ${canvas[1]} (needs 4.5:1)`)
  }
}

if (!/\.qrf \.editor-area mark[^{]*\{ color: #1C1917 !important/.test(block)) {
  fail('highlighted text no longer gets dark ink on Night')
}
if (!/'qrf qrf-compact' : 'qrf'/.test(field)) {
  fail('QuizRichField no longer carries the `qrf` class the Night canvas hangs on')
}

if (failures.length) {
  console.error(`FAIL editor night colours:\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`ok: ${picker.length} picker colours each have a readable Night twin`)
