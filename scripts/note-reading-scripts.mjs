#!/usr/bin/env node
/**
 * What a note's recordings would say, and how long they are — before any
 * credits are spent. Prints, per seeded learner note, the characters in
 * the full "Listen" reading and in its tap-to-hear word clips.
 *
 *   node scripts/note-reading-scripts.mjs              # every note, totals
 *   node scripts/note-reading-scripts.mjs g7sci_n_1_1  # that note's clip scripts as JSON
 *
 * Generates nothing: recordings are made separately, once, and added to
 * src/features/notes/reader/noteReadings.js.
 */
import { readFileSync } from 'node:fs'
import { plainInline } from '../src/features/notes/reader/readerCore.js'
import { NOTE_READINGS, wordClipScripts } from '../src/features/notes/reader/noteReadings.js'

const seed = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8'))

const READ_TYPES = new Set(['heading', 'paragraph', 'keyidea', 'keypoints', 'tip', 'note', 'think', 'bullets', 'numbers', 'summary'])

function readingText(note) {
  const parts = [note.title]
  for (const b of note.blocks || []) {
    if (!READ_TYPES.has(b?.type)) continue
    if (b.text) parts.push(b.text)
    for (const l of [...(b.lines || []), ...(b.items || [])]) if (typeof l === 'string') parts.push(l)
  }
  return parts.map((p) => plainInline(p)).join(' ').replace(/\s+/g, ' ').trim()
}

const only = process.argv[2]
if (only) {
  const note = seed.notes.find((n) => n.seedKey === only)
  if (!note) { console.error(`No seeded note ${only}`); process.exit(1) }
  console.log(JSON.stringify({ note: only, reading: readingText(note), clips: wordClipScripts(note.blocks) }, null, 2))
} else {
  let readChars = 0
  let clipChars = 0
  let clipCount = 0
  for (const note of seed.notes) {
    const r = readingText(note).length
    const clips = wordClipScripts(note.blocks)
    const c = clips.reduce((n, x) => n + x.text.length, 0)
    readChars += r
    clipChars += c
    clipCount += clips.length
    const has = NOTE_READINGS[note.seedKey] ? ' (has a reading)' : ''
    console.log(`${note.seedKey.padEnd(16)} reading ${String(r).padStart(5)} chars · ${String(clips.length).padStart(2)} clips ${String(c).padStart(5)} chars  ${note.title}${has}`)
  }
  console.log(`\n${seed.notes.length} notes · readings ${readChars} chars · ${clipCount} word clips ${clipChars} chars`)
}
