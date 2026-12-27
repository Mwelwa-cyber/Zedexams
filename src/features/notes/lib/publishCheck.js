// What stops a note going to learners. Pure, so the same check runs before
// "Publish" and before "Update the live note".

import { STUDY_BLOCK_TYPES, blankStudyBlocks, newStudyBlock, studyBlockLabel } from './studyBlocks.js'
import { coerceStudyBlocks, isValidStudyBlock } from './studySchema.js'
import { isReaderNote } from '../reader/readerCore.js'
import { NOTE_FORMAT } from '../../../config/curriculum.js'

// Words a new block starts with that a finished note may really keep.
const FINE_AS_THEY_ARE = new Set([
  'Key word', 'Main idea', 'keyword', 'What it means', 'How to use it', 'Easy', 'right', 'wrong', '✓ Correct!',
  'SECTION CHECK', 'STARTS IN', 'ENDS IN', 'Part A', 'Part B', 'Part one', 'Part two', '1/2', 'One half',
  'Drag each word onto the right box — or tap a word, then tap a box.', 'Tap each part to find out what it does.',
  'Drag along the bar to shade 1/2.', 'Well done! That is 1/2.', 'What is the first step?', 'Close the switch.',
  'Tap the colour that is opposite red.', 'Tap middle C.',
  'Packets', 'Cost (K)', '{x} packets cost K {y}.', 'First step', 'Second step', 'Third step', 'Step one', 'Step two',
])
// Settings, not words a learner reads.
const NOT_WORDS = new Set(['id', 'type', 'key', 'mode', 'solid', 'angle', 'look', 'start', 'load', 'want', 'base', 'clef', 'labels', 'prefix', 'level', 'url'])

function words(value, fn, key) {
  if (typeof value === 'string') { if (!NOT_WORDS.has(key) || (key === 'start' && value.includes(' '))) fn(value.trim()) }
  else if (Array.isArray(value)) value.forEach((v) => words(v, fn, key))
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => words(v, fn, k))
}

let samples = null
function sampleWords() {
  if (samples) return samples
  samples = new Set()
  for (const b of [...blankStudyBlocks(), ...STUDY_BLOCK_TYPES.map(newStudyBlock)]) {
    words(b, (w) => { if (w && !FINE_AS_THEY_ARE.has(w)) samples.add(w) })
  }
  return samples
}

/** The first sample sentence still in a block ('' when there is none). */
export function sampleLeftIn(block) {
  const known = sampleWords()
  let found = ''
  words(block, (w) => { if (!found && known.has(w)) found = w })
  return found
}

const plainName = (block) => studyBlockLabel(block?.type).replace(/^[^\p{L}]+/u, '')

const hasRichText = (html) => {
  const h = String(html || '')
  return /<(img|table|hr)\b|data-(math|latex|fraction)/i.test(h)
    || h.split(/<[^>]*>/).some((words) => words.replace(/&nbsp;/g, ' ').trim())
}

/** Is there anything of the author's in this type of note? */
export function hasNoteContent(format, form) {
  if (format === NOTE_FORMAT.RICH_TEXT) return hasRichText(form?.content)
  if (format === NOTE_FORMAT.FILE) return Boolean(form?.fileUrl)
  if (format === NOTE_FORMAT.STUDY) {
    // An untouched starter block is ours, not theirs.
    const plain = (b) => JSON.stringify({ ...b, id: '' })
    const starter = new Set([...blankStudyBlocks(), ...STUDY_BLOCK_TYPES.map(newStudyBlock)].map(plain))
    return (form?.blocks || []).some((b) => b && !starter.has(plain(b)))
  }
  if (format === NOTE_FORMAT.SLIDES) return Array.isArray(form?.slides) && form.slides.length > 0
  if (format === NOTE_FORMAT.VISUAL) return Array.isArray(form?.deck?.slides) && form.deck.slides.length > 0
  return false
}

/** Will this note open for a learner? Mirrors pages/LearnerNoteRead.jsx: a study
 *  note with a reader block, or an old slide lesson. */
export function learnersCanOpen(note) {
  if (!note?.noteFormat) return Array.isArray(note?.slides) && note.slides.length > 0
  return note.noteFormat === NOTE_FORMAT.STUDY && isReaderNote(coerceStudyBlocks(note.blocks))
}

/** Why a note of this type does not open for learners, and what to do. */
export function cannotOpenWords(format) {
  if (format === NOTE_FORMAT.STUDY) {
    return 'Learners cannot open this note yet. Add a Key points, Keyword glossary, Section check or Your turn block.'
  }
  return format === NOTE_FORMAT.VISUAL
    ? 'Learners cannot open picture slides yet. Write a Study note instead.'
    : 'Learners cannot open this type of note yet. Write it as a Study note.'
}

/**
 * Why this note is not ready for learners, in plain words. [] means it is.
 */
export function publishProblems(form) {
  const out = []
  if (!String(form?.title || '').trim()) out.push('Give the note a title.')
  if (!form?.subject) out.push('Choose a subject.')
  const format = form?.noteFormat
  if (format !== NOTE_FORMAT.STUDY) return [...out, cannotOpenWords(format)]
  const blocks = Array.isArray(form?.blocks) ? form.blocks : []
  if (!coerceStudyBlocks(blocks).some((b) => b.type !== 'heading' && !(b.type === 'quiz' && !b.quizId))) {
    out.push('The note is empty. Add at least one block with words or a picture.')
    return out
  }
  if (!isReaderNote(blocks)) out.push(cannotOpenWords(format))
  blocks.forEach((b, i) => {
    const where = `Block ${i + 1} (${plainName(b)})`
    if (!isValidStudyBlock(b)) { out.push(`${where} is not finished. Fill it in or delete it.`); return }
    const left = sampleLeftIn(b)
    if (left) out.push(`${where} still has the example words “${left.length > 60 ? `${left.slice(0, 60)}…` : left}”.`)
  })
  return out
}
