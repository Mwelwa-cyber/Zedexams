// src/features/notes/lib/topicGroups.js
//
// A subject's notes under their topics (the owner's request of 2026-12-27: the
// look of the subject screen opened from the left bar, with the numbers and
// Save buttons of this page kept).
//
// The topic names and small pictures are the subject screen's own, asked for
// through `orderSubjectNotes`, so the two pages cannot name a topic
// differently.
//
// Pure: no DOM, no React, no Firebase.

import { topicPlace } from './topicList.js'

/**
 * Which topic each note belongs to, and the small picture its row shows.
 *
 * A numbered note the subject screen has no row for joins its number's topic
 * ("1.9" goes with the other "1.x" notes), but only when they all sit in ONE
 * topic: in English the first number is the term, not the topic.
 *
 * @param {object} args
 * @param {Array<{id:string,subject:string,title:string,topic?:string,rawTerm?:any,seedKey?:string}>} args.rows
 *   every note of one subject, all terms
 * @param {string} args.subject the subject's id or label
 * @param {string|number} args.grade
 * @param {{orderSubjectNotes:Function, subjectIdOf:Function}|null} args.order
 *   the subject screen's ordering, or null when it could not be loaded
 * @returns {Map<string, {topic:string, icon:string|null}>} only the notes a
 *   topic was found for
 */
export function noteTopics({ rows = [], subject, grade, order = null } = {}) {
  const out = new Map()
  const list = Array.isArray(rows) ? rows.filter((r) => r && r.id) : []
  if (list.length === 0 || typeof order?.orderSubjectNotes !== 'function') return out
  const subjectId = order.subjectIdOf?.(subject) || subject
  let ordered = []
  try {
    ordered = order.orderSubjectNotes({
      subjectId,
      grade,
      notes: list.map((r) => ({
        id: r.id, title: r.title, topic: r.topic || '', subject: r.subject, term: r.rawTerm ?? null, noteFormat: 'study',
      })),
    }) || []
  } catch {
    ordered = []
  }
  for (const o of ordered) {
    if (o?.id && o.strand) out.set(o.id, { topic: o.strand, icon: o.icon || null })
  }

  const byNumber = new Map() // the note's first number → the topics it sits in
  for (const r of list) {
    const { major } = topicPlace(r)
    const found = out.get(r.id)
    if (major == null || !found) continue
    if (!byNumber.has(major)) byNumber.set(major, new Set())
    byNumber.get(major).add(found.topic)
  }
  for (const r of list) {
    if (out.has(r.id)) continue
    const topics = byNumber.get(topicPlace(r).major)
    if (topics?.size === 1) out.set(r.id, { topic: [...topics][0], icon: null })
  }
  return out
}

/**
 * A term's rows under their topics, every row exactly once and never out of
 * the order they came in.
 *
 * Headings are used only when each topic's rows sit together. When they do not
 * (Grade 7 English Term 1 returns to Structure after Writing) there is one
 * group with no heading, and `named` is false: the page then says the topic on
 * each row, as the subject screen does. Notes of no topic come last, in `more`.
 *
 * @param {Array<{id:string}>} rows already in the order to show
 * @param {Map<string, {topic:string}>} topics from {@link noteTopics}
 * @returns {{groups: Array<{heading:string|null, rows:Array}>, more: Array, named: boolean}}
 */
export function groupByTopic(rows, topics) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) return { groups: [], more: [], named: false }
  const groups = []
  const more = []
  for (const row of list) {
    const heading = topics?.get(row.id)?.topic
    if (!heading) { more.push(row); continue }
    const last = groups[groups.length - 1]
    if (last && last.heading === heading) last.rows.push(row)
    else groups.push({ heading, rows: [row] })
  }
  const together = groups.length > 0 && new Set(groups.map((g) => g.heading)).size === groups.length
  return together ? { groups, more, named: true } : { groups: [{ heading: null, rows: list }], more: [], named: false }
}
