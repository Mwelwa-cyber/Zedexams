/**
 * Subject tagging page (2026-12) — the pure rules behind /admin/topic-tagging.
 *
 * An admin picks a grade and a subject; the page lists that subject's
 * published past papers, asks the AI (notes-only mode of the
 * suggestQuestionTopics callable) which NOTE topic each question belongs to,
 * and groups the answers by topic. Every suggestion starts unticked. Nothing
 * is written until the admin ticks and presses Save, and then only `topic`
 * on each ticked question, which is the same field the Quiz Editor writes.
 *
 * A question no note topic fits (Grade 4 to 6 work, before those notes are
 * published) is shown under "No matching note yet" and cannot be ticked.
 * A question that already has a topic is left alone unless the admin turns
 * on "Replace existing topics".
 *
 * Pure: no React, no Firebase. Node-tested in topicTaggingCore.test.js.
 */

import { paperSourceLabel } from '../../../config/paperSources.js'

/** Questions per callable call: the server's cap (MAX_SUGGEST_QUESTIONS). */
export const TAG_BATCH = 30

function clean(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

function quizAttached(p) {
  return Boolean(p && p.quizId) && (!p.quizStatus || p.quizStatus === 'attached')
}

/** The subjects that have at least one paper with a quiz, for a grade. */
export function subjectsFor(indexPapers, grade) {
  const counts = new Map()
  for (const p of Array.isArray(indexPapers) ? indexPapers : []) {
    if (!quizAttached(p) || String(p.grade) !== String(grade) || !p.subject) continue
    counts.set(p.subject, (counts.get(p.subject) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([slug, papers]) => ({ slug, papers }))
    .sort((a, b) => a.slug.localeCompare(b.slug))
}

/** The grades that have papers with a quiz, highest first. */
export function gradesFor(indexPapers) {
  const set = new Set()
  for (const p of Array.isArray(indexPapers) ? indexPapers : []) {
    if (quizAttached(p) && p.grade != null && String(p.grade).trim()) set.add(String(p.grade))
  }
  return [...set].sort((a, b) => (Number(b) || 0) - (Number(a) || 0) || a.localeCompare(b))
}

/** A grade + subject's papers with a quiz, newest year first. */
export function papersFor(indexPapers, grade, subject) {
  return (Array.isArray(indexPapers) ? indexPapers : [])
    .filter((p) => quizAttached(p) && String(p.grade) === String(grade) && p.subject === subject)
    .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0) ||
      (Number(a.paperNumber) || 0) - (Number(b.paperNumber) || 0))
}

/** "2019 · Paper 1 · ECZ": a mock and the ECZ paper of one year must not read the same. */
export function paperLabel(p) {
  return [
    p?.year ? String(p.year) : 'Undated',
    p?.paperNumber && `Paper ${p.paperNumber}`,
    paperSourceLabel(p?.source),
  ].filter(Boolean).join(' · ')
}

/** One row per question of a paper, in the paper's order. */
export function questionRows(paper, questions, toPlainText = String) {
  const out = []
  let n = 0
  for (const q of Array.isArray(questions) ? questions : []) {
    if (!q || !q.id) continue
    n += 1
    const text = clean(toPlainText(q.text))
    const options = (Array.isArray(q.options) ? q.options : [])
      .map((o) => clean(toPlainText(o)))
      .filter(Boolean)
      .slice(0, 6)
    out.push({
      key: `${paper.quizId}/${q.id}`,
      // The id the callable sees: unique across papers, under its 80 chars.
      callId: `${paper.quizId}__${q.id}`.slice(0, 80),
      quizId: String(paper.quizId),
      questionId: String(q.id),
      paperId: String(paper.id || ''),
      paper: paperLabel(paper),
      number: n,
      text,
      options,
      currentTopic: clean(q.topic),
    })
  }
  return out
}

/** How many rows already carry a topic. */
export function taggedCount(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r.currentTopic).length
}

/**
 * The rows to send for suggestions, in batches the callable accepts: rows
 * with text, and (unless replacing) rows with no topic yet.
 */
export function buildBatches(rows, { replaceExisting = false, size = TAG_BATCH } = {}) {
  const want = (Array.isArray(rows) ? rows : [])
    .filter((r) => r.text && (replaceExisting || !r.currentTopic))
  const batches = []
  for (let i = 0; i < want.length; i += size) batches.push(want.slice(i, i + size))
  return batches
}

/** The callable's payload for one batch. */
export function batchPayload(batch) {
  return batch.map((r) => ({ id: r.callId, text: r.text.slice(0, 1200), options: r.options }))
}

/**
 * Map the callable's answers back to row keys. An id the batch did not ask
 * about is ignored; a row with no answer has no suggestion (untagged).
 */
export function suggestionsByKey(batch, suggestions) {
  const byCall = new Map(batch.map((r) => [r.callId, r.key]))
  const out = {}
  for (const s of Array.isArray(suggestions) ? suggestions : []) {
    const key = byCall.get(s?.id)
    if (key && typeof s.topic === 'string' && s.topic.trim()) out[key] = clean(s.topic)
  }
  return out
}

/**
 * Group the asked rows by suggested topic, in the notes' order, plus the
 * rows no note topic fits. `asked` is every row sent (so a row the AI left
 * untagged lands in `unmatched`, not nowhere).
 */
export function groupResults(asked, suggestions, noteTopics = []) {
  const order = new Map()
  ;(Array.isArray(noteTopics) ? noteTopics : []).forEach((t, i) => {
    if (t?.label && !order.has(t.label)) order.set(t.label, { i, grade: String(t.grade || '') })
  })
  const groups = new Map()
  const unmatched = []
  for (const row of Array.isArray(asked) ? asked : []) {
    const topic = suggestions?.[row.key]
    if (!topic) { unmatched.push(row); continue }
    if (!groups.has(topic)) {
      const meta = order.get(topic)
      groups.set(topic, { topic, grade: meta ? meta.grade : '', rank: meta ? meta.i : 1e6, rows: [] })
    }
    groups.get(topic).rows.push(row)
  }
  return {
    groups: [...groups.values()].sort((a, b) => a.rank - b.rank || a.topic.localeCompare(b.topic)),
    unmatched,
  }
}

/** Tick or untick every row of a group. Returns a new Set. */
export function toggleGroup(ticked, group, on) {
  const next = new Set(ticked)
  for (const r of group.rows) {
    if (on) next.add(r.key)
    else next.delete(r.key)
  }
  return next
}

/** 'all' | 'some' | 'none' — for the group's tick-all box. */
export function groupTickState(ticked, group) {
  const n = group.rows.filter((r) => ticked.has(r.key)).length
  if (!n) return 'none'
  return n === group.rows.length ? 'all' : 'some'
}

/**
 * What Save writes: one `{ quizId, questionId, topic }` per ticked row that
 * has a suggestion. A row that already has a topic is skipped unless
 * replacing; a row whose topic would not change is skipped always.
 */
export function savePlan(rows, ticked, suggestions, { replaceExisting = false } = {}) {
  const plan = []
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!ticked?.has?.(row.key)) continue
    const topic = suggestions?.[row.key]
    if (!topic) continue
    if (row.currentTopic && !replaceExisting) continue
    if (row.currentTopic === topic) continue
    plan.push({ quizId: row.quizId, questionId: row.questionId, topic })
  }
  return plan
}

/** "Suggesting topics: 60 of 120 questions" — the progress line. */
export function progressLine({ done = 0, total = 0, stopped = false } = {}) {
  if (!total) return ''
  if (stopped) return `Stopped after ${done} of ${total} questions.`
  if (done >= total) return `Suggested topics for ${total} question${total === 1 ? '' : 's'}.`
  return `Suggesting topics: ${done} of ${total} questions…`
}

/**
 * The callable allows 6 calls a minute per person, so the page starts a
 * batch no sooner than CALL_GAP_MS after the previous one started. How long
 * to wait before the next call; 0 for the first.
 */
export const CALL_GAP_MS = 10_500
export function waitBeforeNext(lastStartMs, nowMs, gapMs = CALL_GAP_MS) {
  if (!Number.isFinite(lastStartMs)) return 0
  return Math.max(0, lastStartMs + gapMs - nowMs)
}

/**
 * Unfinished tagging work, kept on this device per grade and subject: the AI
 * answers took minutes and cost money, and leaving the page used to lose them.
 */
export function tagDraftKey(grade, subject) {
  return `zedexams:topic-tagging:${grade}:${subject}`
}

/** What to keep, or null when there is nothing left to decide. */
export function packTagDraft({ rows, asked, suggestions, noteTopics, ticked, replaceExisting }, now = Date.now()) {
  const topicNow = new Map((rows || []).map((r) => [r.key, r.currentTopic]))
  const waiting = (asked || []).filter((r) => suggestions?.[r.key] && topicNow.get(r.key) !== suggestions[r.key])
  if (!waiting.length) return null
  return {
    at: now,
    asked: asked.map((r) => r.key),
    suggestions,
    noteTopics: noteTopics || [],
    ticked: [...(ticked || [])],
    replaceExisting: Boolean(replaceExisting),
  }
}

/** A kept draft back into page state, for the questions that still exist; else null. */
export function unpackTagDraft(draft, rows) {
  if (!draft || !Array.isArray(draft.asked) || !draft.suggestions) return null
  const wanted = new Set(draft.asked)
  const asked = (rows || []).filter((r) => wanted.has(r.key))
  if (!asked.length) return null
  const known = new Set(asked.map((r) => r.key))
  return {
    at: Number(draft.at) || 0,
    asked,
    suggestions: draft.suggestions,
    noteTopics: Array.isArray(draft.noteTopics) ? draft.noteTopics : [],
    ticked: new Set((draft.ticked || []).filter((key) => known.has(key))),
    replaceExisting: Boolean(draft.replaceExisting),
  }
}
