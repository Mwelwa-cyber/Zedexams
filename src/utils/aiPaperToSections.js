// Convert an AI-generated assessment (the JSON produced by the
// generateAssessment Cloud Function — header/sections/questions/marking
// guide, assessmentSchema v1.1) into Assessment Studio editor blocks:
// a parts[] entry per AI section and a standalone section per question,
// fully editable before saving. Pure module so the mapping rules are
// node-testable.

import {
  createPartGroup,
  createPassageSection,
  createStandaloneSection,
  serializeQuizSections,
} from './quizSections.js'
import {
  importMarkupToRichHtml,
  importMarkupToOptionHtml,
} from '../shared/utils/importRichText.js'
import { stimulusDescriptorFromQuestion, splitSubQuestions } from './stimulusQuestion.js'
import { normalizeBloomLevel } from '../shared/utils/bloomLevel.js'
import { normalizeFillStatements, normalizeWordBank } from './fillBlanks.js'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

/**
 * Map an AI question's `parts` array into the studio's `subParts` shape
 * ({ text, answer, marks, answerFormat }). Drops part-less / empty entries.
 * Labels are positional (the studio derives (a)(b)(c)), so any model label is
 * ignored.
 */
function partsToSubParts(parts) {
  if (!Array.isArray(parts)) return []
  return parts
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      // Both fields go through the converter. This is the leak §2 names: a
      // sub-part is where a maths paper puts "(a) Work out \\frac{3}{5} + …",
      // and taking the model's string raw delivered that markup to the teacher
      // as literal text. `hasImportMarkup` gates both converters, so a prose
      // sub-part is returned byte-identical.
      text: importMarkupToRichHtml(String(p.text ?? p.prompt ?? '').trim()),
      answer: importMarkupToOptionHtml(String(p.answer ?? p.correctAnswer ?? '').trim()),
      marks: Number.isFinite(Number(p.marks)) && Number(p.marks) >= 0 ? Math.round(Number(p.marks)) : 1,
      answerFormat: ['inline', 'lines', 'none'].includes(p.answerFormat) ? p.answerFormat : 'inline',
    }))
    .filter((p) => p.text)
    .slice(0, 12)
}

/**
 * A stimulus sub-question, with its maths markup converted.
 *
 * `stimulusDescriptorFromQuestion` splits a crammed "(a)… (b)…" prompt into
 * separate questions, and it does that on the raw model text — so each piece
 * still carries `\\frac{…}` and friends when it comes back.
 */
function convertStimulusQuestion(sq) {
  if (!sq || typeof sq !== 'object') return sq
  const out = { ...sq }
  if (typeof sq.text === 'string') out.text = importMarkupToRichHtml(sq.text)
  if (typeof sq.correctAnswer === 'string') {
    out.correctAnswer = importMarkupToOptionHtml(sq.correctAnswer)
  }
  if (Array.isArray(sq.options)) out.options = sq.options.map(importMarkupToOptionHtml)
  if (Array.isArray(sq.subParts)) {
    out.subParts = sq.subParts.map((p) => ({
      ...p, text: importMarkupToRichHtml(p.text), answer: importMarkupToOptionHtml(p.answer),
    }))
  }
  return out
}

/**
 * One answer per lettered part, or null when they cannot be told apart.
 * The model gives them as `parts`, or crammed into one string the way it
 * crammed the question ("(a) Lungs (b) Gas exchange").
 */
function answersByPart(q, labels) {
  // Raw strings: the caller converts the maths markup once, with the question.
  const parts = (Array.isArray(q?.parts) ? q.parts : [])
    .map((p) => String(p?.answer ?? p?.correctAnswer ?? '').trim())
  if (parts.length === labels.length && parts.some(Boolean)) return parts
  const split = splitSubQuestions(q?.answer)
  if (!split) return null
  const byLabel = new Map(split.parts.map((p) => [String(p.label).toLowerCase(), p.text]))
  // "Any fair test. (b) …" starts with the first answer and never writes "(a)".
  if (split.stem && !byLabel.has(String(labels[0]).toLowerCase())) {
    byLabel.set(String(labels[0]).toLowerCase(), split.stem)
  }
  const answers = labels.map((label) => byLabel.get(String(label).toLowerCase()) || '')
  return answers.some(Boolean) ? answers : null
}

/**
 * Carry onto split-out stimulus questions what the splitter never sees: the
 * model answers, the marking guide, the syllabus tags and the brief of the
 * picture to draw. Anything that cannot be placed is left as a review note, so
 * the teacher is told instead of finding an empty marking key.
 * Returns { questions, imageAlt, warnings }.
 */
function carryStimulusDetails(q, stimulusQuestions) {
  const labels = (splitSubQuestions(q.prompt)?.parts || []).map((p) => p.label)
  const answers = labels.length === stimulusQuestions.length ? answersByPart(q, labels) : null
  const { overrides } = mapAiQuestion(q)
  const tags = {}
  for (const key of ['topic', 'bloom', 'activityType', 'difficulty', 'learningOutcome']) {
    if (overrides[key] !== undefined) tags[key] = overrides[key]
  }

  const questions = stimulusQuestions.map((sq, i) => {
    const given = answers?.[i] || ''
    if (!sq.subParts) return { ...tags, ...sq, correctAnswer: given || sq.correctAnswer }
    // "(i) Colour (ii) Bubbles" goes to the parts it answers, one to one.
    const each = splitSubQuestions(given)?.parts || []
    if (each.length !== sq.subParts.length) {
      return { ...tags, ...sq, ...(given ? { explanation: importMarkupToRichHtml(given) } : {}) }
    }
    return { ...tags, ...sq, subParts: sq.subParts.map((p, n) => ({ ...p, answer: each[n].text })) }
  })

  const notes = []
  const wholeAnswer = String(q.answer || '').trim()
  // One guide (or an answer that would not split) covers every part, so it sits
  // on the first one, where the marking key prints it.
  const explanation = [
    !answers && wholeAnswer ? importMarkupToRichHtml(wholeAnswer) : '',
    overrides.explanation || '',
  ].filter(Boolean).join('\n')
  if (explanation) {
    questions[0].explanation = [questions[0].explanation, explanation].filter(Boolean).join('\n')
  }
  if (!answers) {
    notes.push(wholeAnswer
      ? 'The AI gave one answer for all the parts. It is in the explanation here. Copy each part to its question.'
      : 'AI did not give model answers for these parts. Fill them in for the marking key.')
  } else if (questions.some((sq) => !sq.correctAnswer && !sq.explanation && !sq.subParts?.some((p) => p.answer))) {
    notes.push('Some parts have no model answer. Fill them in for the marking key.')
  }

  const visual = readVisual(q)
  let imageAlt = ''
  if (visual && (visual.kind === 'stem_figure' || visual.kind === 'labelled_figure')) {
    // Nothing can be laid over a picture shared by several questions, so the
    // letters or numbers they name have to be drawn in it.
    const lettered = letteredBrief(String(q.prompt || ''), visual, wholeAnswer)
    imageAlt = lettered.brief
    if (imageAlt) {
      const pointers = lettered.letters.join(', ')
      if (lettered.drawn) notes.push(`Check that ${pointers} point to the right parts of the picture.`)
      else if (pointers) notes.push(`These questions name ${pointers}, and the picture may not show them. Add them to the picture.`)
      const names = (Array.isArray(visual.labels) ? visual.labels : [])
        .map((l) => String(l?.text ?? l ?? '').trim()).filter(Boolean)
      notes.push(`Diagram needed: ${imageAlt}${names.length ? ` (labels: ${names.join(', ')})` : ''}. Add it above these questions.`)
    }
  }
  if (notes.length) {
    questions[0].requiresReview = true
    questions[0].reviewNotes = notes
  }
  return { questions, imageAlt, warnings: notes }
}

/**
 * Find the correct option index for an AI multiple-choice answer. The
 * model is told to return the full option text, but real outputs also
 * arrive as "B", "B.", or "B. lungs" — accept all of those before
 * falling back to 0 + a review flag.
 */
export function matchAnswerIndex(answer, options) {
  const ans = String(answer || '').trim()
  if (!ans || !Array.isArray(options) || options.length === 0) return -1
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const target = norm(ans)
  const exact = options.findIndex((o) => norm(o) === target)
  if (exact >= 0) return exact
  // Letter answers: "B", "B.", "(b)", "B. lungs"
  const m = /^\(?([a-f])\)?[).\s]/i.exec(ans + ' ')
  if (m) {
    const idx = LETTERS.indexOf(m[1].toUpperCase())
    if (idx >= 0 && idx < options.length) return idx
  }
  // Answer text contained in exactly one option (or vice versa).
  const containing = options
    .map((o, i) => ({ o: norm(o), i }))
    .filter(({ o }) => o && (o.includes(target) || target.includes(o)))
  if (containing.length === 1) return containing[0].i
  return -1
}

/**
 * Read a question's structured visual spec, falling back to the legacy
 * `diagram` string (a bare stem figure). The server schema already normalises
 * this, but the converter is also fed hand-built payloads in tests, so we
 * normalise here too.
 */
function readVisual(q) {
  const v = q?.visual
  if (v && typeof v === 'object' && v.kind) return v
  const legacy = String(q?.diagram || '').trim()
  return legacy ? { kind: 'stem_figure', prompt: legacy } : null
}

/**
 * Default placement for a labelled figure's labels. Each label sits in the
 * left/right margin and runs a LEADER LINE inward to a point near the figure
 * (tx/ty) — so a part is labelled with a line pointing at it, the way a real
 * exam diagram is drawn, instead of a marker dumped on top of the part. The
 * teacher drags the line's tip onto the exact part once the figure is in.
 * x/y/tx/ty are 0..1 ratios of the image, matching the diagramLabels schema.
 * Deterministic (index-based ids) so the converter stays node-testable.
 */
export function defaultDiagramLabels(labels) {
  const arr = (Array.isArray(labels) ? labels : [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean)
    .slice(0, 8)
  const n = arr.length
  return arr.map((text, i) => {
    // Alternate labels between the left and right margins, stacked in rows.
    const onLeft = i % 2 === 0
    const row = Math.floor(i / 2)
    const rows = Math.ceil(n / 2)
    const y = rows > 1 ? 0.15 + (0.7 * row) / (rows - 1) : 0.5
    return {
      id: `lbl-${i}`,
      x: onLeft ? 0.04 : 0.96, // label box hugs the margin
      y,
      tx: onLeft ? 0.4 : 0.6, // leader tip points inward toward the figure
      ty: y,
      text,
    }
  })
}

// The Early Years catalogue figures (functions/shared/assessment/
// earlyYearsDiagramsCore.js) all carry this prefix; scripts/test-assessment-
// shapes.mjs fails if one in that category does not.
function isEarlyYearsFigureKey(key) {
  return /^early_/.test(String(key || ''))
}

/** No choices given, or exactly "True" then "False". */
function isTrueFalsePair(options) {
  const given = (Array.isArray(options) ? options : []).map((o) => String(o ?? '').trim().toLowerCase()).filter(Boolean)
  return given.length < 2 || given.join('|') === 'true|false'
}

function mapType(aiType) {
  switch (aiType) {
    case 'multiple_choice': return 'mcq'
    case 'true_false': return 'tf'
    case 'essay': return 'essay'
    case 'matching': return 'matching'
    case 'fill_blanks': return 'fill_blanks'
    case 'short_answer':
    case 'calculation':
    case 'structured':
    default:
      return 'short_answer'
  }
}

// Blueprint difficulty tier → the studio's own easy/medium/hard difficulty tag.
// Analysis and challenge both read as "hard" to the existing meter; the tier
// itself is not lost, it stays on the paper's blueprint.
const TIER_TO_STUDIO_DIFFICULTY = {
  recall: 'easy',
  understanding: 'medium',
  analysis: 'hard',
  challenge: 'hard',
}

// "Award 1 mark for C only." tells the marker nothing the key does not, and is
// wrong the moment the options are put in another order.
const LETTER_ONLY_NOTE = /\s*\b(?:award|give)\s+(?:1|one)\s+mark\s+for\s+(?:option\s+)?[A-F](?:\s+only)?\s*(?:\.|$)/gi

/** A question written as one lone part: "… a lion. (a) State the mode. [3]". */
function foldLonePart(text, marks) {
  const markers = text.match(/(?:^|\s)\(?([a-h])\)(?=\s)/g) || []
  let out = text
  if (markers.length === 1 && /\(a\)/.test(markers[0])) out = out.replace(/(^|\s)\(a\)\s+/, '$1')
  // The studio prints the marks itself.
  const tail = /\s*[[(]\s*(\d{1,2})\s*(?:marks?)?\s*[\])]\s*$/i.exec(out)
  if (tail && Number(tail[1]) === marks) out = out.slice(0, tail.index)
  return out.trim()
}

const POINTER = '(?:[A-HP-Z]|[1-9])'
/** ["P","Q","R"] for "Name the structures labelled P, Q and R"; else []. */
export function pictureLetters(text) {
  const said = new RegExp(`\\b(?:label+ed|marked|lettered|numbered)\\s+(${POINTER}\\b(?:\\s*(?:,|to|and|–|-)\\s*(?:and\\s+)?${POINTER}\\b)*)`).exec(String(text || ''))?.[1]
  if (!said) return []
  const named = said.match(new RegExp(`\\b${POINTER}\\b`, 'g')) || []
  if (named.length === 2 && /\b(?:to)\b|[–-]/.test(said)) {
    const [from, to] = named.map((l) => l.charCodeAt(0))
    if (to > from && to - from < 9) return Array.from({ length: to - from + 1 }, (_, i) => String.fromCharCode(from + i))
  }
  return [...new Set(named)]
}

const isPointer = (v) => /^(?:[A-Z]|\d)$/.test(String(v || '').trim())

/** The pointers a question names: "labelled P and Q", or "What are X and Y?" on a figure whose labels are X and Y. */
function askedPointers(text, labels) {
  const named = pictureLetters(text)
  if (named.length) return named
  const own = (Array.isArray(labels) ? labels : []).map((l) => String(l ?? '').trim()).filter(Boolean)
  // A lone "A" or "I" is a word.
  return own.length && own.every((l) => /^[B-HJ-Z]$/.test(l) && new RegExp(`\\b${l}\\b`).test(text)) ? own : []
}

const MARKER_WORDS = /\b(?:label+ed|lettered|numbered|marked)\b|\b(?:which|what|write|give)\s+(?:the\s+)?(?:number|letter)s?\b|\b(?:number|letter|part|point|organ|structure|layer|arrow)s?\s+(?:[A-HP-Z]|[1-9])\b/i
const NAMES_PARTS = /\b(?:name|identify|label)\b/i

/**
 * Does the question need numbers on its picture? "Which part produces pollen
 * grains?" answered by "Anther" does not: numbers there point at nothing.
 */
function usesMarkers(q, type, text) {
  const options = Array.isArray(q?.options) ? q.options : []
  const all = [text, ...(Array.isArray(q?.parts) ? q.parts : []).map((p) => p?.text ?? p?.prompt ?? '')].join(' ')
  if (MARKER_WORDS.test(all)) return true
  if (options.length) return options.every((o) => isPointer(String(o ?? '').replace(/[().]/g, '')))
  return type !== 'mcq' && type !== 'tf' && NAMES_PARTS.test(all)
}

const BRIEF_POINTER = '(?:[A-Z]|\\d{1,2})'
const BRIEF_LETTERS = [
  // "(labelled A to G)", ", with its parts numbered 1–7"
  new RegExp(`\\s*[,(]?\\s*(?:with\\s+)?(?:(?:its|the|each|all|main)\\s+)*(?:parts?\\s+)?(?:clearly\\s+)?(?:label+ed|lettered|numbered|marked)\\s+(?:with\\s+)?(?:the\\s+)?(?:letters?\\s+|numbers?\\s+)?${BRIEF_POINTER}\\b(?:\\s*(?:,|to|and|–|-)\\s*(?:and\\s+)?${BRIEF_POINTER}\\b)*\\)?`, 'g'),
  // "mouth (A)", "A = mouth", "A: mouth"
  new RegExp(`\\s*\\(${BRIEF_POINTER}\\)`, 'g'),
  new RegExp(`\\b${BRIEF_POINTER}\\s*[=:]\\s*(?=[A-Za-z])`, 'g'),
]
/** Letters or numbers in a question's own words: "triangle ABC", "from A to B". */
function speaksOf(pointers, words) {
  const made = new RegExp(`\\b(?!A\\b)[${pointers.join('')}]{1,4}\\b|\\bA(?=\\s*(?:,|[.?]|and\\b|to\\s+[B-Z]\\b))`)
  return made.test(words)
}

/**
 * The brief of a picture whose question names no letters, with the letters it
 * asks for taken out, and the artist told so.
 */
function briefWithoutLetters(brief, words) {
  const taken = BRIEF_LETTERS.flatMap((pattern) => brief.match(pattern) || [])
  const pointers = [...new Set(taken.flatMap((part) => part.match(new RegExp(`\\b${BRIEF_POINTER}\\b`, 'g')) || []).join(''))]
  if (!pointers.length || speaksOf(pointers, words)) return brief
  const plain = BRIEF_LETTERS.reduce((b, pattern) => b.replace(pattern, ''), brief).replace(/\s{2,}/g, ' ').trim()
  return plain ? `No letters, numbers or label lines. ${plain}` : brief
}

const LOOK_AT = '\\b(?:study|look at|observe|use|refer to)\\s+the\\s+(?:diagram|picture|figure|drawing|illustration)s?\\b'
/** "Study the diagram of a flower below. … Study the diagram below." says it once. */
function lookAtItOnce(text) {
  let left = (text.match(new RegExp(LOOK_AT, 'gi')) || []).length
  const bare = [...text.matchAll(new RegExp(`${LOOK_AT}(?:\\s+(?:below|above|shown|carefully))*\\s*\\.`, 'gi'))].reverse()
  let out = text
  for (const found of bare) {
    if (left < 2) break
    out = `${out.slice(0, found.index).trimEnd()} ${out.slice(found.index + found[0].length).trimStart()}`.trim()
    left -= 1
  }
  return out
}

/** The picture brief with "P touches the cell wall, …" when it can be known. */
function briefWithLetters(brief, letters, { answer, labels }) {
  const names = (Array.isArray(labels) ? labels : []).map((l) => String(l ?? '').trim()).filter((l) => l && !isPointer(l))
  const parts = letters.map((l, i) => {
    const told = new RegExp(`(?:^|[\\s;,.(])${l}\\)?\\s*(?:=|:|–|—|-|is\\b)\\s*(?:the\\s+)?([A-Za-z][^;,.\\n]{1,60})`).exec(answer)?.[1]?.trim()
    return told || (names.length === letters.length ? names[i] : '')
  })
  if (!parts.every(Boolean)) return ''
  // First, because the artist's instructions are cut at a fixed length.
  return `Letters at the end of thin lines: ${letters.map((l, i) => `${l} = ${parts[i].toLowerCase()}`).join('; ')}. ${brief}`
}

/**
 * The brief for a picture whose question names pointers ("labelled P, Q and R").
 * `drawn`: the brief tells the artist where they go.
 */
function letteredBrief(text, visual, answer) {
  const brief = String(visual.prompt || '').trim()
  const letters = brief ? askedPointers(text, visual.labels) : []
  if (!letters.length) return { brief, letters, drawn: false }
  if (letters.every((l) => new RegExp(`(?:^|[^\\w'-])${l}(?![\\w'-])`).test(brief.slice(0, 700)))) return { brief, letters, drawn: true }
  const lettered = briefWithLetters(brief, letters, { answer, labels: visual.labels })
  return { brief: lettered || brief, letters, drawn: Boolean(lettered) }
}

/**
 * Map one AI question into the studio's editor question shape (the
 * overrides handed to createStandaloneSection). Returns
 * { overrides, warnings }.
 */
export function mapAiQuestion(q, { partId = null } = {}) {
  const warnings = []
  const aiType = String(q?.type || 'short_answer')
  // True / False is its two choices and nothing else. A question the AI called
  // true/false but gave other choices ("Yes", "No", "Not given") keeps them.
  const type = aiType === 'true_false' && !isTrueFalsePair(q?.options) ? 'mcq' : mapType(aiType)
  const marks = Number.isFinite(Number(q?.marks)) && Number(q.marks) > 0 ?
    Math.round(Number(q.marks)) : 1
  // One lone part is the question itself.
  const lonePart = Array.isArray(q?.parts) && q.parts.length === 1 ? q.parts[0] : null
  const asked = String(q?.prompt || '').trim()
  const lone = String(lonePart?.text ?? lonePart?.prompt ?? '').trim()
  const text = lookAtItOnce(foldLonePart(lone && !asked.includes(lone) ? `${asked} ${lone}`.trim() : asked, marks))
  const answer = String(q?.answer || lonePart?.answer || lonePart?.correctAnswer || '').trim()
  // The DISPLAY form of the expected answer. `answer` stays the plain string
  // throughout, because it is what matchAnswerIndex compares an MCQ option
  // against — converting before the match would compare node HTML to plain
  // option text and never line up. Machine value and display form, separate,
  // exactly as Phase 1 requires.
  const richAnswer = importMarkupToOptionHtml(answer)
  const guide = String(q?.markingGuide || '').trim()
  const explanation = type === 'mcq' ? guide.replace(LETTER_ONLY_NOTE, '').trim() : guide
  const reviewNotes = []
  const visual = readVisual(q)

  // Convert the lightweight maths markup the generator emits (\frac{a}{b},
  // $…$, [[vmath …]]) into the editor's node-HTML so fractions stack and sums
  // print as columns — the same converter the smart-import and AI-edit paths
  // use. Plain prose passes through untouched (hasImportMarkup gates it).
  const overrides = {
    type,
    detectedType: type,
    text: importMarkupToRichHtml(text),
    marks,
    explanation: importMarkupToRichHtml(explanation),
    partId,
  }

  if (type === 'matching') {
    // assessmentSchema v1.3 guarantees a valid {left, right, pairs} shape
    // (it degrades broken matching to short_answer before we see it), but
    // guard anyway for hand-fed payloads.
    const m = q?.matching
    const valid = m && Array.isArray(m.left) && Array.isArray(m.right) &&
      Array.isArray(m.pairs) && m.pairs.length === m.left.length &&
      m.left.length >= 2
    if (valid) {
      // Matching columns stay PLAIN: the paper layout and answer key render
      // them through richTextToPlainText either way, so HTML here would buy
      // nothing — it matches the document importer, which also leaves them plain.
      overrides.matchingLeft = m.left.map(String)
      overrides.matchingRight = m.right.map(String)
      overrides.matchingAnswer = m.pairs.map(Number)
      overrides.correctAnswer = 0
    } else {
      overrides.type = 'short_answer'
      overrides.detectedType = 'short_answer'
      overrides.correctAnswer = richAnswer
      reviewNotes.push('AI matching columns were incomplete — rebuild the pairs or reword as short answer.')
    }
  } else if (type === 'mcq' && visual?.kind === 'shape_options' &&
    Array.isArray(visual.options) &&
    visual.options.filter((o) => o && o.libraryKey).length >= 2) {
    // Picture MCQ whose options are EXACT library shapes — no generation, they
    // render straight from {libraryKey, params}. Text options stay empty so the
    // layout builder picks the image grid.
    const shapes = visual.options.filter((o) => o && o.libraryKey).slice(0, 6)
    const n = shapes.length
    overrides.options = Array.from({ length: n }, () => '')
    overrides.optionMedia = shapes.map((s) => ({
      diagram: { libraryKey: s.libraryKey, params: s.params || {} },
      // alt from the shape's caption (or key) so the pre-publish alt-text check
      // passes without extra typing.
      alt: String((s.params && s.params.cap) || s.libraryKey),
    }))
    const idx = matchAnswerIndex(answer, LETTERS.slice(0, n))
    overrides.correctAnswer = idx >= 0 ? idx : 0
    if (idx < 0) {
      reviewNotes.push(answer ?
        `AI answer "${answer.slice(0, 80)}" did not match a shape option — set the correct one.` :
        'AI did not mark the correct shape option.')
    }
  } else if (type === 'mcq' && visual?.kind === 'option_images' &&
    Array.isArray(visual.options) && visual.options.length >= 2) {
    // Picture-based MCQ: each option A-D is a drawing. The text options stay
    // empty (the picture IS the option) so the layout builder renders the
    // image grid; the per-option drawing briefs ride on optionMedia until the
    // auto-generator fills imageUrl.
    const briefs = visual.options
      .map((o) => String(o?.prompt ?? o ?? '').trim())
      .filter(Boolean)
      .slice(0, 6)
    const n = briefs.length
    overrides.options = Array.from({ length: n }, () => '')
    // alt seeded from the brief so the generated picture options satisfy the
    // pre-publish alt-text check without extra typing; diagramBrief drives
    // generation and is cleared once the image lands.
    overrides.optionMedia = briefs.map((brief) => ({
      imageUrl: '', alt: brief.slice(0, 120), diagramBrief: brief,
    }))
    // Resolve the correct option. Match against the briefs first: that path
    // already handles both an exact brief-text answer AND a bare option letter
    // (via matchAnswerIndex's letter regex), and crucially avoids mis-reading
    // a phrase like "a metal saucepan" as option "A". Letters are a last
    // resort for the empty-brief edge.
    let idx = matchAnswerIndex(answer, briefs)
    if (idx < 0) idx = matchAnswerIndex(answer, LETTERS.slice(0, n))
    overrides.correctAnswer = idx >= 0 ? idx : 0
    if (idx < 0) {
      reviewNotes.push(answer ?
        `AI answer "${answer.slice(0, 80)}" did not match a picture option — set the correct one.` :
        'AI did not mark the correct picture option.')
    }
    reviewNotes.push(`Picture options needed (${n}) — generate them from the briefs or attach from the picture bank.`)
  } else if (type === 'mcq' || type === 'tf') {
    const options = type === 'tf' ?
      ['True', 'False'] :
      (Array.isArray(q?.options) ? q.options.map((o) => String(o ?? '').trim()).filter(Boolean) : [])
    // Match the answer against the PLAIN option text before converting maths
    // markup, so a `\frac{8}{15}` answer still lines up with its option.
    const plainOptions = options.length >= 2 ? options : ['', '', '', '']
    overrides.options = plainOptions.map(importMarkupToOptionHtml)
    const idx = matchAnswerIndex(answer, plainOptions)
    if (idx >= 0) {
      overrides.correctAnswer = idx
    } else {
      overrides.correctAnswer = 0
      reviewNotes.push(answer ?
        `AI answer "${answer.slice(0, 80)}" did not match an option — check the correct answer.` :
        'AI did not give an answer — set the correct option.')
    }
    if (options.length < 2) {
      reviewNotes.push('AI returned fewer than 2 options — complete them.')
    }
  } else if (type === 'fill_blanks') {
    // assessmentSchema v1.6 normalises the AI output to {text, answers:[]}
    // before this converter runs. Guard for hand-built payloads that may still
    // carry the singular `answer` form from the raw model response.
    const rawStmts = Array.isArray(q?.statements) ? q.statements.map((s) => {
      if (!s || typeof s !== 'object') return { text: '', answers: [] }
      // AI emits singular `answer`; schema normalises to `answers[]`. Accept both.
      const answers = Array.isArray(s.answers) ? s.answers :
        (s.answer != null ? [String(s.answer)] : [])
      // A fill-blank statement and its answers can be maths ("____ + 13 = 37",
      // "\\frac{1}{2}"), so both take the inline converter.
      return {
        text: importMarkupToOptionHtml(String(s.text ?? '').trim()),
        answers: answers.map((a) => importMarkupToOptionHtml(String(a ?? ''))),
      }
    }) : []
    const statements = normalizeFillStatements(rawStmts)
    const wordBank = normalizeWordBank(
        (Array.isArray(q?.wordBank) ? q.wordBank : []).map((w) => importMarkupToOptionHtml(String(w ?? ''))))
    const hasValidBlanks = statements.some((s) => /_{2,}/.test(s.text))
    if (hasValidBlanks) {
      overrides.statements = statements
      overrides.wordBank = wordBank
      overrides.wordBankReuse = false
      overrides.correctAnswer = richAnswer // prose answer key for marking
      if (!answer) {
        reviewNotes.push('AI did not give a prose answer key for the fill-blanks question.')
      }
    } else {
      // No statements with blanks — degrade to short_answer so the studio stays
      // usable (matches the same degrade path in assessmentSchema.js).
      overrides.type = 'short_answer'
      overrides.detectedType = 'short_answer'
      overrides.correctAnswer = richAnswer
      reviewNotes.push('Fill-blanks had no valid blanks — converted to short answer. Edit or re-generate.')
    }
  } else {
    // Short-answer SUB-PARTS: prefer the model's explicit `parts`; otherwise
    // auto-split a crammed "(a)… (b)… (c)…" prompt so it prints as an
    // instruction + lettered blanks instead of one paragraph (the Q18 bug).
    let subParts = partsToSubParts(q?.parts)
    if (!subParts.length && type === 'short_answer') {
      const split = splitSubQuestions(text)
      if (split && Array.isArray(split.parts) && split.parts.length >= 2) {
        // The stem becomes the instruction; each marker becomes a sub-part.
        overrides.text = importMarkupToRichHtml(split.stem || text)
        const answers = answersByPart(q, split.parts.map((p) => p.label))
        subParts = split.parts.map((p, i) => ({
          text: importMarkupToRichHtml(String(p.text || '').trim()),
          answer: importMarkupToOptionHtml(answers?.[i] || ''),
          marks: Number.isFinite(p.marks) && p.marks > 0 ? p.marks : 1,
          answerFormat: 'inline',
        })).filter((p) => p.text)
      }
    }
    if (subParts.length >= 2) {
      overrides.subParts = subParts
      // A multi-part question owns no marks of its own — they sum from the parts.
      overrides.marks = subParts.reduce((s, p) => s + (Number(p.marks) || 0), 0)
      overrides.correctAnswer = ''
      if (subParts.every((p) => !p.answer)) {
        if (answer) overrides.explanation = [richAnswer, overrides.explanation].filter(Boolean).join('\n')
        reviewNotes.push(answer
          ? 'The AI gave one answer for all the parts. It is in the explanation here. Copy each part to its answer.'
          : 'AI did not give model answers for the sub-parts — fill them in for the marking key.')
      }
    } else {
      // Plain single-answer question.
      overrides.correctAnswer = richAnswer
      if (!answer) reviewNotes.push('AI did not give a model answer.')
    }
  }

  // Stem visuals (option_images / shape_options were handled in the MCQ branch).
  if (visual && visual.kind === 'shape' && visual.libraryKey) {
    // Exact library figure on the stem — renders straight away, no generation.
    overrides.imageDiagram = { libraryKey: visual.libraryKey, params: visual.params || {} }
    if (isEarlyYearsFigureKey(visual.libraryKey)) {
      // An early-years activity sheet (tracing, a picture sum, a number chart)
      // IS the work area: print it full width with no ruled lines under it,
      // and make it the studio's figure question so its card shows and edits
      // the figure — the same shape the block picker's presets produce.
      if (overrides.type === 'short_answer' && !overrides.subParts) {
        overrides.type = 'diagram'
        overrides.detectedType = 'diagram'
      }
      overrides.answerFormat = 'none'
      overrides.imageWidth = 'full'
    }
  } else if (visual && (visual.kind === 'stem_figure' || visual.kind === 'labelled_figure')) {
    // Drawn figures carry a first-class diagramBrief so the auto-generator +
    // DiagramFixupPanel can find the question and generate/attach the figure;
    // the review note is the human-readable fallback on the question card.
    const lettered = letteredBrief(text, visual, answer)
    const letters = lettered.letters
    // A picture with numbers keeps the studio's own, which can be moved.
    const drawnLetters = lettered.drawn && letters.every((l) => /[A-Z]/.test(l))
    // Letters nobody could place are laid on the picture, to be moved into
    // place. Numbers are laid only on a picture whose question uses them.
    const layLetters = !drawnLetters && letters.length > 0 && letters.every((l) => /[A-Z]/.test(l))
    const layNumbers = !layLetters && !drawnLetters && visual.kind === 'labelled_figure' &&
      (visual.mode !== 'identify' || letters.length > 0 || usesMarkers(q, type, text))
    const brief = drawnLetters ? lettered.brief : briefWithoutLetters(
      String(visual.prompt || '').trim(),
      [text, ...(Array.isArray(q?.options) ? q.options : []), ...(Array.isArray(q?.parts) ? q.parts : []).map((p) => p?.text ?? p?.prompt ?? '')].join(' \n'),
    )
    if (brief) {
      overrides.diagramBrief = brief
      if (drawnLetters) {
        // The brief says where P, Q and R point, so they are drawn in the
        // picture. The studio's own numbers on top would name other places.
        if (letters.length > 1 && !overrides.subParts && type !== 'mcq') {
          overrides.answerFormat = 'labelled_blanks'
          overrides.blankLabels = letters
        }
        reviewNotes.push(`Check that ${letters.join(', ')} point to the right parts of the picture.`)
      } else if (layLetters) {
        overrides.diagramMode = 'labeled'
        overrides.diagramLabels = defaultDiagramLabels(letters)
        reviewNotes.push(`Move ${letters.join(', ')} to the right parts of the picture.`)
      } else if (layNumbers) {
        overrides.diagramMode = visual.mode === 'identify' ? 'identify' : 'labeled'
        const labels = defaultDiagramLabels(visual.labels)
        if (labels.length) overrides.diagramLabels = labels
      }
      reviewNotes.push(`Diagram needed: ${brief} — attach it from the picture bank or generate one.`)
    }
  }

  // Early years: an item the child answers aloud (the teacher ticks it), and
  // the words the teacher says to set any item.
  if (q?.oral === true) overrides.oral = true
  const script = String(q?.teacherScript || '').trim()
  if (script) overrides.teacherScript = script.slice(0, 500)

  if (reviewNotes.length > 0) {
    overrides.requiresReview = true
    overrides.reviewNotes = reviewNotes
    warnings.push(...reviewNotes)
  }

  // Carry the assessment v1.5 cognitive/coverage tags through so the studio can
  // display + re-check them (they're advisory metadata, absent on older papers).
  const topicTag = String(q?.topic || '').trim()
  if (topicTag) overrides.topic = topicTag.slice(0, 120)
  const bloomTag = normalizeBloomLevel(q?.bloomLevel)
  // The studio question schema stores the cognitive level as `bloom`; the
  // generator emits `bloomLevel`. Writing the generator's spelling meant every
  // AI-tagged level was invisible to the analysis panel AND dropped on save,
  // because questionWritePayload only whitelists `bloom`.
  if (bloomTag) overrides.bloom = bloomTag
  // The ACTIVITY the teacher asked for, kept alongside the render type so a
  // tracing task never becomes indistinguishable from a generic structured one.
  const activityTag = String(q?.activityType || '').trim()
  if (activityTag) overrides.activityType = activityTag
  // The rest of the blueprint slot the item filled. The studio's own difficulty
  // meter speaks easy/medium/hard, so the blueprint's tier is mapped onto it —
  // the tier is the authoritative value and stays on the blueprint.
  const tier = String(q?.difficulty || '').trim().toLowerCase()
  if (TIER_TO_STUDIO_DIFFICULTY[tier]) {
    overrides.difficulty = TIER_TO_STUDIO_DIFFICULTY[tier]
  }
  const outcome = String(q?.learningOutcome || '').trim()
  if (outcome) overrides.learningOutcome = outcome.slice(0, 300)

  return { overrides, warnings }
}

/**
 * Convert a whole AI assessment into studio blocks.
 * Returns { sections, parts, questionCount, totalMarks, warnings }.
 *
 * EVERY AI section becomes a lettered Part (Section A, B, C…) in the order the
 * generator emitted them, so the printed paper shows proper Zambian sectioning
 * with no loose questions floating above the first heading.
 *
 * Sections WITHOUT a passage hold standalone questions under their Part
 * heading. Sections WITH a passage (schema v1.2 comprehension) attach the
 * native passage block — story on top, questions beneath — to that same Part,
 * so a comprehension prints UNDER its own "Section A — Comprehension" heading.
 *
 * (Previously a passage section was emitted with NO Part wrapper, which made it
 * an *ungrouped* block. buildPaperLayout pins the ungrouped block to the very
 * top of the paper [ungroupedOrder defaults to 0], so a paper whose first
 * section was a comprehension printed the story first — unlabelled — and the
 * NEXT section became "SECTION A". That is the "started with a story, then
 * Section A" defect this conversion now prevents.)
 *
 * Never throws on malformed input — skips junk and reports it.
 */
/**
 * Normalise the FLAT exam-paper shape (legacy `tool:'exam_paper'` docs from the
 * retired `generateExamPaper` callable:
 * `{ header, questions: [{ number, question, options, correctAnswer, explanation }] }`)
 * into the sectioned assessment shape `aiAssessmentToStudioBlocks` understands.
 * The exam paper is a single block of multiple-choice questions, so it becomes
 * one untitled section. A payload that already carries `sections` (the assessment
 * shape) is returned unchanged.
 */
export function examPaperToAssessmentShape(output) {
  if (output && Array.isArray(output.sections)) return output
  const header = (output && output.header) || {}
  const questions = Array.isArray(output?.questions) ? output.questions : []
  return {
    header,
    sections: [{
      title: '',
      instructions: String(header.instructions || '').trim(),
      questions: questions.map((q) => ({
        type: q?.type === 'true_false' ? 'true_false' : 'multiple_choice',
        prompt: String(q?.question ?? q?.prompt ?? '').trim(),
        options: Array.isArray(q?.options) ? q.options : [],
        answer: String(q?.correctAnswer ?? q?.answer ?? '').trim(),
        marks: Number.isFinite(Number(q?.marks)) && Number(q.marks) > 0 ? Math.round(Number(q.marks)) : 1,
        markingGuide: String(q?.explanation ?? q?.markingGuide ?? '').trim(),
      })),
    }],
  }
}

/**
 * Convert a saved AI paper generation (`aiGenerations` doc `output`, tool
 * `'assessment'` or `'exam_paper'`) into the Assessment Studio's render shape
 * `{ doc, questions }` — exactly what `buildPaperLayout` and `downloadAssessmentDocx`
 * consume. This is what lets the library detail view print an AI-generated paper
 * instead of showing a blank card. Pure (no React / Firebase) so it stays
 * node-testable.
 *
 * Returns { doc, questions, questionCount, totalMarks, warnings }.
 */
export function aiPaperToStudioDoc(output, tool = 'assessment') {
  const assessment = tool === 'exam_paper' ? examPaperToAssessmentShape(output) : (output || {})
  const blocks = aiAssessmentToStudioBlocks(assessment)
  const serialized = serializeQuizSections(blocks.sections, blocks.parts)
  const header = (output && output.header) || {}
  const doc = {
    title: String(header.title || '').trim(),
    subject: String(header.subject || '').trim(),
    grade: header.grade ?? '',
    term: header.term ?? '',
    year: header.year ?? '',
    duration: header.durationMinutes ?? header.duration ?? '',
    assessmentType: header.assessmentType || '',
    schoolName: String(header.schoolName || '').trim(),
    paperName: String(header.paperName || '').trim(),
    coverInstructions: String(header.instructions || '').trim(),
    passages: serialized.passages,
    pagebreaks: serialized.pagebreaks,
    parts: serialized.parts,
    ungroupedOrder: 0,
  }
  return {
    doc,
    questions: serialized.questions,
    questionCount: serialized.questions.length,
    totalMarks: serialized.totalMarks,
    warnings: blocks.warnings,
    // The editor sections this was built from. Returned rather than discarded
    // because `collectQuizIssues` reads sections, not serialized questions —
    // without them the library detail view had no way to run the same export
    // readiness check as the studio, and exported papers the studio refuses.
    // Re-deriving them at the call site would be a second conversion of the
    // same input, free to disagree with this one.
    sections: blocks.sections,
    editorParts: blocks.parts,
  }
}

export function aiAssessmentToStudioBlocks(assessment) {
  const out = { sections: [], parts: [], questionCount: 0, totalMarks: 0, warnings: [] }
  const aiSections = Array.isArray(assessment?.sections) ? assessment.sections : []
  aiSections.forEach((sec, sIdx) => {
    const questions = Array.isArray(sec?.questions) ? sec.questions : []
    if (questions.length === 0) return

    // A stimulus for a maths word problem carries the same markup a question
    // does — a table of values, a fraction in the story — so the passage is
    // converted like any other block field.
    const passageText = importMarkupToRichHtml(String(sec?.passage?.text || '').trim())
    if (passageText) {
      const mapped = []
      for (const q of questions) {
        if (!q || typeof q !== 'object' || !String(q.prompt || '').trim()) {
          out.warnings.push('Skipped an empty AI question.')
          continue
        }
        const { overrides, warnings } = mapAiQuestion(q)
        mapped.push(overrides)
        out.questionCount += 1
        out.totalMarks += overrides.marks
        out.warnings.push(...warnings)
      }
      if (mapped.length === 0) return
      // The comprehension section becomes a lettered Part like any other. The
      // Part carries the section heading + its instruction ("Read the story and
      // answer the questions which follow."); the passage block beneath it
      // carries the story's own title + text. Attaching the passage to the Part
      // (partId) is what keeps it under its section heading instead of floating
      // to the top of the paper.
      const part = createPartGroup({
        title: String(sec?.title || `Section ${sIdx + 1}`).trim(),
        instructions: String(sec?.instructions || '').trim(),
        order: out.parts.length,
      })
      out.parts.push(part)
      const passageSection = createPassageSection({
        title: String(sec?.passage?.title || '').trim(),
        passageText,
        passageKind: 'comprehension',
        partId: part.id,
        questions: mapped.map((o) => ({ ...o, partId: part.id })),
      })
      passageSection.partId = part.id
      out.sections.push(passageSection)
      return
    }

    const part = createPartGroup({
      title: String(sec?.title || `Section ${sIdx + 1}`).trim(),
      instructions: String(sec?.instructions || '').trim(),
      order: out.parts.length,
    })
    out.parts.push(part)
    for (const q of questions) {
      if (!q || typeof q !== 'object' || !String(q.prompt || '').trim()) {
        out.warnings.push('Skipped an empty AI question.')
        continue
      }
      // Stimulus / source detection: a single question whose prompt reads
      // "study the diagram below … (a) … (b) … (c) …" is split into a stimulus
      // passage (instruction → diagram/source → follow-up sub-questions) so it
      // prints in the correct layout instead of one paragraph above the figure.
      const stimulus = stimulusDescriptorFromQuestion({
        text: q.prompt,
        marks: q.marks,
        imageDiagram: (q.visual && q.visual.kind === 'shape' && q.visual.libraryKey)
          ? { libraryKey: q.visual.libraryKey, params: q.visual.params || {} }
          : undefined,
      })
      if (stimulus && stimulus.questions.length >= 2) {
        const carried = carryStimulusDetails(q, stimulus.questions)
        out.sections.push(createPassageSection({
          passageKind: stimulus.passageKind,
          // The words above the questions, not a heading: a heading prints in
          // bold capitals, and this can be a whole story.
          passageText: importMarkupToRichHtml(stimulus.title),
          imageDiagram: stimulus.imageDiagram,
          // The brief of a picture still to be drawn, kept as its description.
          imageAlt: carried.imageAlt,
          partId: part.id,
          // The splitter works on the RAW prompt, so its sub-questions arrive
          // carrying whatever markup the model wrote. Converting here rather
          // than inside the splitter keeps that module about splitting.
          questions: carried.questions.map(convertStimulusQuestion),
        }))
        out.sections[out.sections.length - 1].partId = part.id
        out.questionCount += stimulus.questions.length
        out.totalMarks += stimulus.questions.reduce((s, sq) => s + (Number(sq.marks) || 0), 0)
        out.warnings.push(`Classified Q"${String(q.prompt).slice(0, 40)}…" as a stimulus question with ${stimulus.questions.length} sub-questions.`)
        out.warnings.push(...carried.warnings)
        continue
      }
      const { overrides, warnings } = mapAiQuestion(q, { partId: part.id })
      out.sections.push(createStandaloneSection(overrides))
      out.questionCount += 1
      out.totalMarks += overrides.marks
      out.warnings.push(...warnings)
    }
  })
  return out
}
