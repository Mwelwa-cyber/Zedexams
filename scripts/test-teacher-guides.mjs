#!/usr/bin/env node
/**
 * Teacher's Guides (src/features/notes/guides): the index of which notes have a
 * guide agrees with the Grade-7 bundle, and the page's and the printout's own
 * rules.
 *
 * The guides themselves are not in this repository (it is public): they are in
 * the private bucket. `npm run guides:upload` checks every one against its note
 * and practice quiz before it sends them. The printout is tried here on a
 * made-up guide for each note (guides/fixtures/madeUpGuide.js).
 *
 * Run: npm run test:teacher-guides
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { heldNotesFromBundle } from '../src/features/notes/guides/guideCore.js'
import { GUIDE_KEYS, HELD_KEYS, guideKeyForTopic, guideKeyIsKnown } from '../src/features/notes/guides/guideIndex.js'
import { madeUpGuide } from '../src/features/notes/guides/fixtures/madeUpGuide.js'
import { buildGuidePrintableHtml, guideFileName } from '../src/features/notes/guides/guidePrint.js'
import {
  gradeFromProfile, gradeNumber, ownSubjectsFirst, readAddress, readLastPlace, subjectKey, writeLastPlace,
} from '../src/features/notes/guides/pageStateCore.js'
import { isReaderNote } from '../src/features/notes/reader/readerCore.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const seed = JSON.parse(readFileSync(join(REPO, 'src/features/notes/seed/grade7Seed.json'), 'utf8'))
const noteByKey = new Map(seed.notes.map((n) => [n.seedKey, n]))

const problems = []
const bad = (msg) => problems.push(msg)

// ── Which notes have a guide ─────────────────────────────────────────────────
if (new Set(GUIDE_KEYS).size !== GUIDE_KEYS.length) bad('guideIndex.js lists a guide twice')
if (GUIDE_KEYS.length !== 70) bad(`expected 70 guides, found ${GUIDE_KEYS.length}`)
for (const key of GUIDE_KEYS) {
  const note = noteByKey.get(key)
  if (!note) { bad(`${key}: no such note in the bundle`); continue }
  const held = HELD_KEYS.has(key)
  const reader = isReaderNote(note.blocks)
  if (!held && !reader) bad(`${key}: live guide for a note that is not in the reader format`)
  if (held && reader) bad(`${key}: held guide, but its note is now a reader note; take it out of HELD_KEYS`)
}
for (const key of HELD_KEYS) if (!GUIDE_KEYS.includes(key)) bad(`${key}: held, but not in GUIDE_KEYS`)
const held = [...HELD_KEYS]
if (guideKeyForTopic({ seedKey: 'g7sci_ss_1_1' }) !== 'g7sci_ss_1_1') bad('guideKeyForTopic misses a live guide')
if (guideKeyIsKnown('no_such_note') || !guideKeyIsKnown('g7sci_ss_1_1')) bad('guideKeyIsKnown')

// The teacher page shows held guides beside this copy of their notes.
const heldNotes = JSON.parse(readFileSync(join(REPO, 'src/features/notes/guides/data/heldNotes.json'), 'utf8'))
if (JSON.stringify(heldNotes) !== JSON.stringify(heldNotesFromBundle(seed, HELD_KEYS))) {
  bad('guides/data/heldNotes.json is out of date with the bundle or HELD_KEYS: run npm run sync:held-guide-notes')
}
if (guideKeyForTopic({ seedKey: held[0], learnerReady: false }) !== held[0]) bad('guideKeyForTopic misses a held guide')
if (guideKeyForTopic({ seedKey: held[0] }) !== '') bad('guideKeyForTopic gives a held guide to a published note')

// ── What the address says, and where the page opens ─────────────────────────
const same = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) bad(`${what}: ${JSON.stringify(got)}`)
}
const GRADES = ['4', '7']
same(readAddress(new URLSearchParams('grade=7&subject=English&topic=a1&tab=notes'), GRADES),
  { grade: '7', subject: 'English', topic: 'a1', tab: 'notes' }, 'readAddress reads the address')
same(readAddress(new URLSearchParams('grade=99&tab=x'), GRADES),
  { grade: '', subject: '', topic: '', tab: 'guide' }, 'readAddress ignores what the page does not have')
same(['G7', 'Grade 7', 7, '', null].map(gradeNumber), ['7', '7', '7', '', ''], 'gradeNumber')
same(subjectKey('integrated_science'), subjectKey('Integrated Science'), 'a subject slug matches its name')
same(subjectKey('English Language'), subjectKey('english'), 'English Language is English')
same(gradeFromProfile([{ grade: 'F1' }, { grade: 'G4', isActive: false }, { grade: 'G7' }], GRADES), '7', 'first class with notes')
same(gradeFromProfile([], GRADES), '', 'no classes')
const groups = ['English', 'Integrated Science', 'Mathematics'].map((subject) => ({ subject }))
same(ownSubjectsFirst(groups, [{ grade: 'G5', subject: 'integrated_science' }, { grade: 'G7', subject: 'mathematics' }], '7')
  .map((g) => g.subject), ['Mathematics', 'Integrated Science', 'English'], 'own subjects first')
same(ownSubjectsFirst(groups, undefined, '7').map((g) => g.subject), groups.map((g) => g.subject), 'no profile keeps the order')
const store = new Map()
const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
same(readLastPlace('u1', storage), null, 'nothing saved')
writeLastPlace('u1', { grade: '7', subject: 'English', topic: 'a1' }, storage)
same(readLastPlace('u1', storage), { grade: '7', subject: 'English', topic: 'a1' }, 'last place')
same(readLastPlace('u2', storage), null, 'another teacher on the same device')
same(readLastPlace('u1', { getItem: () => '{broken' }), null, 'a broken record')

// ── The printed guide ───────────────────────────────────────────────────────
for (const key of GUIDE_KEYS) {
  const guide = madeUpGuide(noteByKey.get(key), seed)
  const html = buildGuidePrintableHtml(guide, { schoolName: 'Kabulonga & Sons' })
  if (/>\s*(undefined|null)\b|\[object/.test(html)) bad(`${key}: the printed guide has an empty value`)
  if (!html.includes('Kabulonga &amp; Sons')) bad(`${key}: no school name on the printed guide`)
  if ((html.match(/<h2>/g) || []).length !== guide.periods.length + 2) bad(`${key}: a period is missing from the printed guide`)
  const colours = html.match(/#[0-9a-f]{3,6}\b(?=[;} ])/gi) || []
  if (colours.some((c) => !/^#(000|fff)$/i.test(c))) bad(`${key}: the printed guide is not black and white`)
}
if (guideFileName('1.1 What is Democracy?') !== '1-1-what-is-democracy-teachers-guide.pdf') bad('guideFileName')

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s)`)
  process.exit(1)
}
// The quiz preview sits above the phone menu bar, which covered its last button.
const guideCss = readFileSync(join(REPO, 'src/features/notes/guides/teacherGuides.css'), 'utf8')
const shellCss = readFileSync(join(REPO, 'src/shared/styles/dashboardV2.css'), 'utf8')
const zOf = (css, re) => Number(css.match(re)?.[1])
const previewZ = zOf(guideCss, /\.tng-modal \{[^}]*?z-index: (\d+)/)
const dockZ = zOf(shellCss, /\.tdv2m-dockbar \{[^}]*?z-index: (\d+)/)
assert.ok(previewZ > dockZ, `quiz preview (${previewZ}) must sit above the menu bar (${dockZ})`)

console.log(`ok: ${GUIDE_KEYS.length - held.length} live + ${held.length} held guides are listed and agree with the Grade-7 bundle`)
