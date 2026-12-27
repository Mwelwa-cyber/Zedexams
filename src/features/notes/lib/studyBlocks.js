// src/features/notes/lib/studyBlocks.js
//
// Block model + pure helpers for `noteFormat: 'study'` notes — the structured,
// interactive "study note" type (objectives, key words, callouts, quick-checks,
// exam tips, a practice-quiz card, …). Ported from the standalone Notes Studio
// and adapted to the app:
//   • image blocks carry a Storage `url` (not a base64 data URL)
//   • quiz blocks carry a `quizId` linking to a real ZedExams quiz (not a URL)
//
// This module is pure (no React, no Firestore) so it can be unit-tested and
// imported by both the reader and the editor.

// A short unique id for blocks. Uses crypto.randomUUID when available (matches
// the asset-batch id pattern in AdminNoteEditor), with a timestamp +
// getRandomValues fallback so ids never come from Math.random.
import { normalizeKeyword } from '../reader/readerCore.js'

let noCryptoSeq = 0

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().slice(0, 12)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(3))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return Date.now().toString(36) + hex
  }
  // No Web Crypto at all. An un-filled `new Uint8Array(3)` is zeroes, so this
  // used to append a constant `000000` — and `blankStudyBlocks()` calls uid()
  // ten times in one tick, so all ten default blocks came back with the SAME
  // id. These ids are React keys and the keys for per-block highlights and
  // summaries, so duplicates make edits reconcile against the wrong block.
  // A process-local counter stays unique without Math.random.
  noCryptoSeq += 1
  return Date.now().toString(36) + noCryptoSeq.toString(36).padStart(6, '0')
}

// Ordered list of block types the author can add, with their menu labels.
export const STUDY_BLOCK_LABELS = {
  objectives: '🎯 Objectives',
  think:      '💭 Think first',
  keyterms:   '🔑 Key words',
  heading:    'Heading',
  paragraph:  'Paragraph',
  bullets:    'Bulleted list',
  numbers:    'Numbered list',
  table:      'Table',
  keyidea:    '⚡ Key idea',
  note:       '🧠 Remember',
  tip:        '💡 Study tip',
  picture:    '🖼 Picture description',
  image:      'Image',
  quickcheck: '❓ Quick check',
  exam:       '📝 Exam tip',
  mistake:    '⚠️ Common mistake',
  summary:    '✅ Summary',
  quiz:       '🧪 Practice quiz',
  // Reader-engine blocks (learner redesign step 3)
  keypoints:  '🔑 Key points (revise)',
  glossary:   '📖 Keyword glossary',
  practice:   '✏️ Your turn',
  sectioncheck: '🎯 Section check',
  labeldiagram: '🏷 Label the diagram',
  // These three used to be readable-but-not-insertable because the editor had
  // no fields for them, which left a block card with a header and nothing to
  // edit. The editor now has fields for every type, so they are ordinary
  // menu entries and there is no longer a "can carry but cannot edit" class.
  tapexplore: '👆 Tap to explore',
  flow:       '➡️ Journey / flow',
  startend:   '🎯 Starts in / ends in',
  fractionbars: '🧱 Fraction bars',
  guesssteps: '🔍 Guess the next step',
  tryit: '✏️ Try it (hints)',
  proportionlab: '📈 Proportion explorer',
  viewslab: '📐 Drawing explorer',
  calclab: '🧮 Calculator card',
  handson: '🛠️ Hands-on card',
  circuitlab: '⚡ Live circuit card',
  colourlab: '🎨 Live colour card',
  musiclab: '🎵 Live music card (sound)',
}

export const STUDY_BLOCK_TYPES = Object.keys(STUDY_BLOCK_LABELS)

/** Display name for any block type. */
export function studyBlockLabel(type) {
  return STUDY_BLOCK_LABELS[type] || type
}

// ─── tiny text helpers ────────────────────────────────────────────────

/** HTML-escape a string for safe insertion. */
export function escapeHtml(s) {
  return (s == null ? '' : String(s))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Lightweight inline markup → safe HTML string: escapes first, then turns
 * **bold** and *italic* into <strong>/<em>. Used with dangerouslySetInnerHTML
 * (input is fully escaped before any tags are introduced, so it cannot inject).
 */
export function mdInline(s) {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+?)\*/g, '$1<em>$2</em>')
}

/** Strip bold/italic markers — used for read-aloud plain text. */
export function stripMd(s) {
  return (s || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1')
}

/** Split a textarea value into trimmed, non-empty lines. */
export function linesFrom(text) {
  return (text || '').split('\n').map(x => x.trim()).filter(Boolean)
}

// ─── [[keyword]] marks ────────────────────────────────────────────────

// Same expression the reader's tokenizeInline uses, so the editor and the
// learner agree on what counts as a marked word.
const KEYWORD_MARK_RE = /\[\[(.+?)\]\]/g

function walkStrings(value, fn) {
  if (typeof value === 'string') fn(value)
  else if (Array.isArray(value)) value.forEach(v => walkStrings(v, fn))
  else if (value && typeof value === 'object') Object.values(value).forEach(v => walkStrings(v, fn))
}

/**
 * Every distinct `[[word]]` a note marks as tappable, in first-seen order.
 * The glossary block itself is skipped — its entries are the DEFINITIONS,
 * and a word whose meaning happens to contain another `[[mark]]` is not a
 * second use of it.
 */
export function collectKeywordMarks(blocks) {
  const seen = new Map()
  for (const b of blocks || []) {
    if (!b || b.type === 'glossary') continue
    walkStrings(b, (s) => {
      for (const m of s.matchAll(KEYWORD_MARK_RE)) {
        const word = m[1].trim()
        const k = normalizeKeyword(word)
        if (word && !seen.has(k)) seen.set(k, word)
      }
    })
  }
  return [...seen.values()]
}

/**
 * The marked words that no glossary entry defines. A `[[word]]` with no
 * entry renders as a tappable chip that opens an empty sheet, so the editor
 * lists these and offers to add them.
 */
export function missingGlossaryWords(blocks) {
  const defined = new Set()
  for (const b of blocks || []) {
    if (b && b.type === 'glossary') {
      for (const e of b.entries || []) if (e && e.word) defined.add(normalizeKeyword(e.word))
    }
  }
  return collectKeywordMarks(blocks).filter(w => !defined.has(normalizeKeyword(w)))
}

// ─── block factory ────────────────────────────────────────────────────

/** A fresh block of the given type with sensible placeholder content. */
export function newStudyBlock(type) {
  switch (type) {
    case 'objectives': return { id: uid(), type, items: ['First objective', 'Second objective'] }
    case 'think':      return { id: uid(), type, lines: ['Ask a real-life question here.', 'What do you already know about this?'] }
    case 'keyterms':   return { id: uid(), type, rows: [{ term: 'Key word', def: 'Its meaning' }] }
    case 'heading':    return { id: uid(), type, level: 3, text: 'New heading' }
    case 'paragraph':  return { id: uid(), type, text: 'New paragraph. Use **bold** for key terms.' }
    case 'bullets':    return { id: uid(), type, items: ['Point one', 'Point two'] }
    case 'numbers':    return { id: uid(), type, items: ['Step one', 'Step two'] }
    case 'table':      return { id: uid(), type, headers: ['Column 1', 'Column 2'], rows: [{ cells: ['', ''] }] }
    case 'keyidea':    return { id: uid(), type, text: 'The one key idea of this section.' }
    case 'note':       return { id: uid(), type, lines: ['Important note.'] }
    case 'tip':        return { id: uid(), type, lines: ['A short study tip.'] }
    case 'picture':    return { id: uid(), type, caption: 'What the picture shows', lines: ['Describe the diagram here.'] }
    case 'image':      return { id: uid(), type, url: '', caption: '' }
    case 'quickcheck': return { id: uid(), type, q: 'Ask a question here.', a: 'Write the answer here.', level: '' }
    case 'exam':       return { id: uid(), type, q: 'State one …', a: 'A good exam answer …' }
    case 'mistake':    return { id: uid(), type, wrong: 'A common wrong answer.', correct: 'The correct answer.' }
    case 'summary':    return { id: uid(), type, items: ['Key point one', 'Key point two'] }
    case 'quiz':       return { id: uid(), type, quizId: '', quizTitle: '', questionCount: null }
    case 'keypoints':  return { id: uid(), type, items: ['The one thing to remember from this section'] }
    case 'glossary':   return { id: uid(), type, entries: [{ word: 'keyword', meaning: 'What it means', how: 'How to use it', examples: ['An example sentence.'] }] }
    case 'practice':   return { id: uid(), type, q: 'A fill-in question with a …… gap.', options: [{ text: 'right', correct: true }, { text: 'wrong', correct: false }], correctNote: '✓ Correct!' }
    case 'sectioncheck': return { id: uid(), type, label: 'SECTION CHECK', q: 'A question that proves the section landed.', options: [{ text: 'right', correct: true }, { text: 'wrong', correct: false }], remediation: { explain: 'Re-teach the idea in one or two sentences.', example: 'A worked example.', retryQ: 'Try a similar one: ……', retryOptions: [{ text: 'right', correct: true }, { text: 'wrong', correct: false }], retryHint: 'A hint if the retry also misses.' } }
    case 'labeldiagram': return { id: uid(), type, url: '', alt: '', instructions: 'Drag each word onto the right box — or tap a word, then tap a box.', items: [{ key: 'a', label: 'Part A', x: 0.2, y: 0.2 }, { key: 'b', label: 'Part B', x: 0.8, y: 0.6 }] }
    case 'fractionbars': return { id: uid(), type, title: '1/2', bars: [{ den: 2, shade: 1, label: 'One half', prompt: 'Drag along the bar to shade 1/2.', done: 'Well done! That is 1/2.' }], replaces: [] }
    case 'guesssteps': return { id: uid(), type, title: '', lead: '', steps: [{ ask: 'What is the first step?', options: [{ text: 'The right step', correct: true, hint: '' }, { text: 'A wrong step', correct: false, hint: 'Why this is not the next step.' }], show: 'What the step looks like, worked out.', yes: '' }], end: '', replaces: [] }
    case 'tryit': return { id: uid(), type, q: 'Your question', options: [{ text: 'Right answer', correct: true, hint: '' }, { text: 'Wrong answer', correct: false, hint: 'A hint for this mistake.' }], hints: [], hint: '', correctNote: '', replaces: [] }
    case 'proportionlab': return { id: uid(), type, mode: 'direct', title: '', lead: '', k: 12, x: { label: 'Packets', values: [1, 2, 3, 4, 5, 6] }, y: { label: 'Cost (K)', prefix: 'K ', money: true }, start: 1, say: '{x} packets cost K {y}.', graph: true, replaces: [] }
    case 'viewslab': return { id: uid(), type, mode: 'explore', solid: 'lblock', angle: 'first', title: '', lead: '', ask: '', options: [], correctNote: '', replaces: [] }
    case 'calclab': return { id: uid(), type, mode: 'use', look: 'computer', start: 'standard', title: '', lead: '', end: '', replaces: [] }
    case 'circuitlab': return { id: uid(), type, load: 'bulb', title: '', lead: '', end: '', asks: [{ q: 'Close the switch.', want: 'on', yes: '' }], replaces: [] }
    case 'colourlab': return { id: uid(), type, mode: 'wheel', base: 'blue', title: '', lead: '', end: '', asks: [{ q: 'Tap the colour that is opposite red.', want: 'green', yes: '' }], replaces: [] }
    case 'musiclab': return { id: uid(), type, mode: 'keys', clef: 'treble', labels: 'none', title: '', lead: '', end: '', asks: [{ q: 'Tap middle C.', want: 'C4', yes: '' }], tunes: [], replaces: [] }
    case 'handson': return { id: uid(), type, mode: 'order', title: '', lead: '', frames: [], groups: [], items: [], steps: ['First step', 'Second step', 'Third step'], url: '', alt: '', spots: [], asks: [], correctNote: '', replaces: [] }
    case 'tapexplore': return { id: uid(), type, prompt: 'Tap each part to find out what it does.', items: [{ key: 'part-1', name: 'Part one', url: '', role: 'What this part does.', parts: '' }, { key: 'part-2', name: 'Part two', url: '', role: 'What this part does.', parts: '' }] }
    case 'flow':       return { id: uid(), type, steps: [{ text: 'First step', note: '' }, { text: 'Second step', note: '' }] }
    case 'startend':   return { id: uid(), type, startLabel: 'STARTS IN', endLabel: 'ENDS IN', start: 'Where it starts', end: 'Where it ends' }
    default:           return { id: uid(), type: 'paragraph', text: '' }
  }
}

/** The default block set for a brand-new study note (recommended teaching order). */
export function blankStudyBlocks() {
  return [
    { id: uid(), type: 'objectives', items: ['First objective', 'Second objective'] },
    { id: uid(), type: 'think', lines: ['Ask a real-life question here.', 'What do you already know about this?'] },
    { id: uid(), type: 'keyterms', rows: [{ term: 'Key word', def: 'Its meaning' }] },
    { id: uid(), type: 'heading', level: 3, text: 'Main idea' },
    { id: uid(), type: 'paragraph', text: 'Write the explanation here. Use **bold** for key words.' },
    { id: uid(), type: 'quickcheck', q: 'Ask a quick question.', a: 'Give the answer.', level: 'Easy' },
    { id: uid(), type: 'mistake', wrong: 'A common wrong answer.', correct: 'The correct answer.' },
    { id: uid(), type: 'exam', q: 'State …', a: 'A good exam-style answer …' },
    { id: uid(), type: 'summary', items: ['Key point one', 'Key point two'] },
    { id: uid(), type: 'quiz', quizId: '', quizTitle: '', questionCount: null },
  ]
}

// ─── derived values ───────────────────────────────────────────────────

const WORDS_RE = /\s+/

function collectText(blocks, fn) {
  for (const b of blocks || []) {
    if (b.text) fn(b.text)
    if (b.items) b.items.forEach(fn)
    if (b.lines) b.lines.forEach(fn)
    if (b.rows) b.rows.forEach(r => {
      if (Array.isArray(r)) r.forEach(fn)                 // legacy [term, def]
      else if (r && typeof r === 'object') {
        if (r.term != null) fn(r.term)
        if (r.def != null) fn(r.def)
        if (Array.isArray(r.cells)) r.cells.forEach(fn)
      }
    })
    if (b.headers) b.headers.forEach(fn)
    if (b.q) fn(b.q)
    if (b.a) fn(b.a)
    if (b.wrong) fn(b.wrong)
    if (b.correct) fn(b.correct)
    if (b.caption) fn(b.caption)
  }
}

/** Up to ~160 chars of plain text from the first prose-ish block — for list cards. */
export function buildStudyExcerpt(blocks, maxLen = 160) {
  const first = (blocks || []).find(b =>
    (b.type === 'paragraph' && b.text) ||
    (b.type === 'keyidea' && b.text) ||
    (b.type === 'objectives' && b.items?.length) ||
    (b.type === 'think' && b.lines?.length),
  )
  let text = ''
  if (first) {
    if (first.text) text = first.text
    else if (first.items) text = first.items.join('. ')
    else if (first.lines) text = first.lines.join(' ')
  }
  text = stripMd(text).replace(WORDS_RE, ' ').trim()
  if (text.length <= maxLen) return text
  return text.slice(0, maxLen).trimEnd() + '…'
}

/** Estimated reading time in minutes (≈200 wpm, min 1). */
export function studyReadingTime(blocks) {
  let words = 0
  collectText(blocks, t => { words += String(t || '').trim().split(WORDS_RE).filter(Boolean).length })
  return Math.max(1, Math.round(words / 200))
}

/** Count the "major" sections — used for the reader progress label. */
export function studySectionCount(blocks) {
  const major = new Set(['heading', 'objectives', 'think', 'keyterms', 'summary', 'quickcheck', 'exam', 'mistake', 'quiz'])
  return Math.max(1, (blocks || []).filter(b => major.has(b.type)).length)
}

/** Flatten a study note into a single string for text-to-speech. */
export function studySpeechText(blocks, title = '') {
  const parts = [title]
  for (const b of blocks || []) {
    if (b.type === 'paragraph' || b.type === 'keyidea' || b.type === 'heading') parts.push(stripMd(b.text))
    else if (['objectives', 'bullets', 'numbers', 'summary'].includes(b.type)) parts.push((b.items || []).map(stripMd).join('. '))
    else if (['note', 'tip', 'think'].includes(b.type)) parts.push((b.lines || []).map(stripMd).join('. '))
    else if (b.type === 'keyterms') parts.push('Key words. ' + (b.rows || []).map(r => stripMd(r.term) + ': ' + stripMd(r.def || '')).join('. '))
    else if (b.type === 'quickcheck') parts.push('Quick check. ' + stripMd(b.q) + '. Answer: ' + stripMd(b.a))
    else if (b.type === 'exam') parts.push('Exam tip. Question: ' + stripMd(b.q) + '. Good answer: ' + stripMd(b.a))
    else if (b.type === 'mistake') parts.push('Common mistake. Wrong: ' + stripMd(b.wrong) + '. Correct: ' + stripMd(b.correct))
    else if (b.type === 'picture') parts.push('Picture. ' + stripMd(b.caption) + '. ' + (b.lines || []).map(stripMd).join('. '))
    else if (b.type === 'table') parts.push((b.rows || []).map(r => (r.cells || []).map(stripMd).join(', ')).join('. '))
    else if (b.type === 'keypoints') parts.push('Key points. ' + (b.items || []).map(stripMd).join('. '))
    else if (b.type === 'practice') parts.push('Your turn. ' + stripMd(b.q))
    else if (b.type === 'sectioncheck') parts.push('Section check. ' + stripMd(b.q))
    else if (b.type === 'labeldiagram') parts.push('Label the diagram. ' + stripMd(b.instructions || ''))
  }
  return parts.filter(Boolean).join('. ')
}

// ─── pictures made on the server ──────────────────────────────────────

/**
 * `blocks` with the pictures that are already in the STORED note filled in.
 * "Generate pictures" writes each picture's url straight onto the stored
 * note, so blocks held by an open editor can be behind it. Only a picture
 * block with no url takes one, from the stored block with the same id (or,
 * for blocks without ids, the same caption). Returns `blocks` itself when
 * there is nothing to add.
 */
export function withStoredPictures(blocks, stored) {
  const have = (Array.isArray(stored) ? stored : []).filter((b) => b?.type === 'picture' && b.url)
  if (!have.length || !Array.isArray(blocks)) return blocks
  let changed = false
  const next = blocks.map((b) => {
    if (b?.type !== 'picture' || b.url) return b
    const hit = have.find((s) => (b.id || s.id ? s.id === b.id : s.caption === b.caption))
    if (!hit) return b
    changed = true
    return { ...b, url: hit.url }
  })
  return changed ? next : blocks
}

// ─── size guard ───────────────────────────────────────────────────────

// Keep a study note safely under Firestore's ~1 MB per-document limit. The
// importer (Phase 2) and the admin editor both check this before writing so a
// book-length note fails with a friendly message instead of an opaque
// "document too large" Firestore error.
export const STUDY_BLOCKS_MAX_BYTES = 700 * 1024 // ~700 KB, margin under 1 MB

/** UTF-8 byte length of the serialized blocks. */
export function studyBlocksByteSize(blocks) {
  const json = JSON.stringify(blocks || [])
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(json).length
  return json.length
}

/** True when the blocks would serialize past the safe size cap. */
export function isStudyBlocksOverSize(blocks) {
  return studyBlocksByteSize(blocks) > STUDY_BLOCKS_MAX_BYTES
}
