/**
 * subjectProgressCore — the ONE answer to "how far through this subject is
 * this learner, this term".
 *
 * WHY THIS FILE EXISTS. There were two answers and neither was measuring what
 * the screen said it was.
 *
 *   Home  (`useLearnerDashboard`) folded three ratios together — notes read /
 *         notes published, distinct `topicScores` KEYS / catalogue topics, and
 *         a daily-exam term that was never passed in — and printed the result
 *         beside a topic count taken from a DIFFERENT list. A Grade 7 row read
 *         "Term 1 · 3 topics" while the percentage divided by the five
 *         all-year catalogue topics. The label and the measurement were not
 *         about the same thing.
 *
 *   The subject screen used a third formula (mean per-topic quiz completion,
 *         half-weighted against term notes read) and computed it into a
 *         variable nothing rendered.
 *
 * Three faults produced the reported numbers, and each is worth naming because
 * each is a way a progress bar can lie quietly:
 *
 *   1. `topicScores` keys are FREE TEXT. They come from `question.topic`,
 *      falling back to the literal string 'General' (`utils/quizScoring.js`).
 *      Nothing tied them to the grade's catalogue, so any distinct string
 *      counted as a topic covered.
 *   2. That count was then CLAMPED — `Math.min(keys.size, topics.length)` —
 *      which silently converts junk into completion. One quiz whose eight
 *      questions carried eight different topic strings read as 6/6 topics in a
 *      six-topic subject: **Home Economics, 100%, with nothing published in it
 *      and nothing opened.** That is the screenshot.
 *   3. ATTEMPTED was treated as COMPLETED. A topic scored 12% counted exactly
 *      as much as one scored 95%, and one quiz result mentioning a topic
 *      finished it forever.
 *
 * WHAT THIS MODULE MEASURES INSTEAD.
 *
 *   - **The denominator is the term's READY topics** (owner, 2026-12-24) — the
 *     rows the subject screen lists above "Coming soon", and the same number
 *     the home row prints. If the row says "7 topics", the percentage is out of
 *     those seven. `countedTopics` in learnerHomeCore is the one rule.
 *   - **Evidence is attributed to a topic, never counted blind.** A quiz result
 *     reaches a topic through the quiz's own `topic`, or through a
 *     `topicScores` key that MATCHES a row by the repo's own title matcher
 *     (`gradeTermPlan.titlesMatch`). Each key is attributed to its single best
 *     row, so one key cannot credit three topics, and a key that matches
 *     nothing — 'General', a stray free-text label, a topic from another
 *     grade — credits nothing. There is no clamp: unmatched evidence is
 *     unmatched, not rounded up into a full mark.
 *   - **A topic is DONE when it was actually done**: its note read to the end,
 *     or a quiz on it passed at {@link TOPIC_PASS_MARK}% — the same 60% line
 *     `learnerHomeCore.extractWeakTopics` already uses to call a topic weak.
 *     Below that it is in progress, which is true and is not completion.
 *   - **A subject with nothing published is not measured at all.** No note, no
 *     quiz, nothing to do → `state: 'no-material'` and `percent: null`. A
 *     percentage over material that does not exist is not a small error; it is
 *     the whole of what the learner was shown.
 *
 * Pure: no DOM, no React, no Firebase. Both callers hand it the same inputs,
 * which is what stops the two screens disagreeing again.
 */
import { getTopics, getSubtopics, getSubtopicNote, SUBJECTS, normalizeSubject } from '../../../config/curriculum.js'
import {
  getTermPlan, planTopicsForTerm, strandLabel, strandTone, unplacedCatalogueTopics,
  bestTitleMatch, titlesMatch, withSubtopicParts,
} from '../../../config/gradeTermPlan.js'
import { deriveTermPlan } from '../../../config/termDivision.js'
import { deriveTopicTerms, topicsForTerm, normalizeTerm, topicOpenTarget, isReadyTopic, countedTopics } from './learnerHomeCore.js'

/**
 * The score at which a quiz result finishes its topic.
 *
 * 60 because that is already the line this app draws between knowing a topic
 * and not: `extractWeakTopics` calls anything under 60% weak and offers it
 * back as practice. A topic cannot be both "needs practice" and "complete".
 */
export const TOPIC_PASS_MARK = 60

const clean = (value) => String(value ?? '').trim()
const lower = (value) => clean(value).toLowerCase()

/**
 * Labels that name no topic and must reach no row — on either path.
 *
 * 'General' is the literal string `computeQuizScore` files every question
 * carrying no topic under — it is the ABSENCE of a topic, written down. Left
 * in, it matches any row whose name contains the word (Grade 7 has none, but
 * "General Science" is one content edit away) and, more to the point, it is
 * the single largest bucket in the data: crediting it would hand a learner
 * every untagged question they have ever answered as topic coverage.
 * `QuizRunnerV2` records that whitespace-only topics also key as themselves on
 * the legacy path, so those are dropped here too.
 */
const NON_TOPIC_KEYS = new Set(['general', 'untagged', 'other', 'n/a', 'none'])

const isRealTopicKey = (key) => {
  const k = lower(key)
  return Boolean(k) && !NON_TOPIC_KEYS.has(k)
}

/**
 * The term's topic rows for one subject — the list the subject screen renders.
 * Percentages are measured against the ready ones among them.
 *
 * Unchanged in behaviour from the derivation that lived inside
 * LearnerSubjectPage; lifted out so the home row and the subject screen count
 * the same topics. The three sources, in order:
 *
 *   1. the owner's published term plan (`config/gradeTermPlan`),
 *   2. the catalogue divided into three consecutive slices
 *      (`config/termDivision`) — pacing, labelled as suggested on screen,
 *   3. the term tags on the subject's quizzes.
 *
 * With an authored plan, catalogue content the plan does not place is appended
 * to EVERY term rather than dropped: it is real syllabus material.
 */
export function buildSubjectTermRows({ subjectId, grade, term, quizzes = [] } = {}) {
  const gradeNum = Number(grade)
  const termNum = normalizeTerm(term) || 1
  const catalogueTopics = getTopics(subjectId, gradeNum) || []
  const subtopicsOf = (topic) => getSubtopics(subjectId, gradeNum, topic) || []

  const authored = getTermPlan(subjectId, gradeNum)
  const plan = authored || withSubtopicParts(
    deriveTermPlan(
      catalogueTopics,
      subtopicsOf,
      (topic, subtopic) => getSubtopicNote(subjectId, gradeNum, topic, subtopic),
    ),
    subjectId,
    gradeNum,
  )
  const planRows = plan ? planTopicsForTerm(plan, termNum) : []
  const unplaced = authored
    ? unplacedCatalogueTopics(authored, catalogueTopics.flatMap((t) => {
        const subs = subtopicsOf(t)
        return subs.length > 0 ? subs : [t]
      }))
    : []

  const rows = plan
    ? [
        ...planRows.map((r) => ({
          name: r.title,
          icon: r.icon || null,
          planned: true,
          note: r.note || null,
          strand: r.strand ? strandLabel(r.strand) : null,
          tone: r.tone || strandTone(r.strand),
          // A planned row already IS the sub-topic; listing its children under
          // it would repeat the syllabus at two levels on one line.
          subtopics: [],
        })),
        ...unplaced.map((name) => ({
          name, icon: null, strand: null, tone: null, planned: false, note: null,
          subtopics: subtopicsOf(name),
        })),
      ]
    : topicsForTerm(catalogueTopics, deriveTopicTerms(quizzes), termNum).map((name) => ({
        name, icon: null, strand: null, tone: null, planned: false, note: null,
        subtopics: subtopicsOf(name),
      }))

  return {
    rows,
    catalogueTopics,
    planSource: authored ? 'authored' : (plan ? 'derived' : null),
    hasPlan: Boolean(plan),
    unplacedCount: unplaced.length,
  }
}

/**
 * Send each item to the ONE row it best names, or to no row at all.
 *
 * Exact name first, then the repo's shared title matcher scored by
 * `bestTitleMatch` — the same ranking the note lookup uses, for the same
 * reason: a loose matcher that returns the FIRST overlap credits "Energy" to
 * both "Energy" and "Materials and Energy". One item, one row, or none.
 *
 * The exception is a row that NAMES its note. A note's own quiz files its
 * questions under the note's title, so that title is evidence for every row
 * naming the note (Grade 7 Technology Studies 7.1 has two rows on note 1.1)
 * and for no other. Word matching would send "1.6 Orthographic Drawing of a
 * Simple House" to the row "Orthographic Drawings".
 *
 * Rows are indexed rather than compared by name because a name is only unique
 * within its parent topic — Grade 7 Mathematics carries "Multiplication" under
 * both Fractions and Decimals.
 */
function attributeToRows(rows, items, getName) {
  const buckets = rows.map(() => [])
  if (!Array.isArray(items) || items.length === 0) return buckets
  const indexed = rows.map((row, index) => ({ row, index }))
  const exact = new Map()
  indexed.forEach(({ row, index }) => {
    const key = lower(row.name)
    if (key && !exact.has(key)) exact.set(key, index)
  })
  const byNote = new Map()
  indexed.forEach(({ row, index }) => {
    const key = lower(row.note)
    if (key) byNote.set(key, [...(byNote.get(key) || []), index])
  })

  for (const item of items) {
    const raw = getName(item)
    const name = lower(raw)
    // Filtered HERE rather than at each call site, so a quiz whose own `topic`
    // field says "General" is refused on the same terms as a topicScores key
    // that does. Both are the absence of a topic written down.
    if (!name || !isRealTopicKey(name)) continue
    if (byNote.has(name)) {
      for (const i of byNote.get(name)) buckets[i].push(item)
      continue
    }
    let index = exact.has(name) ? exact.get(name) : -1
    if (index < 0) {
      const candidates = indexed.filter(({ row }) => titlesMatch(row.name, raw))
      const hit = candidates.length > 0
        ? bestTitleMatch(candidates, raw, (c) => c.row.name)
        : null
      index = hit ? hit.index : -1
    }
    if (index >= 0) buckets[index].push(item)
  }
  return buckets
}

/**
 * The note a topic row opens.
 *
 * The plan names its own note, so that is looked up first and exactly — the
 * two Grade 7 Science "Fruits & Seeds" rows are different topics whose titles
 * share every meaningful word, and no similarity score can separate them.
 * Otherwise: an exact topic tag, an exact title, then a title containing the
 * row's name, then the shared fuzzy match. The term's notes are searched first and the whole
 * subject second, because a note filed under another term is still this
 * topic's note.
 */
function findNoteForRow(row, termNotes, subjectNotes, strandStems = []) {
  const name = clean(row?.name)
  if (!name) return null
  const needle = name.toLowerCase()
  const findIn = (pool) => {
    if (!Array.isArray(pool) || pool.length === 0) return null
    if (row.note) {
      const named = pool.find((n) => clean(n?.title) === row.note)
      if (named) return named
    }
    const fits = pool.filter((n) => !namesOtherStrand(row, n?.title, strandStems))
    if (fits.length === 0) return null
    return fits.find((n) => lower(n?.topic) === needle)
      // An exact title before a containing one: "Indirect Proportion"
      // contains "direct proportion", so the Direct Proportion row would
      // otherwise open whichever proportion note came first.
      || fits.find((n) => lower(n?.title) === needle)
      // The same for a numbered title: "2.1 Joining Materials" is the note of
      // that name, "2.4 Joining Materials by Nailing and with Screws" is not.
      || fits.find((n) => lower(n?.title).replace(/^\d+(?:\.\d+)*\s+/, '') === needle)
      || fits.find((n) => lower(n?.title).includes(needle))
      || bestTitleMatch(fits, name, (n) => n?.topic || n?.title)
      || null
  }
  return findIn(termNotes) || findIn(subjectNotes) || null
}

/** "Fractions" → "fraction", so a strand matches a title singular or plural. */
const strandStem = (strand) => lower(strand).replace(/s$/, '')

/** Every distinct parent-topic stem among the rows, for {@link namesOtherStrand}. */
function strandStemsOf(rows) {
  const stems = new Set()
  for (const row of rows) {
    const stem = typeof row?.strand === 'string' ? strandStem(row.strand) : ''
    if (stem.length >= 4) stems.add(stem)
  }
  return [...stems]
}

/**
 * Is this note plainly about a DIFFERENT parent topic than the row's?
 *
 * Sub-topic names repeat across parents: Grade 7 Mathematics has
 * "Multiplication" and "Division" under both Fractions and Decimals. Without
 * this, "Multiplication of Fractions" opened from the Decimals row too,
 * because its title contains the row's name. A note that names another
 * parent topic, and not the row's own, is left to that topic's rows. Titles
 * that name no parent topic are untouched, so other subjects match as before.
 */
function namesOtherStrand(row, title, stems) {
  const own = typeof row?.strand === 'string' ? strandStem(row.strand) : ''
  if (!own || stems.length < 2) return false
  const t = lower(title)
  if (t.includes(own)) return false
  return stems.some((stem) => stem !== own && t.includes(stem))
}

/**
 * The learner's mark for a finished attempt, or null when there isn't one.
 *
 * `finalScore` is authoritative only once marking has settled; `coerceResult`
 * reports null while a text answer is still awaiting the AI grader. A
 * provisional attempt is therefore evidence the learner STARTED the topic and
 * no evidence at all about how they did — which is exactly how it is treated
 * below. Reading the partial percentage instead would let a throttled grader
 * finish a topic on a mark nobody awarded.
 */
function settledScore(result) {
  if (!result) return null
  if (result.scoreStatus === 'provisional' || result.gradingStatus === 'pending') return null
  const value = Number.isFinite(Number(result.finalScore))
    ? Number(result.finalScore)
    : Number(result.percentage)
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null
}

/**
 * Every topic row for the term, each carrying the evidence behind its status.
 *
 * @param {object} args
 * @param {Array}  args.rows          from {@link buildSubjectTermRows}
 * @param {Array}  args.subjectNotes  published notes for the subject (all terms)
 * @param {Array}  args.termNotes     those of them filed under this term
 * @param {Array}  args.subjectQuizzes published quizzes for the subject
 * @param {Array}  args.results       the learner's results for this subject
 * @param {Array}  args.noteProgress  the learner's noteProgress docs
 */
export function buildSubjectTopics({
  rows = [], subjectNotes = [], termNotes = [], subjectQuizzes = [],
  results = [], noteProgress = [],
} = {}) {
  const readNoteIds = new Set()
  const openedNoteIds = new Set()
  for (const np of noteProgress) {
    if (!np?.noteId) continue
    openedNoteIds.add(np.noteId)
    if (np.status === 'completed') readNoteIds.add(np.noteId)
  }

  // Best settled mark per quiz, plus which quizzes were attempted at all —
  // an attempt still awaiting marking has no mark but is not nothing.
  const bestByQuizId = new Map()
  const attemptedQuizIds = new Set()
  // topicScores aggregated per free-text key, across every result for the
  // subject. Marks, not question counts: `computeQuizScore` weights by marks.
  const keyTotals = new Map()
  for (const r of results) {
    if (r?.quizId) {
      attemptedQuizIds.add(r.quizId)
      const score = settledScore(r)
      if (score != null) {
        const prev = bestByQuizId.get(r.quizId)
        if (prev == null || score > prev) bestByQuizId.set(r.quizId, score)
      }
    }
    const scores = r?.topicScores
    if (!scores || typeof scores !== 'object') continue
    for (const [key, value] of Object.entries(scores)) {
      const total = Number(value?.total)
      const correct = Number(value?.correct)
      if (!Number.isFinite(total) || total <= 0) continue
      const agg = keyTotals.get(key) || { correct: 0, total: 0 }
      agg.total += total
      agg.correct += Number.isFinite(correct) ? Math.max(0, correct) : 0
      keyTotals.set(key, agg)
    }
  }

  const strandStems = strandStemsOf(rows)
  const quizBuckets = attributeToRows(rows, subjectQuizzes, (q) => q?.topic)
  const keyBuckets = attributeToRows(
    rows,
    [...keyTotals.entries()].map(([key, agg]) => ({ key, ...agg })),
    (entry) => entry.key,
  )

  return rows.map((row, i) => {
    const noteTarget = findNoteForRow(row, termNotes, subjectNotes, strandStems)
    const noteRead = Boolean(noteTarget && readNoteIds.has(noteTarget.id))
    const noteOpened = Boolean(noteTarget && openedNoteIds.has(noteTarget.id))

    const topicQuizzes = quizBuckets[i]
    const quizScores = topicQuizzes
      .map((q) => bestByQuizId.get(q?.id))
      .filter((v) => v != null)
    const attemptedQuizCount = topicQuizzes.filter((q) => q?.id && attemptedQuizIds.has(q.id)).length

    const keyAgg = keyBuckets[i].reduce(
      (acc, entry) => ({ correct: acc.correct + entry.correct, total: acc.total + entry.total }),
      { correct: 0, total: 0 },
    )
    const keyScore = keyAgg.total > 0
      ? Math.round((keyAgg.correct / keyAgg.total) * 100)
      : null

    const scores = [...quizScores, ...(keyScore == null ? [] : [keyScore])]
    const bestScore = scores.length > 0 ? Math.max(...scores) : null
    const attempted = attemptedQuizCount > 0 || keyAgg.total > 0

    const completed = noteRead || (bestScore != null && bestScore >= TOPIC_PASS_MARK)
    const status = completed
      ? 'completed'
      : (noteOpened || attempted ? 'in-progress' : 'available')

    return {
      // Not the name: a sub-topic name is only unique within its parent, and
      // two siblings sharing a React key leave the previous term's rows
      // standing when the learner switches tab.
      key: `${i}:${row.strand || ''}:${row.name}`,
      name: row.name,
      icon: row.icon,
      strand: row.strand,
      tone: row.tone,
      planned: row.planned,
      position: i + 1,
      subtopics: Array.isArray(row.subtopics) ? row.subtopics : [],
      noteTarget,
      noteRead,
      noteOpened,
      quizCount: topicQuizzes.length,
      hasQuiz: topicQuizzes.length > 0,
      attemptedQuizCount,
      bestScore,
      status,
      // Is there anything to DO here? A row with neither a note nor a quiz
      // cannot be progressed through, so it must not be counted as material
      // the learner has failed to cover.
      //
      // Evidence counts as material, and that clause is load-bearing rather
      // than generous: a learner who has answered questions on a topic
      // demonstrably had something to answer. Without it, a quiz unpublished
      // since the attempt — or a truncated catalogue read — would erase a real
      // score and report the subject as "coming soon".
      hasMaterial: Boolean(noteTarget) || topicQuizzes.length > 0 || noteOpened || attempted,
    }
  })
}

/**
 * The curriculum id for a subject as a note or quiz stores it.
 *
 * Stored values are the display label ("Integrated Science") on most
 * documents and the id ("science") on some older ones; the term plan is keyed
 * by id. Null when the value names no subject in the catalogue.
 */
export function subjectIdOf(value) {
  const raw = clean(value)
  if (!raw) return null
  const label = normalizeSubject(raw)
  const hit = SUBJECTS.find((s) => s.id === raw.toLowerCase() || s.label === label)
  return hit ? hit.id : null
}

/**
 * A subject's notes in the order the year teaches them.
 *
 * The order is the subject screen's own: Term 1's rows, then Term 2's, then
 * Term 3's, each row resolved to its note by the same {@link findNoteForRow}
 * the screen uses, so "next" here is the row below on that screen. A note no
 * row opens (a study-tips note, say) is not in the list, and a note is listed
 * once even when an unplaced row repeats on every term. `strand` and `icon` are
 * the heading and the small picture the screen gives that row, or null.
 *
 * @returns {Array<{id:string,title:string,topic:string,term:number,strand:string|null,icon:string|null}>}
 */
export function orderSubjectNotes({ subjectId, grade, notes = [] } = {}) {
  if (!subjectId || !Array.isArray(notes) || notes.length === 0) return []
  const subjectNotes = notes.filter((n) => n?.id && n.noteFormat)
  const seen = new Set()
  const out = []
  for (const term of [1, 2, 3]) {
    const { rows } = buildSubjectTermRows({ subjectId, grade, term })
    const stems = strandStemsOf(rows)
    const termNotes = subjectNotes.filter((n) => {
      const t = normalizeTerm(n.term)
      return t == null || t === term
    })
    for (const row of rows) {
      const note = findNoteForRow(row, termNotes, subjectNotes, stems)
      if (!note || seen.has(note.id)) continue
      seen.add(note.id)
      out.push({
        id: note.id, title: clean(note.title) || row.name, topic: row.name, term,
        strand: row.strand || null, icon: row.icon || null,
      })
    }
  }
  return out
}

/**
 * Answers "which term is this note taught in?" for one grade's notes: the
 * note's own term, else the term of the topic row that opens it, else null when
 * neither says. Each subject's order is worked out once.
 *
 * @returns {(noteId: string) => (number|null)}
 */
export function noteTermLookup({ grade, notes = [] } = {}) {
  const byId = new Map((Array.isArray(notes) ? notes : []).filter((n) => n?.id).map((n) => [n.id, n]))
  const orders = new Map()
  return (noteId) => {
    const note = byId.get(noteId)
    if (!note) return null
    const own = normalizeTerm(note.term)
    if (own) return own
    const subjectId = subjectIdOf(note.subject)
    if (!subjectId) return null
    if (!orders.has(subjectId)) {
      orders.set(subjectId, orderSubjectNotes({
        subjectId, grade, notes: [...byId.values()].filter((n) => subjectIdOf(n.subject) === subjectId),
      }))
    }
    return orders.get(subjectId).find((n) => n.id === noteId)?.term ?? null
  }
}

/**
 * Notes no topic row opens, on any term's tab: a study-tips note, or one
 * published under a title no row matches. The subject screen lists them, so a
 * published note is never missing from its own subject.
 */
export function notesWithoutRow({ subjectId, grade, notes = [] } = {}) {
  const list = (Array.isArray(notes) ? notes : []).filter((n) => n?.id && n.noteFormat)
  const placed = new Set(orderSubjectNotes({ subjectId, grade, notes: list }).map((n) => n.id))
  return list.filter((n) => !placed.has(n.id))
}

/**
 * A term's rows in the order the subject screen shows them.
 *
 * `rows`: the topics whose note can be opened, in plan order, then any other
 * topic the learner already has a mark in, so work they did is never folded
 * away. `soon`: the rest, for one closed "Coming soon" row. `current` marks
 * the first unfinished topic that opens; it is for display only and changes no
 * status. The percentage counts exactly `rows`, never `soon`.
 */
export function arrangeTopicRows(topics = []) {
  const list = Array.isArray(topics) ? topics : []
  const ready = list.filter((t) => topicOpenTarget(t))
  const rest = list.filter((t) => !topicOpenTarget(t))
  const currentIdx = ready.findIndex((t) => t.status !== 'completed')
  return {
    rows: [
      ...ready.map((t, i) => ({ ...t, current: i === currentIdx })),
      ...rest.filter(isReadyTopic),
    ],
    soon: rest.filter((t) => !isReadyTopic(t)),
    readyCount: ready.length,
  }
}

/**
 * Which term should a subject open on?
 *
 * The term the learner is on when something there can be opened; otherwise the
 * nearest term where something can (the earlier one when two are as near,
 * because it is already taught). When nothing opens in any term, the preferred
 * term. The subject screen and the Notes hub both ask this, so a subject opens
 * on the same tab from either. A term the learner picked themselves, or one
 * named in the address, is the caller's to obey: do not ask.
 *
 * @param {object} args
 * @param {Object<string, Array>} args.rowsByTerm  `{ 1: rows, 2: rows, 3: rows }`,
 *   each list whatever the caller shows under that term. Keys may be numbers
 *   or strings; a missing term counts as empty.
 * @param {string|number} args.preferredTerm  1, 2 or 3 ('Term 2' also reads)
 * @param {(row: any) => boolean} [args.canOpen]  does this row open something?
 *   Defaults to the subject screen's rule: the row has a note.
 * @returns {string} '1', '2' or '3'
 */
export function bestOpenTerm({ rowsByTerm = {}, preferredTerm, canOpen } = {}) {
  const wanted = normalizeTerm(preferredTerm) || 1
  const opens = typeof canOpen === 'function' ? canOpen : (row) => Boolean(topicOpenTarget(row))
  const best = [1, 2, 3]
    .filter((t) => (rowsByTerm?.[t] || []).some((row) => opens(row)))
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b)[0]
  return String(best || wanted)
}

/**
 * The note to read after `currentId`: the first one later in the order that
 * the learner has not finished. Null when the current note is not in the
 * order (so there is no "next" to speak of) or nothing unread follows it. It
 * never wraps round to an earlier note.
 */
export function nextNoteInOrder({ ordered = [], currentId, completedIds } = {}) {
  const list = Array.isArray(ordered) ? ordered : []
  const at = list.findIndex((n) => n.id === currentId)
  if (at < 0) return null
  const done = completedIds instanceof Set ? completedIds : new Set(completedIds || [])
  return list.slice(at + 1).find((n) => !done.has(n.id)) || null
}

/** "5.2 Electric Circuits" → [5, 2]; null when the title carries no number. */
function sectionNumberOf(title) {
  const m = /^\s*(\d+(?:\.\d+)*)(?=\s|$)/.exec(String(title || ''))
  return m ? m[1].split('.').map(Number) : null
}

function compareSections(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const d = (a[i] ?? -1) - (b[i] ?? -1)
    if (d !== 0) return d
  }
  return 0
}

/**
 * The next note for a learner who has just finished `currentId`.
 *
 * Two orders, and which one applies is decided by the note itself:
 *
 *   • a note filed under a section number ("4.2 Pollination…") is followed by
 *     the next number up. The numbers are the textbook's contents page, which
 *     is what the owner's term plan was allocated from, and they cover every
 *     numbered note — the plan for a subject without an authored allocation is
 *     derived from the catalogue and resolves only some notes, so following it
 *     would skip from 4.1 to 6.4.
 *   • a note with no number follows the term plan ({@link orderSubjectNotes}).
 *
 * `notes` is the subject's published notes for the grade. Null when the
 * current note is not among them, is in neither order, or is the last unread.
 */
export function nextSubjectNote({ subjectId, grade, notes = [], currentId, completedIds } = {}) {
  const pool = (Array.isArray(notes) ? notes : []).filter((n) => n?.id && n.noteFormat)
  const current = pool.find((n) => n.id === currentId)
  if (!current) return null
  let ordered
  if (sectionNumberOf(current.title)) {
    ordered = pool
      .map((n) => ({ id: n.id, title: clean(n.title), section: sectionNumberOf(n.title) }))
      .filter((n) => n.section)
      .sort((a, b) => compareSections(a.section, b.section) || a.title.localeCompare(b.title))
  } else {
    ordered = orderSubjectNotes({ subjectId, grade, notes: pool })
  }
  const next = nextNoteInOrder({ ordered, currentId, completedIds })
  return next ? { id: next.id, title: next.title } : null
}

/**
 * Fold the term's topics into the one verdict both screens print.
 *
 * `percent` is `done / total` over the term's ready topics ({@link countedTopics}),
 * by the owner's decision of 2026-12-24: topics nobody can open yet do not hold a
 * learner's number down. It can therefore drop when new notes are published.
 * `total` is that count wherever there is a measurement, and every row of the
 * term otherwise; `coming` is how many rows are not ready. When nothing at all is published for the term
 * there is no measurement to make and `percent` is **null**, not 0: "we have
 * not built this yet" and "you have not started it" are different facts and
 * the row says which one it is.
 */
export function summariseSubjectProgress(topics = [], { materialsKnown = true } = {}) {
  const list = Array.isArray(topics) ? topics : []
  const counted = countedTopics(list)
  const done = list.filter((t) => t.status === 'completed').length
  const inProgress = list.filter((t) => t.status === 'in-progress').length
  const withMaterial = list.filter((t) => t.hasMaterial).length
  const touched = done + inProgress

  let state
  if (list.length === 0) state = 'no-topics'
  // A read that FAILED is not a catalogue that is empty. Reporting "material
  // coming soon" because the notes query was denied, or came back short, is
  // the same class of mistake this whole module exists to remove — an absence
  // of evidence rendered as a finding. The row says nothing instead.
  else if (withMaterial === 0) state = materialsKnown ? 'no-material' : 'unknown'
  else if (touched === 0) state = 'not-started'
  else if (done >= counted.length) state = 'complete'
  else state = 'in-progress'

  const measurable = state === 'not-started' || state === 'in-progress' || state === 'complete'

  const total = measurable ? counted.length : list.length

  return {
    total,
    coming: list.length - counted.length,
    done,
    inProgress,
    touched,
    withMaterial,
    state,
    measurable,
    started: touched > 0,
    percent: measurable ? Math.round((done / total) * 100) : null,
  }
}

/**
 * Rows + statuses + verdict in one call — what both screens actually use.
 *
 * The caller filters `results`, `subjectNotes` and `subjectQuizzes` to the
 * subject (each screen already knows how it stores a subject) and hands over
 * the same shapes. Everything downstream of that is this module's, so home and
 * the subject screen cannot arrive at different numbers.
 */
export function computeSubjectProgress({
  subjectId, grade, term,
  subjectNotes = [], termNotes = [], subjectQuizzes = [],
  results = [], noteProgress = [], materialsKnown = true,
} = {}) {
  const { rows, planSource, hasPlan, unplacedCount, catalogueTopics } =
    buildSubjectTermRows({ subjectId, grade, term, quizzes: subjectQuizzes })
  const topics = buildSubjectTopics({
    rows, subjectNotes, termNotes, subjectQuizzes, results, noteProgress,
  })
  return {
    topics,
    summary: withNotesElsewhere(
      summariseSubjectProgress(topics, { materialsKnown }),
      { subjectNotes, term },
    ),
    planSource,
    hasPlan,
    unplacedCount,
    catalogueTopics,
  }
}

/**
 * A term with nothing published is not a subject with nothing published.
 *
 * Between terms Home measures the term that just closed (Term 3), and every
 * Grade 7 Mathematics note is a Term 1 fractions note. The term's rows found
 * no note, the subject read 'no-material', and Home printed "Material coming
 * soon" over a subject whose Notes card listed eight notes. That was true of
 * Term 3 and false of the subject, and the learner reads it as the subject.
 *
 * So when the term has nothing but the subject has notes filed under other
 * terms, the verdict becomes 'notes-elsewhere' and names those terms. The
 * percentage stays null: there is still nothing in THIS term to measure.
 */
function withNotesElsewhere(summary, { subjectNotes = [], term } = {}) {
  if (!summary || summary.state !== 'no-material') return summary
  const notes = (Array.isArray(subjectNotes) ? subjectNotes : []).filter((n) => n && n.id)
  if (notes.length === 0) return summary
  const active = normalizeTerm(term)
  const terms = [...new Set(notes.map((n) => normalizeTerm(n.term)).filter((t) => t != null && t !== active))]
    .sort((a, b) => a - b)
  return { ...summary, state: 'notes-elsewhere', notesElsewhereTerms: terms }
}

/** "Term 1", "Terms 1 and 2", "Terms 1, 2 and 3". */
function termsPhrase(terms) {
  if (terms.length === 1) return `Term ${terms[0]}`
  return `Terms ${terms.slice(0, -1).join(', ')} and ${terms[terms.length - 1]}`
}

/**
 * The one line the home row prints under a subject name.
 *
 * It states the term, the topic count the percentage is measured against, and
 * — only once there is something true to say — how far through it the learner
 * is. The states are separate strings rather than a percentage with a caveat,
 * because "0%" and "nothing published yet" render identically as an empty bar
 * and mean opposite things.
 */
export function subjectRowMeta({ term, summary } = {}) {
  const { line, status } = subjectRowParts({ term, summary })
  return [line, status].filter(Boolean).join(' · ')
}

/**
 * The same verdict as `subjectRowMeta`, split in two for the home row.
 *
 * `line` is the term and the count ("Term 3 · 5 topics", or "Term 3 · 2 of 6
 * topics done"); `status` is the word that goes on its own line under it
 * ("Material coming soon", "Not started"), or null when the line already says
 * everything. Home prints them on two lines so every card reads the same
 * way — the count first, the status below — instead of some cards running
 * the status on beside the count. `subjectRowMeta` is built FROM this, so the
 * one-line and two-line forms cannot drift apart.
 */
export function subjectRowParts({ term, summary } = {}) {
  const s = summary || {}
  const termLabel = term ? `Term ${term}` : null
  const topicWord = s.total === 1 ? 'topic' : 'topics'
  const join = (...parts) => parts.filter(Boolean).join(' · ')
  if (s.state === 'no-topics') return { line: join(termLabel), status: 'Topics coming soon' }
  // Nothing is claimed about a subject whose catalogue could not be read.
  if (s.state === 'unknown') return { line: join(termLabel, `${s.total} ${topicWord}`), status: null }
  if (s.state === 'no-material') return { line: join(termLabel, `${s.total} ${topicWord}`), status: 'Material coming soon' }
  if (s.state === 'notes-elsewhere') {
    const terms = Array.isArray(s.notesElsewhereTerms) ? s.notesElsewhereTerms : []
    return {
      line: join(termLabel, `${s.total} ${topicWord}`),
      status: terms.length > 0 ? `Notes in ${termsPhrase(terms)}` : 'Notes in other terms',
    }
  }
  if (s.state === 'not-started') return { line: join(termLabel, `${s.total} ${topicWord}`), status: 'Not started' }
  return { line: join(termLabel, `${s.done} of ${s.total} ${topicWord} done`), status: null }
}

/**
 * Has this subject got nothing to open yet?
 *
 * True only for the two states that SAY so — nothing published, or no topics
 * at all. A catalogue that could not be read ('unknown') is not an empty one,
 * and is not quietened on the strength of a failed read.
 */
export function isQuietSubject(summary) {
  const state = summary && summary.state
  return state === 'no-material' || state === 'no-topics'
}

/**
 * Home's subject order: subjects with something to open first, then the ones
 * whose material is still coming. Stable — within each group the grade's own
 * subject order is kept — and each entry carries `slot`, its place in the
 * grade's list, so a subject keeps its own colour wherever it lands.
 */
export function orderSubjectsForHome(subjects = []) {
  const list = (Array.isArray(subjects) ? subjects : []).map((s, slot) => ({ ...s, slot }))
  return [
    ...list.filter((s) => !isQuietSubject(s)),
    ...list.filter((s) => isQuietSubject(s)),
  ]
}

/**
 * A subject's rows under strand headings ("Fractions", "Ratio and Proportion"),
 * in the order they came. Headings are used only when every strand's rows sit
 * together and one of them has more than one row; otherwise there is a single
 * group with no heading and each row says its own strand.
 *
 * @param {Array<{strand?: string}>} rows
 * @returns {Array<{heading: string|null, rows: Array}>}
 */
export function strandGroups(rows) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) return []
  const groups = []
  for (const row of list) {
    const strand = String(row?.strand || '').trim()
    const last = groups[groups.length - 1]
    if (last && last.heading === strand) last.rows.push(row)
    else groups.push({ heading: strand, rows: [row] })
  }
  const together = groups.length > 1
    && groups.every((g) => g.heading)
    && new Set(groups.map((g) => g.heading)).size === groups.length
    && groups.some((g) => g.rows.length > 1)
  return together ? groups : [{ heading: null, rows: list }]
}
