// src/features/notes/lib/topicList.js
//
// The Notes hub's topic list for one subject and term (design A, chosen by
// the owner 2026-12-14): topics in textbook order, a number badge per row,
// the learner's real state for each topic, and the term's progress bar.
//
// Why the order needs a rule: rows reach the page in the order Firestore
// returns them, which is `publishedAt` newest first. A set published
// 1.1 → 1.8 therefore listed 1.8 at the top and 1.1 at the bottom, so a
// learner met the last topic of the term first.
//
// Pure: no DOM, no React, no Firebase.

/** "1.4 Nouns" → { number: '1.4', major: 1, minor: 4, name: 'Nouns' }.
 * New-curriculum notes number their sub-topics in three parts:
 * "4.1.2 Blood" → { number: '4.1.2', major: 4, minor: 1, part: 2, name: 'Blood' }.
 * A title with no leading "N.N " keeps its whole text as the name. */
export function splitTopicTitle(title) {
  const text = String(title ?? '').trim()
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?\s+(\S.*)$/.exec(text)
  if (!m) return { number: null, major: null, minor: null, name: text }
  const out = { number: `${m[1]}.${m[2]}`, major: Number(m[1]), minor: Number(m[2]), name: m[4] }
  if (m[3] !== undefined) {
    out.number += `.${m[3]}`
    out.part = Number(m[3])
  }
  return out
}

/** "g7math_n_1_2" → { number: '1.2', major: 1, minor: 2 }: the syllabus
 * place a seeded note's key records. The Grade 7 Maths notes carry no
 * number in their titles ("Addition of Fractions"), so without this they
 * sorted A to Z — Addition, Direct Proportion, Division… — instead of in
 * syllabus order. Null for a key with no "_n_<major>_<minor>" ending
 * ("g7sci_n_tips"), or no key. */
export function seedTopicNumber(seedKey) {
  const m = /_n_(\d+)_(\d+)(?:_(\d+))?$/.exec(String(seedKey ?? ''))
  if (!m) return null
  const out = { number: `${m[1]}.${m[2]}`, major: Number(m[1]), minor: Number(m[2]) }
  if (m[3] !== undefined) {
    out.number += `.${m[3]}`
    out.part = Number(m[3])
  }
  return out
}

/** A row's place in the syllabus: the number in its title, else the one its
 * seed key records, else none. */
export function topicPlace(row) {
  const fromTitle = splitTopicTitle(row?.title)
  if (fromTitle.number) return fromTitle
  return seedTopicNumber(row?.seedKey) || fromTitle
}

/** Sort comparator: numbered topics first in textbook order (1.2 before
 * 1.10), then unnumbered ones by title. A title with no number takes its
 * place from its seed key. Stable for equal keys. */
export function compareTopicRows(a, b) {
  const x = topicPlace(a)
  const y = topicPlace(b)
  if (x.number && !y.number) return -1
  if (!x.number && y.number) return 1
  if (x.number && y.number) {
    if (x.major !== y.major) return x.major - y.major
    if (x.minor !== y.minor) return x.minor - y.minor
    if ((x.part || 0) !== (y.part || 0)) return (x.part || 0) - (y.part || 0)
  }
  return String(a?.title ?? '').localeCompare(String(b?.title ?? ''))
}

/** A copy of `rows` in topic order. */
export function sortTopicRows(rows) {
  return (Array.isArray(rows) ? rows : []).slice().sort(compareTopicRows)
}

/**
 * What the hub's search shows: the subjects with a match, their topics in
 * textbook order, and a topic whose TITLE matches before one that only mentions
 * the word inside. A subject with a title match leads the others.
 *
 * @param {Array<{key:string, rows:Array}>} sections
 * @param {string} query
 * @param {(searchText:string, query:string)=>boolean} matches
 */
export function searchTopicSections(sections, query, matches) {
  const found = (Array.isArray(sections) ? sections : []).map((s) => {
    const rows = sortTopicRows(s.rows.filter((r) => matches(r.searchText || String(r.title || '').toLowerCase(), query)))
    const named = rows.filter((r) => matches(String(r.title || '').toLowerCase(), query))
    return { ...s, rows: [...named, ...rows.filter((r) => !named.includes(r))], named: named.length > 0 }
  }).filter((s) => s.rows.length > 0)
  return [...found.filter((s) => s.named), ...found.filter((s) => !s.named)]
}

/** The quiz ids a note's blocks link to (its end-of-topic quiz), in order. */
export function quizIdsOfBlocks(blocks) {
  const out = []
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b && b.type === 'quiz' && typeof b.quizId === 'string' && b.quizId && !out.includes(b.quizId)) {
      out.push(b.quizId)
    }
  }
  return out
}

/**
 * The learner's best FINAL result per quiz id. A provisional result (a
 * written answer still being marked) is left out: its score is partial
 * and would understate what the learner got.
 *
 * @param {Array<{quizId:string, percentage:number, score:number, totalMarks:number, scoreStatus?:string}>} results
 * @returns {Map<string, {score:number|null, totalMarks:number|null, percentage:number}>}
 */
export function bestQuizResults(results) {
  const best = new Map()
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || !r.quizId || r.scoreStatus === 'provisional') continue
    const pct = Number(r.percentage)
    if (!Number.isFinite(pct)) continue
    const prev = best.get(r.quizId)
    if (prev && prev.percentage >= pct) continue
    const score = Number.isFinite(Number(r.score)) ? Number(r.score) : null
    const totalMarks = Number.isFinite(Number(r.totalMarks)) && Number(r.totalMarks) > 0 ? Number(r.totalMarks) : null
    best.set(r.quizId, { score, totalMarks, percentage: Math.round(pct) })
  }
  return best
}

/** "8/10" when the marks are known, otherwise "80%". */
export function quizScoreLabel(result) {
  if (!result) return ''
  if (result.score != null && result.totalMarks != null) return `${result.score}/${result.totalMarks}`
  return `${result.percentage}%`
}

/**
 * What a row says about the learner's progress on one note.
 *   learned  — the guided read was finished (status completed)
 *   started  — opened and part-read (status in-progress), with how far
 *   new      — never opened
 *
 * `freeSections` is how many sections a learner without a plan may read (null
 * with a plan). Past them there is nothing more to open, so the row says the
 * free part is read instead of a percentage that can never grow, and `atLock`
 * marks it as nothing to offer next.
 */
export function topicState(progress, { freeSections = null } = {}) {
  const status = progress?.status
  if (status === 'completed') return { kind: 'learned', label: 'Learned', percent: 100 }
  if (status === 'in-progress') {
    const step = Number(progress?.step) || 0
    if (freeSections != null && step >= freeSections && (Number(progress?.maxStep) || 0) > freeSections) {
      return { kind: 'started', label: 'Free part read', percent: Math.round(Number(progress?.percent) || 0), atLock: true }
    }
    const percent = Math.max(0, Math.min(99, Math.round(Number(progress?.percent) || 0)))
    return { kind: 'started', label: percent > 0 ? `Started · ${percent}%` : 'Started', percent }
  }
  return { kind: 'new', label: 'Not started', percent: 0 }
}

/** The term's progress bar: how many of `rows` are learned. */
export function termProgress(rows, progressById = {}) {
  const list = Array.isArray(rows) ? rows : []
  const total = list.length
  const learned = list.filter((r) => topicState(progressById?.[r.id]).kind === 'learned').length
  return { learned, total, percent: total > 0 ? Math.round((learned / total) * 100) : 0 }
}

/**
 * Where tapping a topic opens it. A topic not learned yet opens in Learn,
 * the guided read: that is the only mode that records progress, so a
 * learner sent straight to Revise (as every row used to be) could read a
 * whole note and still see "Not started". A learned topic opens in Revise.
 */
export function topicHref(noteId, state) {
  const base = `/notes/${noteId}`
  return state?.kind === 'learned' ? `${base}?mode=revise` : base
}
