/**
 * learnerHomeCore — pure decision logic for the learner home experience.
 *
 * Everything here is deliberately dependency-free (no React, no Firebase,
 * no browser globals) so it runs under plain `node` in
 * `scripts/test-learner-home-core.mjs` and stays honest about inputs:
 * every function takes plain data and returns plain data. The
 * useLearnerDashboard hook is the only place that knows where the data
 * comes from (Firestore / localStorage / config).
 */

import { isMockPaperRecord } from '../../../utils/paperProvenance.js'
import { normalizeSubject } from '../../../config/curriculum.js'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { bareTopic, practiceQuizPath, topicKey } from '../../../shared/utils/topicQuizLinks.js'

// ── Greeting ────────────────────────────────────────────────────────

export function getGreeting(hour) {
  const h = Number.isFinite(hour) ? hour : 12
  if (h >= 5 && h < 12) return 'Good morning'
  if (h >= 12 && h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function firstNameOf(displayName) {
  if (typeof displayName !== 'string') return ''
  const trimmed = displayName.trim()
  if (!trimmed) return ''
  return trimmed.split(/\s+/)[0]
}

/**
 * What the app calls this learner: the name they asked for in Name & avatar,
 * otherwise their first name. The leaderboards do not use it — the server
 * builds that name from the full name (publicLearnerName).
 */
export function greetingNameOf(profile) {
  const chosen = typeof profile?.preferredName === 'string' ? profile.preferredName.replace(/\s+/g, ' ').trim() : ''
  return chosen || firstNameOf(profile?.displayName)
}

// ── Active term resolution ──────────────────────────────────────────
//
// Fallback order (spec §8): school-configured term → MoE/platform
// calendar → the term the calendar most recently CLOSED → learner's last
// selected term → Term 1. Never hard-coded.
//
// `holidayTerm` is the rung that was missing, and its absence was not a
// rare edge: `getActiveTerm` reports nothing on every day between terms,
// which in 2026 is 31 days between Term 2 and Term 3 alone. Without it the
// chain fell past a stale device-local `savedTerm` to the Term 1 default,
// so for a month a year every learner's home and every subject page
// scoped to January's topics — in August, with no way to tell that the
// answer was a fallback rather than the calendar's.
//
// It sits ABOVE `savedTerm` because the calendar knows today's date and
// `savedTerm` is a localStorage value that may be months old. It stays
// BELOW `calendarTerm` because a term in session outranks one that ended.
// The Term 1 default survives underneath, and is still right where it now
// fires: a date before the calendar's first term has no closed term to
// name, and Term 1 is what comes next.

export function resolveActiveTerm({ schoolTerm, calendarTerm, holidayTerm, savedTerm } = {}) {
  const valid = (t) => Number.isInteger(t) && t >= 1 && t <= 3
  if (valid(schoolTerm)) return { term: schoolTerm, source: 'school' }
  if (valid(calendarTerm)) return { term: calendarTerm, source: 'calendar' }
  if (valid(holidayTerm)) return { term: holidayTerm, source: 'holiday' }
  if (valid(savedTerm)) return { term: savedTerm, source: 'saved' }
  return { term: 1, source: 'default' }
}

/**
 * Split a `getMostRecentTerm()` reading into the two inputs above.
 *
 * Three screens resolve the term — Home, the subject page and the profile
 * — and each used to inline `getActiveTerm()?.term?.number ?? null`. That
 * is the shape a fourth caller copies, and it is how one of them would
 * keep the old behaviour after the other two were fixed. One adapter, so
 * the reading is turned into inputs the same way everywhere.
 *
 * @param {{term?: {number?: number}, phase?: string}|null} recent
 */
export function calendarTermInputs(recent) {
  const number = recent?.term?.number ?? null
  if (number == null) return { calendarTerm: null, holidayTerm: null }
  return recent.phase === 'holiday'
    ? { calendarTerm: null, holidayTerm: number }
    : { calendarTerm: number, holidayTerm: null }
}

/**
 * The term Home's "My subjects" cards count.
 *
 * In term time it is the running term. In the holiday it is the term about
 * to OPEN, the owner's choice of 2026-12-20 ("Yes, count Term 1"): counting
 * the term that just closed made Home read Integrated Science "Not started"
 * and Social Studies 0% beside Notes' 3/10 and 1/5, and called Mathematics
 * "coming soon" because all its notes are Term 1 notes.
 *
 * Only the cards move. `activeTerm` itself still names the closed term,
 * because the Holiday revision card is about what was just taught.
 *
 * @param {{term:number, source:string}} activeTerm  resolveActiveTerm()
 * @param {{nextTerm?: {termNumber?: number}}|null} calendar  resolveLearnerCalendar()
 */
export function subjectsTermFor(activeTerm, calendar) {
  const term = activeTerm?.term
  if (activeTerm?.source !== 'holiday') return term
  const next = calendar?.nextTerm?.termNumber
  return Number.isInteger(next) && next >= 1 && next <= 3 ? next : term
}

/**
 * The one-line note under the subject page's term tabs.
 *
 * The holiday case is why this is a function rather than a ternary at the
 * call site: with the term resolved to the one that just closed, the
 * "same term" branch would otherwise read "This term — keep going!" while
 * the school is shut, which is the same wrong answer the term fallback
 * used to give, only in words.
 *
 * `opensIn` is the calendar's next-term reading — `{ termNumber, phrase }`,
 * e.g. `{ termNumber: 3, phrase: 'in 18 days' }` — and it upgrades exactly
 * one branch: the term that is about to START says WHEN instead of the
 * indefinite "starts later". The argument is a pre-built phrase rather than
 * a date so this module stays free of the calendar; the page reads the
 * calendar once and hands the answer down.
 */
export function termNoteFor({ term, activeTerm, source, opensIn } = {}) {
  if (!Number.isInteger(term) || !Number.isInteger(activeTerm)) return ''
  // The calendar's answer OUTRANKS the numeric comparison, and the January
  // rollover is why. In the holiday after Third Term the resolved term is 3,
  // so `1 < 3` used to declare Term 1 "finished" on 5 January — six days
  // before it opens. Term numbers only order within a year; the next term
  // does not, so where the calendar has named one, it wins.
  if (opensIn && opensIn.termNumber === term && opensIn.phrase) {
    return `Term ${term} opens ${opensIn.phrase} — you can read ahead.`
  }
  if (term < activeTerm) return `Term ${term} is finished — revise any topic, any time.`
  if (term > activeTerm) return `Term ${term} starts later — but you can read ahead.`
  if (source === 'holiday') return `Term ${term} is finished — the holiday is a good time to revise it.`
  return 'This term — keep going!'
}

// ── What a topic row opens ──────────────────────────────────────────
//
// ONE rule, because the bug was two of them disagreeing: `openTopic`
// checked `noteTarget` and returned silently without it, while the row
// rendered as a `<button>` regardless and only mentioned the absence in a
// sub-line. So a topic with no note published was a full-size tap target
// that did nothing and said nothing when tapped — and with the note
// library near-empty, that was most of the list.
//
// Returning the destination rather than a boolean is what keeps them in
// step: the row asks whether there is one, `openTopic` navigates to it,
// and neither can drift from the other. It is also where a second kind of
// destination would go if the owner ever wants one — a topic's practice
// quiz is the obvious candidate, and is deliberately NOT wired here,
// because the subject page has no quiz surface by design (see the page's
// docblock: the per-topic Quiz / Lessons / Past Qs buttons were removed
// on purpose, and re-opening that route through the row is a design
// decision, not a bug fix).

export function topicOpenTarget(topic) {
  const noteId = topic?.noteTarget?.id
  if (!noteId) return null
  return { kind: 'note', id: noteId, path: `/notes/${noteId}` }
}

/**
 * Is this topic ready for a learner?
 *
 * Ready means it opens something, or the learner already has work in it, so
 * what they did is never left out. These are the rows the subject screen lists;
 * the rest sit under its closed "Coming soon" row.
 */
export function isReadyTopic(topic) {
  return Boolean(topicOpenTarget(topic))
    || topic?.status === 'completed' || topic?.status === 'in-progress'
}

/**
 * The topics a subject's numbers are counted over: only the ready ones (owner,
 * 2026-12-24). A learner who has done everything there is to do reads 100%, not
 * the share of a syllabus that is still being written. When no topic of the
 * term has a note, every topic with a quiz or a mark counts instead: one passed
 * quiz must not read as the whole subject while other quizzes are waiting.
 */
export function countedTopics(topics) {
  const list = (Array.isArray(topics) ? topics : []).filter(Boolean)
  return list.some((t) => topicOpenTarget(t))
    ? list.filter(isReadyTopic)
    : list.filter((t) => t.hasMaterial)
}

/** Normalize a term value from Firestore docs ('Term 1', '1', 1) → 1|2|3|null */
export function normalizeTerm(value) {
  if (value == null) return null
  if (Number.isInteger(value)) return value >= 1 && value <= 3 ? value : null
  const m = String(value).match(/([123])/)
  return m ? Number(m[1]) : null
}

// ── Learning resume selection ───────────────────────────────────────
//
// "Continue where you left off" resumes READING:
//   1. recently opened note      (noteProgress in-progress, then opened)
//   2. in-progress lesson        (the legacy slide player)
//   3. recommended next current-term item
//
// QUIZZES ARE NOT RESUMED HERE, and that is the fix rather than an
// omission. The card used to rank an in-progress quiz above every note,
// so a learner who had never deliberately opened one was met with
// "5.5 Metals and Non-metals — Practice Quiz · Continue quiz" on their
// home screen — a half-finished quiz session, surfaced as the single
// thing the app thought they were in the middle of. The prototype's card
// is a note ("1.1 The Digestive System · Continue learning"), and quizzes
// have their own front door in Today's Quiz. One card, one meaning.
//
// Each candidate: { kind, id, title, subject, grade, term, topic, percent,
//                   openedAt (ms), status }
// `grade` on the candidate must match the learner's grade — wrong-grade,
// completed, or unpublished candidates are filtered here.

const RESUME_PRIORITY = ['note', 'lesson', 'recommended']

/** Kinds this card will never resume into. See above. */
const RESUME_EXCLUDED_KINDS = new Set(['quiz', 'assignment'])

// "Left off" has to mean the learner actually READ something (2026-12-12).
// Opening a note writes an in-progress record at 0% before a single line is
// read, so a stray tap — or a note that fits on one screen — used to become
// "Continue where you left off". Three rules close that:
//   • real progress: at least this much scrolled/viewed (a bare open is not it)
//   • real content:  a note with nothing in it has nothing to continue into
//   • recent:        a record untouched for a month is history, not a thread
// `recommended` candidates are suggestions, not resumes, so none of the
// engagement rules apply to them.
export const MIN_RESUME_PERCENT = 5
export const RESUME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/**
 * The most noteProgress records or marked exams read for one learner.
 *
 * Those reads filter on equality alone, so Firestore answers in order of
 * document id, not date, and a limit a learner can pass drops whichever records
 * sort last, the newest among them. This is above what anyone holds (Grade 7 has
 * about 105 notes), and only records that exist are paid for.
 */
export const LEARNER_RECORDS_LIMIT = 300

/**
 * How many sections of a note a learner without premium may read. The reader's
 * own FREE_NOTE_SECTIONS (features/notes/lib/notePreview.js), held to it by
 * test:learner-home.
 */
export const FREE_NOTE_SECTIONS = 2

/**
 * Has a learner without premium opened the last section of this note they can
 * open? `np` is a noteProgress record: the reader stores a section as reached
 * when it is opened, not when it is read, and the WHOLE note's section count.
 * Such a note is never "completed", so without this Home would offer the same
 * locked note every day.
 */
export function freePartDone(np) {
  if (!np || np.status === 'completed') return false
  const step = Number(np.step)
  return Number(np.maxStep) > FREE_NOTE_SECTIONS && Number.isFinite(step) && step >= FREE_NOTE_SECTIONS
}

/**
 * Does a catalogue document hold anything a learner can read? Mirrors the
 * body field each note format actually stores (see features/notes/lib/
 * firestore.js). Unknown shapes return true: refusing to resume a note we
 * merely failed to recognise would hide real work, whereas an empty note is
 * caught by its own format's field being blank.
 *
 * An entry from the grade's notes list carries no body, only the server's
 * answer to this question (`hasContent`, functions/notesIndexHelpers.js, whose
 * test holds the two to the same rules).
 */
export function noteHasReadableContent(doc) {
  if (!doc || typeof doc !== 'object') return false
  if (typeof doc.hasContent === 'boolean') return doc.hasContent
  // Visible text = a non-space character at the start or straight after a
  // tag's `>`; or an embedded figure. Tests only, never rewrites the string.
  const nonBlank = (v) => typeof v === 'string'
    && (/(^|>)\s*[^<\s]/.test(v) || /<(img|svg|video|iframe|table)\b/i.test(v))
  switch (doc.noteFormat) {
    case 'rich_text': return nonBlank(doc.content)
    case 'study': return Array.isArray(doc.blocks) && doc.blocks.length > 0
    case 'visual_slides': return Boolean(doc.deck)
      && (Array.isArray(doc.deck.slides) ? doc.deck.slides.length > 0 : true)
    case 'file': return Boolean(doc.fileUrl)
    case 'slides':
    case undefined:
    case null:
      return Array.isArray(doc.slides) ? doc.slides.length > 0 : nonBlank(doc.content) || Boolean(doc.deck) || Array.isArray(doc.blocks)
    default: return true
  }
}

/** A slide lesson (not a reading note) with slides in it: a full document, or a
 * notes-list entry, which counts the slides instead of holding them. */
export function isSlideLesson(doc) {
  if (!doc || doc.noteFormat) return false
  return Array.isArray(doc.slides) ? doc.slides.length > 0 : Number(doc.slideCount) > 0
}

export function pickLearningResume(candidates, { grade, now } = {}) {
  if (!Array.isArray(candidates)) return null
  const eligible = candidates.filter((c) => {
    if (!c || !c.kind || !c.id) return false
    if (RESUME_EXCLUDED_KINDS.has(c.kind)) return false
    if (c.status === 'completed' || (Number(c.percent) || 0) >= 100) return false
    if (c.unpublished) return false
    // A free learner has read every section they can open.
    if (c.freePartDone) return false
    if (grade != null && c.grade != null && String(c.grade) !== String(grade)) return false
    if (c.kind !== 'recommended') {
      if (c.empty) return false
      if ((Number(c.percent) || 0) < MIN_RESUME_PERCENT) return false
      // Staleness is judged only when the caller supplies a clock, so a
      // pure call with synthetic timestamps stays deterministic.
      if (Number.isFinite(now) && c.openedAt && now - c.openedAt > RESUME_MAX_AGE_MS) return false
    }
    return true
  })
  if (!eligible.length) return null
  const rank = (c) => {
    const idx = RESUME_PRIORITY.indexOf(c.kind)
    return idx === -1 ? RESUME_PRIORITY.length : idx
  }
  eligible.sort((a, b) => {
    const byKind = rank(a) - rank(b)
    if (byKind !== 0) return byKind
    return (b.openedAt || 0) - (a.openedAt || 0)
  })
  return eligible[0]
}

// ── Start here / Up next ────────────────────────────────────────────
//
// When there is nothing honest to RESUME, the card still has a job: point at
// the next thing worth reading. It is never labelled "continue" — the learner
// was not there — and it is drawn only from the same per-subject term topic
// lists the subject screen renders (`subjectProgressCore.buildSubjectTopics`),
// so the card and the subject page cannot disagree about which topic is next.
//
// A topic qualifies when:
//   • it has a note, and that note has readable content (never an empty stub)
//   • the learner has not done it: note not read to the end, no quiz attempt
//     on it. A note merely OPENED still qualifies — opening is not reading,
//     which is the same rule the resume pick now follows.
//
// Which subject:
//   1. subjects the learner is already working in (something done or in
//      progress), most recently active first — "Up next" continues a journey;
//   2. then untouched subjects in the grade's own subject order — "Start here".
// Within a subject, the first qualifying topic in the term's order.

/**
 * @param {Array<{id: string, label: string, topics: Array, lastActivityAt?: number}>} subjects
 *   in the grade's display order; `topics` from computeSubjectProgress.
 * @param {{skipNoteIds?: Set<string>}} [options] notes a free learner has read
 *   as far as they can (`freePartDone`).
 * @returns {null | {kind: 'start', reason: 'next'|'first', id: string, title: string,
 *   topicName: string, subjectId: string, subjectLabel: string, position: number, total: number}}
 */
export function pickStartHere(subjects, { skipNoteIds = new Set() } = {}) {
  if (!Array.isArray(subjects)) return null
  const startable = (t) => Boolean(t)
    && !skipNoteIds.has(t.noteTarget?.id)
    && t.status !== 'completed'
    && !t.noteRead
    && !(t.attemptedQuizCount > 0)
    && !(Number.isFinite(t.bestScore))
    && Boolean(t.noteTarget?.id)
    && noteHasReadableContent(t.noteTarget)

  const withIndex = subjects
    .map((s, order) => ({ s, order }))
    .filter(({ s }) => s && Array.isArray(s.topics) && s.topics.length > 0)
  const engaged = (s) => s.topics.some((t) => t.status === 'completed' || t.status === 'in-progress')
  withIndex.sort((a, b) => {
    const ea = engaged(a.s) ? 1 : 0
    const eb = engaged(b.s) ? 1 : 0
    if (ea !== eb) return eb - ea
    if (ea && eb) {
      const byRecent = (Number(b.s.lastActivityAt) || 0) - (Number(a.s.lastActivityAt) || 0)
      if (byRecent !== 0) return byRecent
    }
    return a.order - b.order
  })

  for (const { s } of withIndex) {
    const index = s.topics.findIndex(startable)
    if (index < 0) continue
    const topic = s.topics[index]
    const counted = countedTopics(s.topics)
    const doneBefore = s.topics.slice(0, index).some((t) => t.status === 'completed')
    return {
      kind: 'start',
      reason: doneBefore ? 'next' : 'first',
      id: topic.noteTarget.id,
      title: topic.noteTarget.title || topic.name,
      topicName: topic.name,
      subjectId: s.id,
      subjectLabel: s.label,
      // Counted over the ready topics, as the subject row and percentage are.
      position: counted.indexOf(topic) + 1,
      total: counted.length,
    }
  }
  return null
}

// ── Holiday revision ────────────────────────────────────────────────
//
// Between terms the app is scoped to the term that just closed, and the
// holiday is when a learner has time to go back over it. This picks a short
// list of what is worth going back to, from data Home has already loaded:
//
//   1. topics the learner scored under 60% on in quizzes (extractWeakTopics),
//      weakest first — these open Take a quiz on that topic;
//   2. topics of the closed term that were started and not finished;
//   3. topics of the closed term never opened, that have a note to read.
//
// One item per subject first, so three items are not three Maths topics; the
// rest fill any space left. Weak topics come from ALL of the learner's quizzes,
// not only the closed term's, so every row carries its own term (null when it
// is not known) and the card never claims one term for the list. Nothing is
// invented: outside a holiday, or with no term behind it, or with no topics and
// no weak areas, or for a learner who has not studied anything yet, there is no
// plan. That last one already has "Start here" on the page.

const HOLIDAY_ITEMS = 3

/** A quiz score in words a learner can use: the number stays true, and it points forward. */
export function quizScoreSaid(percent) {
  const p = Math.round(Math.min(Math.max(Number(percent) || 0, 0), 100))
  if (p === 0) return 'Get your first marks'
  if (p < 40) return `${p}% so far, keep going`
  if (p < 50) return `${p}%, nearly halfway`
  return p === 50 ? '50%, halfway there' : `${p}%, more than halfway`
}

/**
 * @param {object} args
 * @param {{phase?: string, nextTerm?: {termNumber?: number, daysUntilOpen?: number}}} args.calendar
 *   the `resolveLearnerCalendar` reading
 * @param {number} args.term the closed term the app is scoped to
 * @param {Array<{id: string, label: string, topics: Array}>} args.subjects
 *   topics from computeSubjectProgress for that term
 * @param {Array<{subject: string, subjectLabel?: string, topic: string, percent: number,
 *   term?: number|null, practice?: {path?: string}}>} args.weakTopics
 * @param {boolean} [args.hasHistory] false for a learner with nothing recorded yet
 * @param {Set<string>} [args.skipNoteIds] as {@link pickStartHere}
 * @param {{noteId?: string|null, topics?: Array<{topic: string, subject?: string}>}} [args.inPlan]
 *   what Today's plan already offers, so Home does not offer it twice. When
 *   that would leave nothing, the list is kept as it was.
 * @returns {null | {term: number, nextTerm: number|null, daysUntilOpen: number|null,
 *   done: number, total: number, allDone: boolean,
 *   items: Array<{kind: 'weak'|'finish'|'read', title: string, subjectLabel: string,
 *     term: number|null, to: string, percent?: number, subjectId: string|null}>}}
 */
export function buildHolidayRevision({
  calendar, term, subjects, weakTopics, hasHistory = true, skipNoteIds = new Set(), inPlan = null,
} = {}) {
  if (!calendar || calendar.phase !== 'holiday' || !hasHistory) return null
  if (!Number.isInteger(term) || term < 1 || term > 3) return null

  const list = (Array.isArray(subjects) ? subjects : [])
    .filter((s) => s && Array.isArray(s.topics))
  // Only ready topics count, the same rule the subject rows use.
  const counted = list.flatMap((s) => countedTopics(s.topics))
  const total = counted.length
  const done = counted.filter((t) => t.status === 'completed').length

  const subjectOf = (value) => normalizeSubject(String(value || '')).toLowerCase()
  const planTopics = new Set((inPlan?.topics || [])
    .filter((t) => topicKey(t?.topic))
    .map((t) => `${subjectOf(t.subject)}|${topicKey(t.topic)}`))
  const planTo = inPlan?.noteId ? `/notes/${inPlan.noteId}` : null

  const all = []
  for (const w of Array.isArray(weakTopics) ? weakTopics : []) {
    const name = String(w?.topic || '').trim()
    // "General" is the bucket for untagged questions, not a topic to revise.
    if (!name || name.toLowerCase() === 'general') continue
    all.push({
      kind: 'weak',
      title: name,
      subjectLabel: w.subjectLabel || '',
      subjectKey: String(w.subjectLabel || w.subject || ''),
      subjectId: w.practice?.subjectId || w.subject || null,
      percent: Math.round(Number(w.percent) || 0),
      term: normalizeTerm(w.term),
      to: w.practice?.path || practiceQuizPath({ subject: w.subjectLabel || w.subject, topic: name }),
    })
  }
  const openable = (t) => Boolean(t?.noteTarget?.id) && !t.noteRead
    && !skipNoteIds.has(t.noteTarget.id)
    && t.status !== 'completed' && noteHasReadableContent(t.noteTarget)
  for (const wanted of ['in-progress', 'available']) {
    for (const s of list) {
      for (const t of s.topics) {
        if (!t || t.status !== wanted || !openable(t)) continue
        all.push({
          kind: wanted === 'in-progress' ? 'finish' : 'read',
          title: t.noteTarget.title || t.name,
          subjectLabel: s.label || '',
          subjectKey: String(s.label || s.id || ''),
          subjectId: s.id || null,
          term,
          to: `/notes/${t.noteTarget.id}`,
        })
      }
    }
  }

  const fresh = all.filter((c) => c.to !== planTo
    && !(c.kind === 'weak' && planTopics.has(`${subjectOf(c.subjectKey)}|${topicKey(c.title)}`)))
  const candidates = fresh.length > 0 ? fresh : all

  const picked = []
  const seenSubjects = new Set()
  for (const c of candidates) {
    if (picked.length >= HOLIDAY_ITEMS) break
    if (seenSubjects.has(c.subjectKey)) continue
    seenSubjects.add(c.subjectKey)
    picked.push(c)
  }
  for (const c of candidates) {
    if (picked.length >= HOLIDAY_ITEMS) break
    if (!picked.includes(c)) picked.push(c)
  }
  // Keep the candidates' own order (weak, then unfinished, then unread).
  picked.sort((a, b) => candidates.indexOf(a) - candidates.indexOf(b))

  if (picked.length === 0 && total === 0) return null
  const days = Number(calendar.nextTerm?.daysUntilOpen)
  return {
    term,
    nextTerm: Number.isInteger(calendar.nextTerm?.termNumber) ? calendar.nextTerm.termNumber : null,
    daysUntilOpen: Number.isFinite(days) && days >= 0 ? days : null,
    done,
    total,
    allDone: picked.length === 0,
    items: picked.map(({ subjectKey, ...item }) => item),
  }
}

// ── Recent activity ─────────────────────────────────────────────────
//
// Dedup key (spec §17): type + source resource id + attempt id +
// completion timestamp. Never the same attempt twice.

export function activityKey(item) {
  return [item.type || '', item.sourceId || '', item.attemptId || '', item.completedAt || ''].join('|')
}

export function buildRecentActivity(items, { limit = 3 } = {}) {
  if (!Array.isArray(items)) return []
  const seen = new Set()
  const out = []
  const sorted = [...items]
    .filter((i) => i && i.type && (i.completedAt || i.openedAt))
    .sort((a, b) => (b.completedAt || b.openedAt || 0) - (a.completedAt || a.openedAt || 0))
  for (const item of sorted) {
    const key = activityKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

export function relativeTime(ts, now) {
  const t = Number(ts)
  const ref = Number(now) || Date.now()
  if (!Number.isFinite(t) || t <= 0) return ''
  const diff = Math.max(0, ref - t)
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min} min ago`
  const hours = Math.floor(min / 60)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`
  return new Date(t).toLocaleDateString()
}

// ── Subject progress ────────────────────────────────────────────────
//
// `computeSubjectCompletion` used to live here: a weighted fold of notes read,
// distinct `topicScores` KEYS clamped to the catalogue size, and a daily-exam
// term no caller ever passed. It is gone, not deprecated — the clamp turned
// unrecognised free-text topic labels into completed topics (one quiz with six
// differently-tagged questions finished a six-topic subject), and a second
// formula left standing beside the replacement is how the fork comes back.
//
// Subject progress now has ONE implementation, `lib/subjectProgressCore.js`,
// which both the home row and the subject screen call with the same inputs.

// ── Recommendations (spec §15) ──────────────────────────────────────
//
// Inputs are pre-aggregated signals; every recommendation carries a
// human-readable reason. Eligibility filters mirror the spec: never
// wrong grade/curriculum, never completed, never unpublished, no
// duplicates.

export function buildRecommendations({ weakTopics = [], resumeCandidates = [], nextTermItems = [], grade } = {}, { limit = 3 } = {}) {
  const out = []
  const seen = new Set()
  const push = (rec) => {
    if (!rec || !rec.id || seen.has(rec.id)) return
    if (grade != null && rec.grade != null && String(rec.grade) !== String(grade)) return
    if (rec.completed || rec.unpublished) return
    seen.add(rec.id)
    out.push(rec)
  }

  // 1. Weak topics (low quiz scores) — strongest signal.
  for (const w of weakTopics) {
    if (!w || !w.topic || !Number.isFinite(w.percent)) continue
    if (w.percent >= 60) continue
    push({
      id: `weak:${w.subject}:${w.topic}`,
      kind: 'practice',
      title: `Improve in ${w.topicLabel || w.topic}`,
      subject: w.subject,
      subjectLabel: w.subjectLabel,
      topic: w.topic,
      grade: w.grade,
      quizId: w.quizId || null,
      reason: `You scored ${Math.round(w.percent)}% in ${w.topicLabel || w.topic} — a focused practice can lift it.`,
    })
    if (out.length >= limit) return out.slice(0, limit)
  }

  // 2. Started but unfinished material.
  for (const c of resumeCandidates) {
    if (!c || !c.id || c.status === 'completed') continue
    push({
      id: `resume:${c.kind}:${c.id}`,
      kind: c.kind,
      title: c.title,
      subject: c.subject,
      subjectLabel: c.subjectLabel,
      grade: c.grade,
      targetId: c.id,
      reason: c.kind === 'note' ? 'You started reading these notes but haven’t finished.' : 'You started this but haven’t finished.',
    })
    if (out.length >= limit) return out.slice(0, limit)
  }

  // 3. Fallback: next incomplete current-term item.
  for (const n of nextTermItems) {
    if (!n || !n.id) continue
    push({
      id: `next:${n.kind}:${n.id}`,
      kind: n.kind,
      title: n.title,
      subject: n.subject,
      subjectLabel: n.subjectLabel,
      grade: n.grade,
      targetId: n.id,
      reason: 'Next up in your current term.',
    })
    if (out.length >= limit) break
  }
  return out.slice(0, limit)
}

// ── Weak-topic extraction from results ──────────────────────────────
//
// results docs carry topicScores: { [topic]: { correct, total } }.
// Aggregate across recent results per subject+topic; a topic qualifies
// as weak when it has ≥ minAttempted answered questions and < 60%.
//
// MOCK PAPERS ARE EXCLUDED. A past-paper quiz built from a PRISCA or school
// mock is written to a different standard from the real ECZ examination, so
// pooling both under one subject+topic average produces advice about a paper
// the learner will never sit. `paperIsOfficial` is stamped by the past-paper
// quiz converter (src/utils/paperToQuizConverter.js) and by the Past Paper
// Studio when it links a quiz.
//
// Absence is treated as ELIGIBLE, deliberately. The overwhelming majority of
// results come from ordinary CBC practice quizzes that have no paper behind
// them at all and never will; reading "no flag" as "a mock" would silently
// empty every learner's recommendations. Only a result that positively states
// it came from a non-official paper is dropped.

// The rule itself lives in src/utils/paperProvenance.js — `useFirestore`'s
// getWeaknessAnalysis applies the same one, and a feature-internal copy is how
// two aggregations of the same data end up disagreeing about what counts.

/**
 * A topic's score is worked out from its newest answers, about this many
 * questions. Counting every old result alike meant a bad first quiz held a
 * topic on the weak list however well the learner had done on it since.
 */
export const RECENT_TOPIC_QUESTIONS = 20

/**
 * Per-topic quiz totals across a learner's results — the one aggregation both
 * the weak and the strong lists read, so they can never disagree about a
 * topic's score. Mock-paper records are left out by default.
 *
 * Results are read newest first and a topic stops counting once it has
 * RECENT_TOPIC_QUESTIONS, so the last quiz counted may take it a little over.
 * "3.2 The Digestive System" (a note's quiz) and "The Digestive System" are one
 * topic, named without the section number.
 */
function topicTotals(results, { excludeMocks = true } = {}) {
  const agg = new Map()
  const doneAt = (r) => timestampMillis(r?.completedAt || r?.createdAt) || 0
  const newestFirst = [...(Array.isArray(results) ? results : [])].sort((a, b) => doneAt(b) - doneAt(a))
  for (const r of newestFirst) {
    if (excludeMocks && isMockPaperRecord(r)) continue
    const scores = r && r.topicScores
    if (!scores || typeof scores !== 'object') continue
    for (const [rawTopic, s] of Object.entries(scores)) {
      if (!s || !Number(s.total)) continue
      const topic = bareTopic(rawTopic) || rawTopic
      // One subject however the quiz stored it: practice quizzes store the
      // label, past-paper quizzes the id, and keyed by the raw value the
      // same topic showed twice on the weak and strong lists.
      const subject = r.subject ? normalizeSubject(r.subject) : r.subject
      const key = `${subject || ''}|${topicKey(topic) || topic}`
      const cur = agg.get(key) || { subject, grade: r.grade, topic, correct: 0, total: 0, sources: [] }
      if (cur.total >= RECENT_TOPIC_QUESTIONS) continue
      cur.correct += Number(s.correct) || 0
      cur.total += Number(s.total) || 0
      // The quizzes this topic was answered in, so Practise can send the
      // learner back to one when nothing on the topic itself exists. Daily
      // exams are left out: their id is not a quiz the runner can open.
      if (r.quizId && r.quizType !== 'daily_exam') {
        const at = timestampMillis(r.completedAt || r.createdAt) || 0
        const seen = cur.sources.find((x) => x.quizId === r.quizId)
        if (seen) seen.at = Math.max(seen.at, at)
        else cur.sources.push({ quizId: r.quizId, title: r.quizTitle || null, at })
      }
      agg.set(key, cur)
    }
  }
  return [...agg.values()].map((t) => ({
    ...t,
    sources: [...t.sources].sort((a, b) => b.at - a.at),
    percent: (t.correct / t.total) * 100,
  }))
}

/**
 * Every topic the learner has answered quiz questions on, with its totals
 * ({ subject, grade, topic, correct, total, percent }). The same aggregation
 * the weak and strong lists read, so a topic's score is one number wherever
 * it is shown (Take a quiz, study goals). Mock papers are left out.
 */
export function topicScoreTotals(results, { excludeMocks = true } = {}) {
  return topicTotals(results, { excludeMocks })
    .map(({ subject, grade, topic, correct, total, percent }) => ({ subject, grade, topic, correct, total, percent }))
}

export function extractWeakTopics(results, { minAttempted = 4, excludeMocks = true } = {}) {
  return topicTotals(results, { excludeMocks })
    .filter((t) => t.total >= minAttempted)
    .filter((t) => t.percent < 60)
    .sort((a, b) => a.percent - b.percent)
}

/**
 * The topics a learner is strong in: 80% or more over at least
 * `minAttempted` questions, best first. The untagged-questions bucket
 * ('General') is not a topic and is left out.
 */
export function extractStrongTopics(results, { minAttempted = 4, excludeMocks = true, limit = 3 } = {}) {
  return topicTotals(results, { excludeMocks })
    .filter((t) => t.total >= minAttempted && t.percent >= 80)
    .filter((t) => String(t.topic).trim().toLowerCase() !== 'general')
    .sort((a, b) => b.percent - a.percent || b.total - a.total)
    .slice(0, limit)
}

// ── Official exam countdown (spec §12) ──────────────────────────────
//
// Phase machine over a list of sessions [{ startsAt, endsAt, label }]
// (ms timestamps, already timezone-resolved):
//   upcoming  → next session in the future, countdown to it
//   in_progress → a session is running now
//   completed → all sessions ended
//   none      → no timetable data

export function getExamCountdownState(sessions, nowMs) {
  const now = Number(nowMs) || Date.now()
  const list = (Array.isArray(sessions) ? sessions : [])
    .filter((s) => s && Number.isFinite(s.startsAt))
    .sort((a, b) => a.startsAt - b.startsAt)
  if (!list.length) return { phase: 'none' }
  const current = list.find((s) => s.startsAt <= now && Number.isFinite(s.endsAt) && s.endsAt > now)
  if (current) return { phase: 'in_progress', session: current }
  const next = list.find((s) => s.startsAt > now)
  if (next) return { phase: 'upcoming', session: next, msRemaining: next.startsAt - now }
  return { phase: 'completed' }
}

/**
 * How many CALENDAR days away a paper is, on the Lusaka calendar: 0 is today,
 * 1 is tomorrow. Whole 24-hour periods would call a 09:00 paper "today" from
 * 09:00 the day before.
 */
export function daysUntilPaper(startsAt, nowMs) {
  const start = Date.parse(lusakaDayString(new Date(startsAt)))
  const today = Date.parse(lusakaDayString(new Date(nowMs)))
  return Math.max(0, Math.round((start - today) / (24 * 60 * 60 * 1000)))
}

export function countdownParts(msRemaining) {
  const ms = Math.max(0, Number(msRemaining) || 0)
  const totalMinutes = Math.floor(ms / 60000)
  return {
    days: Math.floor(totalMinutes / (60 * 24)),
    hours: Math.floor(totalMinutes / 60) % 24,
    minutes: totalMinutes % 60,
    seconds: Math.floor(ms / 1000) % 60,
  }
}

// Next year's estimated exam date. It lives beside the timetable's own rules
// because the exam timetable page (another feature) shows the same estimate.
export { estimateNextExam } from '../../../utils/examTimetableLogic.js'

// ── Today's exams summary (spec §11) ────────────────────────────────
//
// exams: [{ examId, subject, questionCount, durationMinutes }]
// locks: { [subject]: { status } } from daily_exam_locks.
// Availability itself stays server-validated (startExam) — this only
// shapes the card.

export function buildTodaysExamsSummary(exams, locks) {
  const list = Array.isArray(exams) ? exams.filter((e) => e && e.examId) : []
  if (!list.length) return { hasExams: false, available: 0, completed: 0, total: 0, next: null }
  const lockFor = (subject) => (locks && locks[subject]) || null
  let completed = 0
  let next = null
  let inProgress = null
  for (const exam of list) {
    const lock = lockFor(exam.subject)
    if (lock && lock.status === 'submitted') { completed += 1; continue }
    if (lock && lock.status === 'in_progress' && !inProgress) { inProgress = exam; continue }
    if (!next) next = exam
  }
  // Resuming an interrupted attempt beats starting a fresh one.
  const target = inProgress || next
  return {
    hasExams: true,
    total: list.length,
    completed,
    available: list.length - completed,
    next: target ? { ...target, resume: Boolean(inProgress) } : null,
    allDone: completed >= list.length,
  }
}

// ── Topic ↔ term mapping for the subject page (spec §9) ─────────────
//
// Curriculum topics carry no term today; quizzes carry {topic, term}
// and notes carry {term}. Derive each topic's term by majority vote of
// its quizzes' term tags. Topics with no signal go to every term
// (`term: null`) rather than being invented into one.

export function deriveTopicTerms(quizzes) {
  const votes = new Map()
  for (const q of Array.isArray(quizzes) ? quizzes : []) {
    const topic = q && q.topic
    const term = normalizeTerm(q && q.term)
    if (!topic || !term) continue
    const t = votes.get(topic) || { 1: 0, 2: 0, 3: 0 }
    t[term] += 1
    votes.set(topic, t)
  }
  const out = new Map()
  for (const [topic, t] of votes) {
    const best = [1, 2, 3].reduce((a, b) => (t[b] > t[a] ? b : a), 1)
    if (t[best] > 0) out.set(topic, best)
  }
  return out
}

export function topicsForTerm(allTopics, topicTerms, term) {
  const topics = Array.isArray(allTopics) ? allTopics : []
  if (!topicTerms || topicTerms.size === 0) return topics // no term data → full syllabus on every tab
  return topics.filter((t) => {
    const assigned = topicTerms.get(typeof t === 'string' ? t : t.id)
    return assigned == null || assigned === term
  })
}

// ── "This week" counting (Profile page, prototype-v6) ───────────────

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Firestore Timestamp | {seconds} | date-ish → epoch ms, or null. */
export function timestampMillis(v) {
  if (!v) return null
  if (typeof v.toMillis === 'function') return v.toMillis()
  if (typeof v.seconds === 'number') return v.seconds * 1000
  const t = new Date(v).getTime()
  return Number.isFinite(t) ? t : null
}

/** How many rows carry `field` within the last 7 days. Undated rows never count. */
export function countThisWeek(rows, field, now = Date.now()) {
  const cutoff = now - WEEK_MS
  return (rows || []).reduce((n, row) => {
    const t = timestampMillis(row?.[field])
    return t != null && t >= cutoff ? n + 1 : n
  }, 0)
}
