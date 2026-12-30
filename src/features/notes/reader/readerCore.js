/**
 * readerCore — pure logic for the prototype-v3 note reader engine.
 * No React, no Firestore, no DOM: everything here runs under plain
 * `node` (scripts/test-note-reader-core.mjs).
 *
 * The engine renders `noteFormat: 'study'` blocks (lib/studySchema.js).
 * A study note is routed into the new reader when it carries any of the
 * interactive reader block types — that per-note gate is what lets the
 * pipeline retire old notes subject-by-subject, never in one sweep.
 */

// Block types that only exist in the reader engine's vocabulary.
// `tapexplore`, `flow` and `startend` joined when the Digestive System
// note was authored to the mockup's depth. They belong here for the same
// reason the others do: a note carrying one could not have come from the
// old flat authoring path, so its presence is proof the note is a reader
// note. All three are CONTENT rather than practice, so mode visibility
// leaves them in both Learn and Revise.
export const READER_BLOCK_TYPES = [
  'keypoints', 'glossary', 'practice', 'sectioncheck', 'labeldiagram',
  'tapexplore', 'flow', 'startend',
  // The interactive maths blocks (Grade 7 fractions): drag-to-shade fraction
  // bars, guess-the-next-step worked examples and try-it questions.
  'fractionbars', 'guesssteps', 'tryit',
  // The proportion explorer (Grade 7 Unit 4): slider, table and graph.
  'proportionlab',
  // The drawing explorer (Grade 7 Technology Studies 7.1): views and projection.
  'viewslab',
  // The calculator that works (Grade 7 Technology Studies 7.3).
  'calclab',
  // Hands-on cards (Construction): steps in pictures, sorting, ordering, tap the place.
  'handson',
  // The live circuit (Grade 7 Technology Studies 7.4 Energy): tap the switch, the current flows.
  'circuitlab',
  // The live colour card (Grade 7 Expressive Arts 1.x): the wheel, mixing paint, tints and shades.
  'colourlab',
  // The live music card, with sound (Grade 7 Expressive Arts 3.x): keys, staff, tunes and claps.
  'musiclab',
]

/** True when a study note should render through the new ReaderEngine. */
export function isReaderNote(blocks) {
  return Array.isArray(blocks) && blocks.some((b) => b && READER_BLOCK_TYPES.includes(b.type))
}

/**
 * Mode placement (Learn / Revise) — "one content source, two views".
 *
 * There is exactly ONE authored note. Learn and Revise are two doorways
 * into it, so a block is never re-authored per mode: the mode only
 * decides WHERE the block lands on the page.
 *
 * Four placements:
 *   'top'      — hoisted above the note body (Revise's key-points card).
 *   'main'     — in the note body, in authored order.
 *   'practice' — folded into Revise's closed "Practice these later"
 *                accordion. Collapsed, NOT deleted: the exercises are
 *                still the same blocks, one tap away.
 *   'hidden'   — not rendered in this mode at all.
 *
 * Learn hides the key-points block (it is the revise summary, and
 * handing it over first would give away the pass the learner is about
 * to make). Revise hoists it instead, hides the end-of-topic quiz and
 * the label-diagram GAME (revision is not assessment), and collapses
 * the practice surfaces. Everything else — paragraphs, tips, examples,
 * tap-to-explore cards, tap-to-reveal cards — reads in both.
 */
export const PLACEMENT = Object.freeze({
  TOP: 'top', MAIN: 'main', PRACTICE: 'practice', HIDDEN: 'hidden',
})

const LEARN_HIDDEN = new Set(['keypoints'])
const REVISE_TOP = new Set(['keypoints'])
// The end-of-topic quiz is assessment and revision mode is not an
// assessment pass — and it LEAVES the note (`/quiz/:id`), which is the
// real reason it has no place in the middle of a revision read. The reader
// offers it on a card at the end of the page instead.
//
// `labeldiagram` used to be hidden here on the same "not assessment"
// reasoning, and that was wrong twice over. It is a PICTURE as much as a
// game: hiding the exercise threw away the labelled figure with it, and
// for a topic the syllabus examines as a labelled diagram, that figure is
// the single most revision-worthy thing on the page. It also cost nothing
// to leave in — unlike the quiz it never navigates away, so a learner who
// only wants to look at it just looks at it. In the Digestive System note
// it was the ONLY block in its section, so hiding it left "4 Label the
// diagram ✏️" as a heading with a gap under it.
const REVISE_HIDDEN = new Set(['quiz'])
// "Practice these later" — collapsed behind a closed accordion.
const REVISE_PRACTICE = new Set(['practice', 'sectioncheck', 'tryit'])

/** Where a block of `type` lands in `mode`. */
export function blockPlacement(type, mode) {
  if (mode === 'revise') {
    if (REVISE_TOP.has(type)) return PLACEMENT.TOP
    if (REVISE_HIDDEN.has(type)) return PLACEMENT.HIDDEN
    if (REVISE_PRACTICE.has(type)) return PLACEMENT.PRACTICE
    return PLACEMENT.MAIN
  }
  return LEARN_HIDDEN.has(type) ? PLACEMENT.HIDDEN : PLACEMENT.MAIN
}

/**
 * True when the block reads as part of the note body in `mode` — i.e.
 * it is on the page without being unfolded first. `reviseMinutes` is
 * counted over exactly these, so the hub's "2 min revise" stays the
 * honest cost of the revision pass rather than of the whole note.
 */
export function blockVisibleInMode(type, mode) {
  const p = blockPlacement(type, mode)
  return p === PLACEMENT.MAIN || p === PLACEMENT.TOP
}

/**
 * The whole render plan for one note in one mode, in a single pure pass:
 * the hoisted blocks, the body, the collapsed practice set, and the
 * Learn-mode reveal steps.
 *
 * Section numbers are assigned over the AUTHORED order of level-2
 * headings, not over what a mode happens to render, so section 3 is
 * section 3 in both doorways.
 *
 * Returns `{ top, main, practice, maxStep }`, each list holding
 * `{ block, index, step, sectionNumber }` entries.
 */
export function planNoteView(blocks, mode = 'learn') {
  const list = Array.isArray(blocks) ? blocks : []
  const { steps, maxStep } = assignRevealSteps(list)
  const replaced = replacedBlockIds(list)
  const top = []
  const main = []
  const practice = []
  let section = 0

  list.forEach((block, index) => {
    if (!block) return
    if (block.type === 'heading' && (block.level ?? 2) === 2) section += 1
    if (block.id && replaced.has(block.id)) return
    const entry = {
      block,
      index,
      step: steps[index] ?? 0,
      sectionNumber:
        block.type === 'heading' && (block.level ?? 2) === 2 ? section : null,
    }
    switch (blockPlacement(block.type, mode)) {
      case PLACEMENT.TOP: top.push(entry); break
      case PLACEMENT.MAIN: main.push(entry); break
      case PLACEMENT.PRACTICE: practice.push(entry); break
      default: break // hidden
    }
  })

  return { top, main: dropEmptySections(main), practice, maxStep }
}

/**
 * Ids of the blocks that a newer interactive block stands in for.
 *
 * An interactive maths block (`fractionbars`, `guesssteps`, `tryit`) may
 * name, in `replaces`, the older blocks it does the job of: the flow recipe
 * a guess-the-step example walks through, the practice card a try-it asks
 * again with hints. The note keeps both, so an app that does not know the
 * new type (it is dropped by coerceStudyBlocks there) still shows the older
 * blocks; a reader that does know it shows the new block alone, rather than
 * the same recipe twice. Headings are never hidden this way, so section
 * numbers and saved reading progress are the same in both.
 */
export function replacedBlockIds(blocks) {
  const out = new Set()
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || !Array.isArray(b.replaces)) continue
    for (const id of b.replaces) if (typeof id === 'string' && id) out.add(id)
  }
  // A heading carries the section structure; never let a replacement remove one.
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b && b.type === 'heading' && b.id) out.delete(b.id)
  }
  return out
}

/**
 * Drop a section heading that this mode left with nothing under it.
 *
 * A mode hides block TYPES, not sections, so a section whose only content
 * is a hidden type keeps its heading and loses its body — the learner gets
 * a numbered heading followed by the next heading. That is what "4 Label
 * the diagram ✏️" was: one `labeldiagram` block, hidden in Revise, so the
 * section rendered as a title and a gap.
 *
 * Section NUMBERS are deliberately not recompacted. They are assigned over
 * the authored order precisely so section 3 is section 3 in both doorways;
 * renumbering here would make the same heading a different number
 * depending on which door the learner came through, which is the thing
 * that rule exists to prevent. A gap in the sequence is the honest signal
 * that a section is not part of this pass.
 */
function dropEmptySections(entries) {
  const isSection = (e) => e.block.type === 'heading' && (e.block.level ?? 2) === 2
  return entries.filter((entry, i) => {
    if (!isSection(entry)) return true
    // Keep the heading only if something that is not itself a section
    // heading follows it before the next one.
    for (let j = i + 1; j < entries.length; j += 1) {
      if (isSection(entries[j])) return false
      return true
    }
    return false
  })
}

/**
 * Collect the keyword glossary from the blocks. Keys are normalised
 * (lower-cased, "…" spacing collapsed) so `[[Either … or]]` in a
 * paragraph finds the `either … or` entry.
 */
export function normalizeKeyword(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\s*…\s*/g, ' … ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildGlossary(blocks) {
  const map = new Map()
  for (const b of blocks || []) {
    if (!b || b.type !== 'glossary') continue
    for (const e of b.entries || []) {
      if (e && e.word) map.set(normalizeKeyword(e.word), e)
    }
  }
  return map
}

/**
 * Inline text → tokens. Supports the study notes' existing `**bold**`
 * plus the reader's `[[keyword]]` marks. Returns
 *   [{ t: 'text' | 'bold' | 'kw', v: string }]
 * Rendering stays in React (no innerHTML), so this needs no escaping.
 */
export function tokenizeInline(text) {
  const out = []
  const s = String(text ?? '')
  const re = /\*\*(.+?)\*\*|\[\[(.+?)\]\]/g
  let last = 0
  let m
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
    if (m[1] !== undefined) out.push({ t: 'bold', v: m[1] })
    else out.push({ t: 'kw', v: m[2] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
}

/**
 * Plain text → text and fraction pieces, so maths notes can show a
 * fraction as one number over another. Two shapes are read: `3/4` and the
 * mixed number `2 3/4` (whole number, ONE space, fraction). Nothing new is
 * authored: the note keeps writing `3/4`, so an older app that has no
 * stacked rendering still shows readable text. A slash with a digit or
 * another slash on either side (`1/2/2026`) is left alone.
 * Returns [{ t: 'text', v } | { t: 'frac', whole, num, den, v }].
 */
const FRACTION_RE = /(?<![\d/])(?:(\d+) )?(\d+)\/(\d+)(?![\d/])/g

export function splitFractions(text) {
  const out = []
  const s = String(text ?? '')
  let last = 0
  for (const m of s.matchAll(FRACTION_RE)) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
    out.push({ t: 'frac', whole: m[1] ?? '', num: m[2], den: m[3], v: m[0] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
}

/** How a screen reader should say one fraction piece. */
export function fractionSpeech({ whole, num, den }) {
  const frac = `${num} over ${den}`
  return whole ? `${whole} and ${frac}` : frac
}

/**
 * Give each keyword the letters written straight after it: `[[disease]]s`
 * is one word on the page. Adds `tail` to the keyword token and takes the
 * letters off the text that follows. The meaning is still looked up by `v`.
 */
export function joinWordEndings(tokens) {
  const out = []
  for (const tk of tokens || []) {
    const prev = out[out.length - 1]
    const tail = prev?.t === 'kw' && tk.t === 'text' ? /^\p{L}+/u.exec(tk.v)?.[0] : ''
    if (!tail) { out.push({ ...tk }); continue }
    prev.tail = tail
    if (tk.v.length > tail.length) out.push({ t: 'text', v: tk.v.slice(tail.length) })
  }
  return out
}

/**
 * Take a callout's own label off the front of its text, so a box headed
 * "Exam alert!" does not begin "Exam alert:" again. `labels` are plain
 * words; a colon or exclamation mark must follow.
 */
export function stripCalloutLabel(text, labels = []) {
  const s = String(text ?? '')
  const any = labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  if (!any) return s
  const cut = s.replace(new RegExp(`^\\s*(?:\\*\\*(?:${any})\\s*[:!]\\s*\\*\\*|(?:${any})\\s*[:!])\\s*`, 'i'), '')
  if (cut === s || !cut) return s
  return cut.charAt(0).toUpperCase() + cut.slice(1)
}

/** The boxes Puff stands beside: `says` when Puff asks or tells the learner to
 * do something (a speech bubble), else a plain box. */
const PUFF_BOXES = {
  tip: { says: true, act: 'key', icon: '💡' },
  think: { says: true, act: 'ponder', icon: '💭' },
  note: { says: false, act: 'remember', icon: '🧠' },
  exam: { says: false, act: 'remember', icon: '📌' },
}

/** What a box of Puff's says: `{ type, says, act, icon, lead, lines }`. Null for any other block. */
export function puffBox(block) {
  const kind = PUFF_BOXES[block?.type]
  if (!kind) return null
  const box = (lead, lines) => ({ type: block.type, ...kind, lead, lines })
  const lines = block.lines || []
  switch (block.type) {
    case 'tip': return box('Puff’s tip:', lines)
    case 'think': return box('Think first:', lines)
    case 'exam': return box('Exam alert!', [stripCalloutLabel(block.q, ['Exam alert']), block.a].filter(Boolean))
    default: {
      // A fact that opens with its own "Did you know?" is headed by that alone.
      const fact = /^\s*(?:\*\*Did you know\?\*\*|Did you know\?)\s*(?=\S)/i.exec(String(lines[0] ?? ''))
      if (fact) return box('Did you know?', [lines[0].slice(fact[0].length), ...lines.slice(1)])
      return box('Remember:', lines.map((l, i) => (i === 0 ? stripCalloutLabel(l, ['Note', 'Remember']) : l)))
    }
  }
}

/**
 * Put boxes of Puff's that stand next to each other into one group, so they can
 * share one Puff. Returns lists of the entries given, in order; everything else
 * is a list of one. `blockOf` finds the block in an entry.
 */
export function groupPuffBoxes(entries, blockOf = (e) => e) {
  const out = []
  let open = null
  for (const entry of entries || []) {
    const puffs = puffBox(blockOf(entry)) != null
    if (puffs && open) open.push(entry)
    else out.push([entry])
    open = puffs ? out[out.length - 1] : null
  }
  return out
}

/** Boxes of one group, side by side ones of the same kind joined: `{ says, boxes }`. */
export function puffParts(blocks) {
  const parts = []
  for (const box of (blocks || []).map(puffBox).filter(Boolean)) {
    const last = parts[parts.length - 1]
    if (last && last.says === box.says) last.boxes.push(box)
    else parts.push({ says: box.says, boxes: [box] })
  }
  return parts
}

/**
 * How the learner did on the questions they answered in this reading, from
 * `{ ok, step }` per question (first try only). Null when none was answered.
 * `missed` lists the sections with a question missed at first, in order.
 */
export function firstTryScore(answers) {
  const list = Object.values(answers || {}).filter(Boolean)
  if (list.length === 0) return null
  return {
    total: list.length,
    right: list.filter((a) => a.ok).length,
    missed: [...new Set(list.filter((a) => !a.ok && a.step > 0).map((a) => a.step))].sort((a, b) => a - b),
  }
}

/** Inline text with all marks stripped (for meta lines, aria labels). */
export function plainInline(text) {
  // A mark inside another mark (`**the [[ovary]]**`) is still a mark.
  return tokenizeInline(text).map((tk) => tk.v).join('').replace(/\*\*|\[\[|\]\]/g, '')
}

/**
 * Paced reveal (Learn mode). Sections break at level-2 headings: step 0
 * is everything before the first heading, each heading starts the next
 * step. Returns per-block step indices plus the total step count.
 */
export function assignRevealSteps(blocks) {
  let step = 0
  const steps = (blocks || []).map((b) => {
    if (b && b.type === 'heading' && (b.level ?? 2) === 2) step += 1
    return step
  })
  return { steps, maxStep: step }
}

/** Blocks visible at reveal step `shown` (revise mode shows everything). */
export function visibleAtStep(blocks, steps, shown) {
  return (blocks || []).filter((_, i) => (steps[i] ?? 0) <= shown)
}

/**
 * Reading time estimate — the prototype's "7 min read · 3 sections"
 * meta line, derived from real content (≈180 wpm plus a fixed cost per
 * interactive card) rather than invented.
 */
export function readerMeta(blocks) {
  let words = 0
  let interactive = 0
  let sections = 0
  for (const b of blocks || []) {
    if (!b) continue
    if (b.type === 'heading' && (b.level ?? 2) === 2) sections += 1
    if (['practice', 'sectioncheck', 'labeldiagram', 'quickcheck', 'fractionbars', 'guesssteps', 'tryit', 'proportionlab', 'viewslab', 'calclab', 'handson', 'circuitlab', 'colourlab', 'musiclab'].includes(b.type)) interactive += 1
    const texts = [b.text, b.q, b.caption, ...(b.items || []), ...(b.lines || [])]
    for (const t of texts) if (typeof t === 'string') words += t.split(/\s+/).filter(Boolean).length
  }
  const minutes = Math.max(1, Math.round(words / 180 + interactive * 0.5))
  return { minutes, sections: Math.max(sections, 1) }
}

/**
 * Revision time estimate — the Notes hub's "2 min revise" line (the v4
 * prototype's revision hub). Counted over the blocks Revise mode
 * actually shows (blockVisibleInMode), so it is the honest cost of the
 * key-points pass rather than a fraction of the full read.
 */
export function reviseMinutes(blocks) {
  let words = 0
  for (const b of blocks || []) {
    if (!b || !blockVisibleInMode(b.type, 'revise')) continue
    const texts = [b.text, b.q, b.caption, ...(b.items || []), ...(b.lines || [])]
    for (const t of texts) if (typeof t === 'string') words += t.split(/\s+/).filter(Boolean).length
  }
  return Math.max(1, Math.round(words / 180))
}

/**
 * Label-diagram scoring. `items` are the authored slots; `placed` maps
 * slot key → placed label. Only placed slots are judged (the prototype
 * reports "You got N of M. Fix the red boxes"). Matching is by label
 * text, since the bank chips ARE the labels.
 */
export function scoreLabelPlacement(items, placed) {
  let placedCount = 0
  let correct = 0
  const verdicts = {}
  for (const it of items || []) {
    const key = labelSlotKey(it)
    const label = placed?.[key]
    if (!label) continue
    placedCount += 1
    const ok = label === it.label
    verdicts[key] = ok
    if (ok) correct += 1
  }
  return {
    placed: placedCount,
    correct,
    total: (items || []).length,
    perfect: correct === (items || []).length,
    verdicts,
  }
}

const boxes = (n) => (n === 1 ? 'box' : 'boxes')

/**
 * The line under "Check answers", from a scoreLabelPlacement result. It names
 * only what is on the screen: red boxes when there are red ones, empty boxes
 * when there are empty ones.
 */
export function labelScoreLine(score) {
  const { placed = 0, correct = 0, total = 0, perfect = false } = score || {}
  if (total === 0) return ''
  if (perfect) return total === 1 ? '🎉 Perfect! You labelled it correctly.' : `🎉 Perfect! All ${total} labelled correctly.`
  if (placed === 0) return 'Put a word in a box first.'
  const red = placed - correct
  const empty = total - placed
  if (red === 0) {
    return `${correct} right so far. ${empty} ${boxes(empty)} ${empty === 1 ? 'is' : 'are'} still empty.`
  }
  const fix = `Fix the ${red === 1 ? '' : `${red} `}red ${boxes(red)}`
  const fill = empty > 0 ? ` and fill the ${empty === 1 ? '' : `${empty} `}empty ${empty === 1 ? 'one' : 'ones'}` : ''
  const lead = correct > 0 ? `You got ${correct} of ${total}. ` : ''
  return `${lead}${fix}${fill}.`
}

/** Stable slot key for a label item (authored key, else the label). */
export function labelSlotKey(item) {
  return (item && item.key) || (item && item.label) || ''
}

/** How far from a box's centre a tap still counts, in pixels. */
export const LABEL_TAP_REACH = 44

/**
 * The empty box nearest to a tap, or null when none is within reach.
 * `at` is the tap inside the picture ({ x, y } in pixels) with the picture's
 * drawn `width` and `height`; boxes are stored as 0 to 1 fractions of it.
 */
export function nearestEmptySlot(items, placed, { x, y, width, height } = {}, reach = LABEL_TAP_REACH) {
  if (!(width > 0) || !(height > 0)) return null
  let best = null
  let bestDistance = reach
  for (const it of items || []) {
    const key = labelSlotKey(it)
    if (!key || placed?.[key]) continue
    const d = Math.hypot(it.x * width - x, it.y * height - y)
    if (d <= bestDistance) { best = key; bestDistance = d }
  }
  return best
}

/**
 * The word bank order: alphabetical, NOT slot order — reading-order
 * chips would leak the answers (the same rule diagramProjections applies
 * to learner word banks).
 */
export function labelBankOrder(items) {
  return (items || [])
    .map((it) => it.label)
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
}

/** Scroll progress 0–100 for the top progress bar. */
export function scrollProgress(scrollY, maxScroll) {
  if (!Number.isFinite(scrollY) || !Number.isFinite(maxScroll) || maxScroll <= 0) return 0
  return Math.min(100, Math.max(0, (scrollY / maxScroll) * 100))
}

/**
 * The one string the Notes hub searches a note by: title + headings +
 * key points, lower-cased.
 *
 * Search has to reach INTO the note (the acceptance check is "find a
 * topic by a word in its key points, across subjects") without loading
 * every note's blocks on the hub. So the field is stamped on write
 * (lib/firestore.js) and this same function recomputes it on read for
 * notes authored before the field existed — one implementation, so a
 * stamped note and a recomputed one are searched identically.
 *
 * Deliberately NOT the full body text: it would be most of the note in
 * a Firestore field, and a match on a passing mention in paragraph
 * eleven is not why anyone searches a revision hub.
 */
export function buildNoteSearchText(note = {}, blocks = []) {
  const parts = [note.title, note.subject, note.topic]
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b) continue
    if (b.type === 'heading') parts.push(plainInline(b.text))
    else if (b.type === 'keypoints') for (const it of b.items || []) parts.push(plainInline(it))
    else if (b.type === 'keyidea') parts.push(plainInline(b.text))
  }
  return parts
    .filter((p) => typeof p === 'string' && p.trim())
    .join(' ')
    .toLowerCase()
    // plainInline unwraps one level of marks; a nested `**[[word]]**`
    // leaves its brackets behind, and a learner searching "conjunction"
    // types no brackets. Strip whatever survived.
    .replace(/[[\]*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The words the Notes hub finds a note by, beyond its title: every different
 * word in its headings, key points and key ideas, once each. A list of words,
 * not the sentences, so the server's notes list can carry it for a whole
 * grade. The server's copy is in functions/notesIndexHelpers.js, held to this
 * one by functions/notesIndex.test.js.
 */
export function noteSearchWords(blocks = []) {
  const words = buildNoteSearchText({}, blocks).split(/[^\p{L}\p{N}'’-]+/u)
  return [...new Set(words)].filter((w) => w.length > 2).join(' ')
}

/**
 * Does a note match the hub's search box? Every whitespace-separated
 * term must appear (AND), so "science digestion" narrows rather than
 * widening — the same rule the admin command palette uses.
 */
export function matchesNoteSearch(searchText, query) {
  const terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true
  const hay = String(searchText || '')
  return terms.every((t) => hay.includes(t))
}
