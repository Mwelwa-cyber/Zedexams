/**
 * Re-import diff + merge for quiz sections.
 *
 * When a teacher re-uploads a corrected DOCX into an existing quiz, the
 * naive behaviour ("replace everything") obliterates every manual edit
 * they made after the first import (clearer wording, hand-typed answer
 * key, etc.). This module computes the diff between the editor's current
 * sections[] and the freshly-imported sections[] keyed by each
 * question's sourceQuestionNumber, then offers a merge that preserves
 * manual edits on questions that didn't change in the new file.
 *
 * Matching is OCCURRENCE-SCOPED: papers that restart numbering per
 * section legitimately contain two "Q1"s, so the Nth existing question
 * bearing a number pairs with the Nth incoming question bearing that
 * number — a bare number→section map would collapse to last-wins and
 * overwrite Section A with Section B's content.
 *
 * Answer preservation: scanned imports always arrive with a BLANK
 * correctAnswer (question papers print no key), so a blank incoming
 * answer/explanation is never treated as a change and never overwrites
 * the answer the teacher already set — otherwise the recommended
 * "re-import to catch missing questions" flow wiped the whole answer key.
 *
 * Passages are matched by content signature (title + first sub-question,
 * reusing documentQuizReconcile's sectionSignature): a matched passage
 * keeps the teacher's existing copy and gains only NEW child questions
 * (so a re-import can recover a missing comprehension question); an
 * unmatched passage appends.
 */

import { latexToReadableText, richTextToPlainText } from '../../../utils/quizRichText.js'
import { withContentRevision } from './contentRevision.js'
import { sectionSignature, matchScore } from '../../../services/quizImport/documentQuizReconcile.js'

const MATH_NODES = new Set(['math', 'inlineMath', 'mathBlock', 'mathInline'])

// An equation reads as its raw LaTeX from a Tiptap doc but as plain symbols
// from HTML. Spell it the HTML way, so the same equation compares as equal.
function withReadableMath(value) {
  let doc = value
  if (typeof value === 'string') {
    if (!/^\s*\{\s*"type"\s*:\s*"doc"/.test(value)) return value
    try { doc = JSON.parse(value) } catch { return value }
  }
  if (doc?.type !== 'doc') return value
  const walk = (node) => {
    if (MATH_NODES.has(node?.type)) {
      return { type: 'text', text: `${latexToReadableText(node.attrs?.latex || node.attrs?.['data-latex'] || '')} ` }
    }
    return Array.isArray(node?.content) ? { ...node, content: node.content.map(walk) } : node
  }
  return walk(doc)
}

/**
 * Normalise a value to a stable string we can compare across imports.
 * A question read back from Firestore is a Tiptap doc while the importer
 * writes HTML, so both are reduced to their words — comparing the shapes
 * flagged every question as changed. Whitespace is collapsed so trivial
 * paragraph reflow doesn't register as a change.
 */
function normaliseField(value) {
  if (value == null) return ''
  try {
    return richTextToPlainText(withReadableMath(value)).replace(/\s+/g, ' ').trim()
  } catch {
    return typeof value === 'object' ? '' : String(value).replace(/\s+/g, ' ').trim()
  }
}

// 'truefalse' (the importer) and 'tf' (what is saved) are one type.
function normaliseType(type) {
  return type === 'truefalse' ? 'tf' : String(type || 'mcq')
}

// sectionSignature reads strings only; give it the words of a Tiptap doc.
function signatureOf(section) {
  const plain = (question) => question && ({
    ...question,
    text: normaliseField(question.text),
    options: (Array.isArray(question.options) ? question.options : []).map(normaliseField),
  })
  if (section?.kind === 'passage') {
    const first = section.passage?.questions?.[0]
    return sectionSignature({ ...section, passage: { ...section.passage, questions: first ? [plain(first)] : [] } })
  }
  return sectionSignature({ ...section, question: plain(section?.question) })
}

// The letters that are underlined, raised or lowered, in either shape. Losing
// these to plain text would hide a real correction ("the underlined word", x2
// against x²).
function markedLetters(value) {
  const found = { u: '', sup: '', sub: '' }
  const tagOf = { underline: 'u', superscript: 'sup', subscript: 'sub' }
  let doc = value
  if (typeof value === 'string' && /^\s*\{\s*"type"\s*:\s*"doc"/.test(value)) {
    try { doc = JSON.parse(value) } catch { doc = value }
  }
  if (doc && typeof doc === 'object') {
    const walk = (node) => {
      if (typeof node?.text === 'string') {
        ;(node.marks || []).forEach((mark) => {
          const tag = tagOf[mark?.type]
          if (tag) found[tag] += node.text
        })
      }
      if (Array.isArray(node?.content)) node.content.forEach(walk)
    }
    walk(doc)
  } else if (typeof value === 'string') {
    for (const [, tag, inner] of value.matchAll(/<(u|sup|sub)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      // Collect the words between the tags and entities; only compared, never shown.
      for (const [, words] of inner.matchAll(/<[^>]+>|&[a-z]+;|([^<&]+|[<&])/gi)) {
        if (words) found[tag.toLowerCase()] += words
      }
    }
  }
  return Object.entries(found).map(([tag, text]) => `${tag}:${text.replace(/[^\p{L}\p{N}]+/gu, '')}`).join('|')
}

function richFieldChanged(before, after) {
  return normaliseField(before) !== normaliseField(after) || markedLetters(before) !== markedLetters(after)
}

function optionsEqual(a, b) {
  const left = Array.isArray(a) ? a.map(normaliseField) : []
  const right = Array.isArray(b) ? b.map(normaliseField) : []
  if (left.length !== right.length) return false
  return left.every((value, index) => value === right[index])
}

/**
 * True when the imported question differs from the existing one on any
 * field a teacher would care about. Runtime-only state (localId, _id,
 * imageUploading, etc.) is excluded.
 */
export function isQuestionChanged(existing, incoming) {
  if (!existing || !incoming) return Boolean(existing) !== Boolean(incoming)
  if (richFieldChanged(existing.text, incoming.text)) return true
  if (!optionsEqual(existing.options, incoming.options)) return true
  if ((incoming.options || []).some((option, index) => markedLetters(option) !== markedLetters(existing.options?.[index]))) return true
  // A BLANK incoming answer/explanation is not a change: scanned imports never
  // carry a key, so "teacher set '2', re-import brings ''" must not flag the
  // question as changed (that path used to wipe every set answer on merge).
  const incomingAnswer = String(incoming.correctAnswer ?? '')
  if (incomingAnswer !== '' && String(existing.correctAnswer ?? '') !== incomingAnswer) return true
  const incomingExplanation = normaliseField(incoming.explanation)
  if (incomingExplanation !== '' && normaliseField(existing.explanation) !== incomingExplanation) return true
  if (printsMarks(incoming) && (existing.marks || 1) !== incoming.marks) return true
  if (normaliseField(existing.diagramText) !== normaliseField(incoming.diagramText)) return true
  if (richFieldChanged(existing.sharedInstruction, incoming.sharedInstruction)) return true
  if (normaliseType(existing.type) !== normaliseType(incoming.type)) return true
  return false
}

// The importer gives 1 mark when the paper prints none, so 1 says nothing: it
// is not a change, and it never replaces marks the teacher set.
function printsMarks(question) {
  return Number(question?.marks) > 1
}

function sourceNumber(section) {
  if (!section || section.kind === 'passage') return null
  const raw = section.question?.sourceQuestionNumber
  if (raw === null || raw === undefined || raw === '') return null
  return String(raw)
}

// How alike two questions must be to be called the same one when there is no
// printed number to go on.
const UNNUMBERED_MATCH_THRESHOLD = 0.6

/**
 * Pair existing↔incoming standalone sections by printed number, using content
 * similarity to resolve duplicates correctly.
 *
 * The common case is a unique number: one existing, one incoming → a direct
 * pair. Papers that restart numbering per section carry the SAME printed
 * number more than once (Section A Q1 and Section B Q1). Pairing those by array
 * POSITION is wrong whenever the two imports don't contain the same duplicates
 * in the same order — e.g. the first import missed Section A Q1 but kept
 * Section B Q1, then a re-import brings both: position pairing would merge
 * Section B's saved answer onto Section A's text. So for a duplicated number we
 * pair by CONTENT similarity (stem + options), best match first, and only when
 * there's a real match — leftovers become genuine adds / removes rather than
 * being stamped onto unrelated questions.
 *
 * A question with NO printed number (typed by hand, or a paper the importer
 * could not number) pairs by content alone, and only on a close match. Left
 * unpaired it is an add or a remove like any other: it used to be in neither
 * list, so a merge dropped it from the import without a word.
 *
 * Returns { pairs: Map(existingSection → incomingSection), added: [], removed: [] }.
 * `pairs` is keyed by the existing section object so callers can walk existing
 * in its own order and look up each one's incoming match.
 */
function pairStandalonesByNumber(existing = [], incoming = []) {
  const unnumbered = (sections) => sections.filter((section) => (
    section?.question && section.kind !== 'passage' && !sourceNumber(section)
  ))
  const groupByNumber = (sections) => {
    const map = new Map()
    sections.forEach((section) => {
      if (section?.kind === 'passage') return
      const num = sourceNumber(section)
      if (!num) return
      if (!map.has(num)) map.set(num, [])
      map.get(num).push(section)
    })
    return map
  }
  const existingByNumber = groupByNumber(existing)
  const incomingByNumber = groupByNumber(incoming)

  const pairs = new Map()
  const added = []
  const removed = []

  // Greedy, best match first; whatever is left over is a remove or an add.
  function pairByContent(exs, ins, accepts) {
    const inSigs = ins.map(signatureOf)
    const candidates = []
    exs.forEach((e, ei) => {
      const eSig = signatureOf(e)
      ins.forEach((n, ni) => {
        const score = matchScore(eSig, inSigs[ni])
        if (accepts(score, e, n)) candidates.push({ ei, ni, score })
      })
    })
    candidates.sort((a, b) => b.score - a.score)
    const usedEx = new Set()
    const usedIn = new Set()
    candidates.forEach(({ ei, ni }) => {
      if (usedEx.has(ei) || usedIn.has(ni)) return
      usedEx.add(ei)
      usedIn.add(ni)
      pairs.set(exs[ei], ins[ni])
    })
    exs.forEach((e, ei) => { if (!usedEx.has(ei)) removed.push(e) })
    ins.forEach((n, ni) => { if (!usedIn.has(ni)) added.push(n) })
  }

  const allNumbers = new Set([...existingByNumber.keys(), ...incomingByNumber.keys()])
  allNumbers.forEach((num) => {
    const exs = existingByNumber.get(num) || []
    const ins = incomingByNumber.get(num) || []

    // Fast path — a unique number: direct pair / add / remove.
    if (exs.length <= 1 && ins.length <= 1) {
      if (exs.length && ins.length) pairs.set(exs[0], ins[0])
      else if (ins.length) added.push(ins[0])
      else removed.push(exs[0])
      return
    }

    // Duplicated number → greedily pair by content similarity, best first.
    pairByContent(exs, ins, (score) => score > 0)
  })

  // Questions without a number on at least one side: content decides.
  const leftoverExisting = removed.splice(0)
  const leftoverIncoming = added.splice(0)
  pairByContent(
    [...leftoverExisting, ...unnumbered(existing)],
    [...leftoverIncoming, ...unnumbered(incoming)],
    (score, e, n) => score >= UNNUMBERED_MATCH_THRESHOLD && !(sourceNumber(e) && sourceNumber(n)),
  )

  // Back to paper order, so what is appended and listed reads naturally.
  const inOrder = (list, order) => {
    const wanted = new Set(list)
    return order.filter((section) => wanted.has(section))
  }
  return { pairs, added: inOrder(added, incoming), removed: inOrder(removed, existing) }
}

// Carry a teacher's existing MCQ answer onto the re-imported question SAFELY.
// MCQ answers are stored as an option INDEX, so if the re-import changed the
// option text or order, blindly copying the old index would mark a different
// choice correct. So: unchanged options → keep the index; options changed but
// the correct option's TEXT still exists → remap to its new index; the correct
// option is gone → clear the answer and flag it for review rather than leave a
// silently-wrong one. Non-index answers (short-answer/essay/fill store a
// string) have no options to shift, so they carry over as-is. Returns the
// patch to apply to the merged question ({ correctAnswer, requiresReview?,
// reviewNote? }). Pure + exported for tests.
export function remapPreservedAnswer(existing = {}, incoming = {}) {
  const answer = existing.correctAnswer
  // String answer (written-response types) — options don't apply.
  if (!Number.isInteger(answer)) return { correctAnswer: answer }
  const existingOpts = Array.isArray(existing.options) ? existing.options : []
  const incomingOpts = Array.isArray(incoming.options) ? incoming.options : []
  // Options unchanged → the stored index still points at the same option.
  if (optionsEqual(existingOpts, incomingOpts)) return { correctAnswer: answer }
  // Options changed → follow the correct option by its TEXT to its new slot.
  const correctText = normaliseField(existingOpts[answer])
  if (correctText) {
    const newIndex = incomingOpts.findIndex((opt) => normaliseField(opt) === correctText)
    if (newIndex >= 0) return { correctAnswer: newIndex }
  }
  // The correct option no longer exists — don't guess. Clear + flag.
  return {
    correctAnswer: '',
    requiresReview: true,
    reviewNote: 'Options changed on re-import and the saved answer no longer matched an option — please set the correct answer.',
  }
}

function isBlankField(value) {
  return value == null || value === '' || (Array.isArray(value) && value.length === 0)
}

function hasFigure(question) {
  return !isBlankField(question?.imageUrl) || !isBlankField(question?.imageAssetId) ||
    Boolean(question?.imageDiagram) || !isBlankField(question?.images)
}

// The figure travels as one group: its picture, description, size and place.
const FIGURE_FIELDS = [
  'imageUrl', 'imageAssetId', 'imageAlt', 'imageWidth', 'imagePosition',
  'imageDiagram', 'images', 'figureMeta', 'diagramLabels', 'diagramMode',
]
// What a person sets in the editor and an imported paper does not print.
const EDITOR_FIELDS = [
  'topic', 'subtopic', 'competency', 'specificOutcome', 'curriculum',
  'difficulty', 'bloom', 'subtype', 'sourceBankId', 'tickPage',
]

function pickDefined(source, fields) {
  const out = {}
  fields.forEach((field) => { if (source[field] !== undefined) out[field] = source[field] })
  return out
}

// Option pictures follow their option: by position while the options read the
// same, else by the option's words.
function keptOptionMedia(existing, incoming) {
  const saved = Array.isArray(existing.optionMedia) ? existing.optionMedia : []
  if (!saved.some(Boolean)) return null
  const options = Array.isArray(incoming.options) ? incoming.options : []
  const before = Array.isArray(existing.options) ? existing.options : []
  const own = Array.isArray(incoming.optionMedia) ? incoming.optionMedia : []
  const samePlaces = optionsEqual(before, options)
  return options.map((option, index) => {
    if (own[index]) return own[index]
    if (samePlaces) return saved[index] ?? null
    const words = normaliseField(option)
    const from = words ? before.findIndex((candidate) => normaliseField(candidate) === words) : -1
    return from >= 0 ? (saved[from] ?? null) : null
  })
}

// Everything on the existing question that the new file says nothing about.
function keptFields(existing, incoming) {
  const kept = {}
  EDITOR_FIELDS.forEach((field) => {
    if (isBlankField(incoming[field]) && !isBlankField(existing[field])) kept[field] = existing[field]
  })
  if (hasFigure(existing) && !hasFigure(incoming)) Object.assign(kept, pickDefined(existing, FIGURE_FIELDS))
  const optionMedia = keptOptionMedia(existing, incoming)
  if (optionMedia) kept.optionMedia = optionMedia
  if (!printsMarks(incoming) && printsMarks(existing)) kept.marks = existing.marks
  if (existing.locked) kept.locked = true
  if (existing.teacherEdited) kept.teacherEdited = true
  return kept
}

// A matched question whose wording did not change is left alone, except for
// pictures the new file has and the quiz does not. Returns `existing` itself
// when there are none.
function withNewFigure(existing, incoming) {
  if (existing?.tickPage) return existing
  const patch = !hasFigure(existing) && hasFigure(incoming) ? pickDefined(incoming, FIGURE_FIELDS) : {}
  const hasOptionPictures = (question) => Array.isArray(question?.optionMedia) && question.optionMedia.some(Boolean)
  if (!hasOptionPictures(existing) && hasOptionPictures(incoming)) patch.optionMedia = incoming.optionMedia
  return Object.keys(patch).length ? { ...existing, ...patch } : existing
}

// Blank-answer preservation for the merge: take the incoming question's
// content, but keep the existing answer/explanation when the incoming one is
// blank (scanned re-imports never carry a key — replacing would wipe the
// teacher's completed answer key). The answer is remapped, not blindly copied,
// so a changed option list can't silently mark the wrong choice correct.
function mergeQuestionPreservingAnswers(existingQuestion, incomingQuestion) {
  const incoming = incomingQuestion || {}
  const existing = existingQuestion || {}
  const next = { ...incoming, ...keptFields(existing, incoming) }
  // A tick-on-the-paper question's options ARE the letters under its rings, so
  // its options, type and answer stay together.
  if (next.tickPage && next.tickPage === existing.tickPage) {
    next.type = existing.type
    next.options = existing.options
    next.correctAnswer = existing.correctAnswer
    if (normaliseField(incoming.explanation) === '') next.explanation = existing.explanation
    return next
  }
  if (String(incoming.correctAnswer ?? '') === '' && String(existing.correctAnswer ?? '') !== '') {
    const mapped = remapPreservedAnswer(existing, incoming)
    next.correctAnswer = mapped.correctAnswer
    if (mapped.requiresReview) next.requiresReview = true
    if (mapped.reviewNote) {
      next.reviewNotes = [...new Set([...(Array.isArray(next.reviewNotes) ? next.reviewNotes : []), mapped.reviewNote])]
    }
  }
  if (normaliseField(incoming.explanation) === '' && normaliseField(existing.explanation) !== '') {
    next.explanation = existing.explanation
  }
  return next
}

// Key a passage child question for the union step: printed number when known,
// else its normalised stem.
function passageChildKey(question) {
  const n = Number(question?.sourceQuestionNumber)
  if (Number.isInteger(n) && n > 0) return `#${n}`
  return normaliseField(question?.text).toLowerCase()
}

// Two passages are the same printed passage when their content signatures
// match exactly or closely (OCR drift re-reads a title slightly differently).
const PASSAGE_MATCH_THRESHOLD = 0.6
function passagesMatch(sigA, sigB) {
  if (!sigA || !sigB) return false
  return sigA === sigB || matchScore(sigA, sigB) >= PASSAGE_MATCH_THRESHOLD
}

/**
 * Merge an incoming passage's child questions into the existing passage:
 *   - a child the existing passage already has (matched by printed number,
 *     else stem) is UPDATED to the re-imported content — so a re-import that
 *     corrects a comprehension question's OCR text/options is applied — while
 *     preserving the teacher's identity fields and answer (remapped, never
 *     blindly copied, exactly like standalone questions);
 *   - a genuinely NEW child (a question the first import missed and a re-import
 *     recovered) is appended at the end.
 * Returns the existing section untouched when nothing changed or was added.
 */
function unionPassageChildren(existingSection, incomingSection) {
  const existingQuestions = existingSection.passage?.questions || []
  const incomingQuestions = incomingSection.passage?.questions || []
  let replaced = false
  const incomingByKey = new Map()
  incomingQuestions.forEach((q) => {
    const key = passageChildKey(q)
    if (key && !incomingByKey.has(key)) incomingByKey.set(key, q)
  })

  let changed = false
  const updated = existingQuestions.map((existingChild) => {
    const key = passageChildKey(existingChild)
    const incomingChild = key ? incomingByKey.get(key) : null
    if (!incomingChild) return existingChild
    if (!isQuestionChanged(existingChild, incomingChild)) {
      const child = withNewFigure(existingChild, incomingChild)
      if (child !== existingChild) changed = true
      return child
    }
    changed = true
    replaced = true
    // Take the re-imported content, keep the child's identity + a safely
    // remapped answer (same rules as the standalone merge below).
    return {
      ...mergeQuestionPreservingAnswers(existingChild, incomingChild),
      _id: existingChild._id,
      localId: existingChild.localId,
      partId: existingChild.partId ?? incomingChild.partId ?? null,
      topic: existingChild.topic || incomingChild.topic || '',
    }
  })

  const have = new Set(existingQuestions.map(passageChildKey).filter(Boolean))
  const additions = incomingQuestions.filter((q) => {
    const key = passageChildKey(q)
    return key && !have.has(key)
  })

  if (!changed && !additions.length) return existingSection
  const next = {
    ...existingSection,
    passage: {
      ...existingSection.passage,
      questions: [...updated, ...additions],
    },
  }
  return replaced ? withContentRevision(next) : next
}

/**
 * Compute the diff between two sets of quiz sections, matching standalone
 * questions by sourceQuestionNumber. Comprehension passages flow through
 * as a separate bucket so callers can preserve them verbatim.
 *
 * Returns:
 *   added     — sections in `incoming` with no match in `existing`
 *   changed   — { sourceQuestionNumber, before, after } for matched
 *               sections that differ on any compared field
 *   unchanged — sections that matched and are identical
 *   removed   — sections in `existing` with no match in `incoming`
 *   existingPassages / incomingPassages — passage sections preserved
 *                                          unchanged for the merge step
 */
export function diffImportedSections(existing = [], incoming = []) {
  const existingPassages = existing.filter((s) => s?.kind === 'passage')
  const incomingPassages = incoming.filter((s) => s?.kind === 'passage')
  const { pairs, added: addedSections, removed } = pairStandalonesByNumber(existing, incoming)

  const added = [...addedSections]
  const changed = []
  const unchanged = []

  // Walk existing in order so matched rows read naturally in the diff UI.
  existing.forEach((existingSection) => {
    if (existingSection?.kind === 'passage') return
    const incomingSection = pairs.get(existingSection)
    if (!incomingSection) return // in `removed`
    // A picture the quiz was missing counts: the merge adds it.
    if (isQuestionChanged(existingSection.question, incomingSection.question) ||
        withNewFigure(existingSection.question, incomingSection.question) !== existingSection.question) {
      changed.push({
        sourceQuestionNumber: sourceNumber(existingSection),
        before: existingSection,
        after: incomingSection,
      })
    } else {
      unchanged.push(existingSection)
    }
  })

  return {
    added,
    changed,
    unchanged,
    removed,
    existingPassages,
    incomingPassages,
  }
}

/**
 * Merge existing sections with the incoming import, keyed by
 * sourceQuestionNumber. Behaviour:
 *
 *   - Matched & unchanged    → keep the existing record (with its
 *                              _id / localId / manual edits intact)
 *   - Matched & changed      → replace WITH the incoming question text /
 *                              options / etc., but keep the existing
 *                              _id / localId / partId so the Firestore
 *                              record updates in place rather than
 *                              creating a new doc and deleting the old
 *   - In existing only       → keep verbatim (the teacher's manual
 *                              addition that the new docx doesn't carry)
 *   - In incoming only       → append at the end
 *   - Passages               → existing passages kept as-is; incoming
 *                              passages appended after them
 *
 * This is the "Update matched + add new" path the modal exposes.
 * "Replace all" goes through the existing replace flow, not this helper.
 */
export function mergeImportedSections(existing = [], incoming = []) {
  // Content-aware standalone pairing (handles duplicate numbers correctly).
  const { pairs, added: addedStandalones } = pairStandalonesByNumber(existing, incoming)
  // Incoming passages, with signatures, so an existing passage can claim its
  // re-imported counterpart (each incoming passage matches at most once).
  const incomingPassageInfo = incoming
    .filter((section) => section?.kind === 'passage')
    .map((section) => ({ section, signature: signatureOf(section), used: false }))

  const merged = []

  // Walk existing in its current order so any reordering the teacher
  // applied is preserved on top of the merge.
  existing.forEach((section) => {
    if (section?.kind === 'passage') {
      // A re-imported copy of this passage? Keep the teacher's copy and union
      // in the re-imported children (updating changed ones, appending new
      // ones) — never append the whole passage again (that doubled every one).
      const signature = signatureOf(section)
      const match = signature
        ? incomingPassageInfo.find((p) => !p.used && passagesMatch(p.signature, signature))
        : null
      if (match) {
        match.used = true
        merged.push(unionPassageChildren(section, match.section))
      } else {
        merged.push(section)
      }
      return
    }
    const incomingSection = pairs.get(section)
    if (incomingSection && !isQuestionChanged(section.question, incomingSection.question)) {
      const question = withNewFigure(section.question, incomingSection.question)
      merged.push(question === section.question ? section : { ...section, question })
    } else if (incomingSection) {
      // Take the incoming content but preserve identity fields so the
      // Firestore record updates in place. The teacher's manual fields
      // that the importer doesn't set (topic, partId) carry over, and a
      // blank incoming answer/explanation never overwrites a set one.
      merged.push(withContentRevision({
        ...incomingSection,
        id: section.id,
        contentRevision: section.contentRevision,
        question: {
          ...mergeQuestionPreservingAnswers(section.question, incomingSection.question),
          _id: section.question?._id,
          localId: section.question?.localId,
          partId: section.question?.partId ?? incomingSection.question?.partId ?? null,
          topic: section.question?.topic || incomingSection.question?.topic || '',
        },
      }))
    } else {
      merged.push(section)
    }
  })

  // Append incoming-only standalones (in incoming order) and genuinely NEW
  // passages (ones no existing passage claimed above).
  const addedSet = new Set(addedStandalones)
  incoming.forEach((section) => {
    if (section?.kind === 'passage') {
      const info = incomingPassageInfo.find((p) => p.section === section)
      if (info && !info.used) merged.push(section)
      return
    }
    if (addedSet.has(section)) merged.push(section)
  })

  return merged
}
