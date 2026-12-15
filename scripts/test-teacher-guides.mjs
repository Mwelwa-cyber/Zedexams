#!/usr/bin/env node
/**
 * Teacher's Guides (src/features/notes/guides): every guide, live or held, is
 * whole and agrees with the Grade-7 bundle it sits beside.
 *
 * Plain-node twin of guideCore.spec.js. It exists so the node suite loads the
 * guide data too: ~16k lines of content that nothing else in this suite
 * imports, which the src/ coverage ratchet otherwise counts as uncovered.
 *
 * Run: npm run test:teacher-guides
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TEACHER_GUIDES, HELD_GUIDES } from '../src/features/notes/guides/teacherGuides.js'
import { validateGuide, guideForNote, guideForTopic, heldNotesFromBundle } from '../src/features/notes/guides/guideCore.js'
import { isReaderNote } from '../src/features/notes/reader/readerCore.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const seed = JSON.parse(readFileSync(join(REPO, 'src/features/notes/seed/grade7Seed.json'), 'utf8'))
const noteByKey = new Map(seed.notes.map((n) => [n.seedKey, n]))

const problems = []
const bad = (msg) => problems.push(msg)

function check(key, guide, held) {
  for (const p of validateGuide(guide, key)) bad(p)
  const note = noteByKey.get(key)
  if (!note) return bad(`${key}: no such note in the bundle`)
  if (guide.title !== note.title) bad(`${key}: title "${guide.title}" != "${note.title}"`)
  if (guide.subject !== note.subject) bad(`${key}: subject mismatch`)
  if (String(guide.grade) !== String(note.grade)) bad(`${key}: grade mismatch`)
  const reader = isReaderNote(note.blocks)
  if (!held && !reader) bad(`${key}: live guide for a note that is not in the reader format`)
  if (held && reader) bad(`${key}: held guide, but its note is now a reader note; move it to TEACHER_GUIDES`)
  const quizBlock = note.blocks.find((b) => b.type === 'quiz')
  const bank = quizBlock ? seed.quizzes?.[quizBlock.quizKey] : null
  const want = (bank || []).map((q) => 'ABCD'[q.answer]).join('')
  const got = (guide.answers?.quiz || []).map((q) => q.letter).join('')
  if (got !== want) bad(`${key}: quiz letters ${got} != ${want}`)
  const count = (type) => note.blocks.filter((b) => b.type === type).length
  if ((guide.answers?.sectionChecks || []).length !== count('sectioncheck')) bad(`${key}: sectionChecks count`)
  if ((guide.answers?.quickChecks || []).length !== count('quickcheck')) bad(`${key}: quickChecks count`)
}

for (const [key, guide] of Object.entries(TEACHER_GUIDES)) check(key, guide, false)
for (const [key, guide] of Object.entries(HELD_GUIDES)) check(key, guide, true)

const live = Object.keys(TEACHER_GUIDES)
const held = Object.keys(HELD_GUIDES)
if (live.some((k) => held.includes(k))) bad('a guide is both live and held')
if (live.length + held.length !== 70) bad(`expected 70 guides, found ${live.length + held.length}`)
if (guideForNote({ seedKey: 'g7sci_ss_1_1' })?.title !== '1.1 What is Democracy?') bad('guideForNote misses a live guide')
if (guideForNote({ seedKey: held[0] }) !== null) bad('guideForNote returns a held guide')

// The teacher page shows held guides beside this copy of their notes.
const heldNotes = JSON.parse(readFileSync(join(REPO, 'src/features/notes/guides/data/heldNotes.json'), 'utf8'))
if (JSON.stringify(heldNotes) !== JSON.stringify(heldNotesFromBundle(seed, HELD_GUIDES))) {
  bad('guides/data/heldNotes.json is out of date with the bundle or HELD_KEYS: run npm run sync:held-guide-notes')
}
if (guideForTopic({ seedKey: held[0], learnerReady: false })?.noteKey !== held[0]) bad('guideForTopic misses a held guide')
if (guideForTopic({ seedKey: held[0] }) !== null) bad('guideForTopic gives a held guide to a published note')

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s)`)
  process.exit(1)
}
console.log(`ok: ${live.length} live + ${held.length} held guides are whole and agree with the Grade-7 bundle`)
