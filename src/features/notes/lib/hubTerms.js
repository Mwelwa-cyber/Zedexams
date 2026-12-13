// src/features/notes/lib/hubTerms.js
//
// Which school term each note on the Notes hub belongs to.
//
// The hub used to list every note for the grade on one page. It now goes
// subject → Term 1/2/3 → that term's notes, so every row needs a term. The
// answer comes from three places, strongest first:
//
//   1. The note's own `term` field, when an admin set one.
//   2. The subject screen's own order (`orderSubjectNotes` in
//      features/learnerHome): the owner's term plan where there is one,
//      otherwise the catalogue split into three. Passed in rather than
//      imported so this file stays pure and features/notes does not reach
//      into a sibling feature (the page loads it through that feature's
//      front door).
//   3. A note the order could not place joins its numbered topic: "1.2
//      How Government Works" goes wherever the other "1.x" notes of the
//      same subject went, but only when they all went to ONE term. The
//      number is the textbook's topic, and a topic is taught in one term.
//
// Anything still unplaced has no term (null). The page lists those under
// every term as "Other notes" rather than hiding them, since they are real
// notes a learner can open.
//
// Pure: no DOM, no React, no Firebase.

export const HUB_TERMS = Object.freeze([1, 2, 3])

/** '1', 2, 'Term 3' → 1|2|3. Anything else → null. */
export function parseTerm(value) {
  if (value == null) return null
  const m = /^\D*([123])\D*$/.exec(String(value).trim())
  return m ? Number(m[1]) : null
}

/** "1.2 How Government Works" → "1". Null when the title has no number. */
export function topicNumberOf(title) {
  const m = /^\s*(\d+)\.\d+(?=\s|$)/.exec(String(title || ''))
  return m ? m[1] : null
}

/**
 * Map every row id to its term (1|2|3) or null.
 *
 * @param {object} args
 * @param {Array<{id:string,subject:string,title:string,topic?:string,term?:any}>} args.rows
 * @param {string|number} args.grade
 * @param {{orderSubjectNotes:Function, subjectIdOf:Function}|null} args.order
 *   the subject screen's ordering, or null while it loads / if it failed
 *   (then only rule 1 and rule 3 apply).
 * @returns {Map<string, number|null>}
 */
export function assignNoteTerms({ rows = [], grade, order = null } = {}) {
  const out = new Map()
  const list = Array.isArray(rows) ? rows.filter((r) => r && r.id) : []

  // 1. The note's own term.
  for (const r of list) out.set(r.id, parseTerm(r.term))

  // 2. The subject screen's order, one subject at a time.
  if (order && typeof order.orderSubjectNotes === 'function') {
    const bySubject = new Map()
    for (const r of list) {
      if (out.get(r.id) != null) continue
      const key = String(r.subject || '')
      if (!bySubject.has(key)) bySubject.set(key, [])
      bySubject.get(key).push(r)
    }
    for (const [subject, group] of bySubject) {
      const subjectId = typeof order.subjectIdOf === 'function' ? order.subjectIdOf(subject) : subject
      if (!subjectId) continue
      let ordered = []
      try {
        ordered = order.orderSubjectNotes({
          subjectId,
          grade,
          notes: group.map((r) => ({
            id: r.id, title: r.title, topic: r.topic || '', subject: r.subject, noteFormat: 'study',
          })),
        }) || []
      } catch {
        ordered = []
      }
      for (const o of ordered) {
        const t = parseTerm(o?.term)
        if (o?.id && t != null && out.has(o.id) && out.get(o.id) == null) out.set(o.id, t)
      }
    }
  }

  // 3. Unplaced notes join their numbered topic, if that topic sits in one term.
  const topicTerms = new Map() // `${subject}|${n}` → Set of terms
  for (const r of list) {
    const t = out.get(r.id)
    const n = topicNumberOf(r.title)
    if (t == null || n == null) continue
    const key = `${String(r.subject || '').toLowerCase()}|${n}`
    if (!topicTerms.has(key)) topicTerms.set(key, new Set())
    topicTerms.get(key).add(t)
  }
  for (const r of list) {
    if (out.get(r.id) != null) continue
    const n = topicNumberOf(r.title)
    if (n == null) continue
    const terms = topicTerms.get(`${String(r.subject || '').toLowerCase()}|${n}`)
    if (terms && terms.size === 1) out.set(r.id, [...terms][0])
  }

  return out
}
