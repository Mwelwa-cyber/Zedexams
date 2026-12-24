/**
 * Z-Study study goals — the pure half (2026-12).
 *
 * From the owner's Z-Study mockup ("Study a topic with Set as goal" and the
 * "My goals" card on My progress): on a topic, Set as goal picks a score to
 * aim for (70, 80 or 90%) and a date to reach it by (in two weeks, the
 * mid-term break or the end of term), then Save goal. My progress shows each
 * goal as a bar that fills from the learner's quiz score on that topic, with
 * a dark line at the target.
 *
 * What is stored is only what the screens need, and nothing typed freely:
 * the subject and topic as the topic-quiz catalog's slug and key, the target
 * from a fixed list and a date. The topic's name is read back from the
 * catalog, never stored. One document per learner, `studyGoals/{uid}`,
 * owner-only (firestore.rules `validStudyGoalsFields`).
 *
 * Pure: no React, no Firebase, no DOM. `test:study-goals` runs it under node.
 */
import { NEEDS_WORK_BELOW } from '../../../shared/utils/topicQuizLinks.js'

/** The mockup's three targets, with the word under each. */
export const GOAL_TARGETS = Object.freeze([
  { value: 70, word: 'Steady' },
  { value: 80, word: 'Strong' },
  { value: 90, word: 'Top' },
])

/** At most this many goals. firestore.rules holds the same bound. */
export const MAX_GOALS = 10

const TARGET_VALUES = new Set(GOAL_TARGETS.map((t) => t.value))
const SLUG_RE = /^[a-z0-9-]{1,40}$/
// The catalog's topic keys (topicKey in shared/utils/topicQuizLinks.js).
const KEY_RE = /^[a-z0-9&'()-]{1,80}$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-19" for a Date, on its own calendar day. */
export function dayString(date) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** "9 Apr" for "2027-04-09". */
export function shortDay(day) {
  if (!DAY_RE.test(String(day || ''))) return ''
  const [, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

function addDays(day, days) {
  const [y, m, d] = day.split('-').map(Number)
  return dayString(new Date(y, m - 1, d + days))
}

/**
 * The three "Reach it by" choices.
 *
 * `term` is the school term the learner is in, or the next one during a
 * holiday (moeCalendar: { open, close, eceMidStart }). Mid-term is the start
 * of its mid-term break. A choice already in the past is left out, and so is
 * one the calendar cannot name, so the list may be shorter than three.
 */
export function dateChoices(today, term) {
  const from = dayString(today)
  const out = [{ id: 'two-weeks', label: 'In 2 weeks', day: addDays(from, 14) }]
  if (term?.eceMidStart && term.eceMidStart > from) out.push({ id: 'mid-term', label: 'Mid-term', day: term.eceMidStart })
  if (term?.close && term.close > from) out.push({ id: 'end-of-term', label: 'End of term', day: term.close })
  return out.map((c) => ({ ...c, sub: shortDay(c.day) }))
}

/** "Aim for 80% by 9 Apr. You are at 45% now." */
export function goalSummary({ target, day, now } = {}) {
  if (!TARGET_VALUES.has(target) || !DAY_RE.test(String(day || ''))) return ''
  const start = `Aim for ${target}% by ${shortDay(day)}.`
  return now == null ? `${start} Take a quiz on it to see where you are.` : `${start} You are at ${now}% now.`
}

/** One goal as stored, or null when it is not one. */
export function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null
  const subject = String(g.subject || '')
  const topic = String(g.topic || '')
  const target = Number(g.target)
  const by = String(g.by || '')
  if (!SLUG_RE.test(subject) || !KEY_RE.test(topic) || !TARGET_VALUES.has(target) || !DAY_RE.test(by)) return null
  return { subject, topic, target, by }
}

/** The goals in a stored document, cleaned, one per topic, at most MAX_GOALS. */
export function normalizeGoals(data) {
  const out = []
  for (const g of Array.isArray(data?.goals) ? data.goals : []) {
    const clean = cleanGoal(g)
    if (!clean) continue
    if (out.some((o) => o.subject === clean.subject && o.topic === clean.topic)) continue
    out.push(clean)
    if (out.length >= MAX_GOALS) break
  }
  return out
}

/** The goal on one topic, or null. */
export function goalFor(goals, { subject, topic } = {}) {
  return (goals || []).find((g) => g.subject === subject && g.topic === topic) || null
}

/**
 * The list with this goal set: a goal on the same topic is replaced, a new one
 * goes first. Returns null when the goal is not valid or the list is full.
 */
export function setGoal(goals, goal) {
  const clean = cleanGoal(goal)
  if (!clean) return null
  const rest = (goals || []).filter((g) => !(g.subject === clean.subject && g.topic === clean.topic))
  if (rest.length >= MAX_GOALS) return null
  return [clean, ...rest]
}

/** True when a goal on this topic cannot be added until another is removed. */
export function goalsFull(goals, { subject, topic } = {}) {
  return (goals || []).length >= MAX_GOALS && !goalFor(goals, { subject, topic })
}

/** The list without the goal on this topic. */
export function removeGoal(goals, { subject, topic } = {}) {
  return (goals || []).filter((g) => !(g.subject === subject && g.topic === topic))
}

/** What is written to `studyGoals/{uid}`, apart from the server's time. */
export function toStoredGoals(uid, goals) {
  return { uid, goals: normalizeGoals({ goals }) }
}

/** "fractions-dividing" → "Fractions dividing", for a topic the catalog no longer lists. */
export function labelFromKey(key) {
  const words = String(key || '').replace(/-/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : ''
}

/**
 * One row of the My goals card.
 *
 * `now` is the learner's quiz score on the topic (null when untried). The bar
 * fills to `now`; the dark line sits at the target. `reached` once the score
 * is at or past it. `scoresFailed`: the scores could not be read, so no score is
 * not "not tried".
 */
export function goalRow(goal, { now = null, label = '', subjectLabel = '', scoresFailed = false } = {}) {
  const fill = now == null ? 0 : Math.max(0, Math.min(100, Math.round(now)))
  return {
    key: `${goal.subject}/${goal.topic}`,
    label: label || labelFromKey(goal.topic),
    subjectLabel,
    target: goal.target,
    by: shortDay(goal.by),
    now,
    fill,
    reached: now != null && now >= goal.target,
    line: now == null ? `${scoresFailed ? '—' : 'Not tried yet'} → ${goal.target}%` : `${now}% → ${goal.target}%`,
  }
}

/** The /study-topic link for one topic. */
export function studyTopicPath({ subject, topic } = {}) {
  if (!subject) return '/study-topic'
  const q = new URLSearchParams({ subject })
  if (topic) q.set('topic', topic)
  return `/study-topic?${q.toString()}`
}

// ── The topic picker ───────────────────────────────────────────────

/** Under this the topic needs work: the mark Take a quiz uses too. */
export const WORK_FIRST_UNDER = NEEDS_WORK_BELOW
export const WORK_FIRST_SHOWN = 3
/** A search box only where the list is longer than this. */
export const SEARCH_OVER = 10

/**
 * The picker's two groups: up to three topics the learner scored under 60% on,
 * lowest first, then the rest in the order they came.
 *
 * @param {Array<{key: string, label: string}>} topics
 * @param {(topic: object) => number|null} scoreOf
 */
export function splitWorkFirst(topics, scoreOf) {
  const list = (Array.isArray(topics) ? topics : []).map((topic) => ({ topic, score: scoreOf(topic) }))
  const first = list
    .filter((r) => r.score != null && r.score < WORK_FIRST_UNDER)
    .sort((a, b) => a.score - b.score)
    .slice(0, WORK_FIRST_SHOWN)
  return { first, rest: list.filter((r) => !first.includes(r)) }
}

/** The topics whose name holds what was typed. Capitals do not matter. */
export function findTopics(topics, typed) {
  const want = String(typed || '').trim().toLowerCase()
  const list = Array.isArray(topics) ? topics : []
  return want ? list.filter((t) => String(t.label || '').toLowerCase().includes(want)) : list
}
