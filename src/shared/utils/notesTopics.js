/**
 * Topics from the notes (Z-Study, 2026-12).
 *
 * Take a quiz and Study a topic list topics. Until now the only list was the
 * topic-quiz catalog (`topicQuizIndex/catalog`), which holds a topic only
 * once at least five past-paper questions are tagged with it, and in
 * December 2026 no question was tagged, so both screens said "coming soon"
 * for every grade. Mahenga's answer (2026-12-20): take the topics from the
 * grade's published notes, which already exist, and keep the catalog as it
 * is for the topics that have tagged questions.
 *
 * A note's title is its topic, with the section number taken off
 * ("4.2 Pollination and Fertilisation" → "Pollination and Fertilisation"),
 * keyed with the catalog's own `topicKey`, so a note topic and a catalog
 * topic with the same name are one topic. Study-skills notes ("How to Study &
 * Exam Tips") are not a topic and are left out.
 *
 * Pure: no DOM, no React, no Firebase. It sits below `features/papers` (Take
 * a quiz) and `features/learnerProgress` (Study a topic), which both read it.
 */
import { bareTopic, subjectSlug, topicKey } from './topicQuizLinks.js'

/** Notes that teach how to study, not a topic. */
const NOT_A_TOPIC = [/how to study/i, /exam tips/i, /exam skills/i]

/** "4.2 Pollination" → "4.2"; no number → ''. */
export function noteSection(title) {
  const m = String(title ?? '').trim().match(/^(\d+(?:\.\d+)*)\s+/)
  return m ? m[1] : ''
}

/** The topic a note's title names: the title without its section number. */
export function noteTopicLabel(title) {
  return String(title ?? '')
    .trim()
    .replace(/^\d+(?:\.\d+)*\s+/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
}

/** Is this note a topic (not a study-skills page, not untitled)? */
export function isTopicNote(note) {
  const label = noteTopicLabel(note?.title)
  if (!label || !topicKey(label)) return false
  return !NOT_A_TOPIC.some((re) => re.test(label))
}

/** "4.10" sorts after "4.9": compare section numbers part by part. */
function compareSections(a, b) {
  const pa = String(a || '').split('.').map(Number)
  const pb = String(b || '').split('.').map(Number)
  if (!a && b) return 1
  if (a && !b) return -1
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1)
    if (d) return d
  }
  return 0
}

/**
 * The grade's subjects and their topics, from published notes, in the shape
 * the catalog uses: `[{ subject, slug, topics: [{ key, label, noteId, section }] }]`.
 * Topics in section order (notes with no number last, by title). The first
 * note of a topic name wins when two notes share one.
 */
export function subjectsFromNotes(notes) {
  const bySlug = new Map()
  for (const note of Array.isArray(notes) ? notes : []) {
    if (!note || !note.id || !isTopicNote(note)) continue
    const subject = String(note.subject || '').trim()
    const slug = subjectSlug(subject)
    if (!slug) continue
    const label = noteTopicLabel(note.title)
    const key = topicKey(label)
    if (!bySlug.has(slug)) bySlug.set(slug, { subject, slug, topics: [] })
    const group = bySlug.get(slug)
    if (group.topics.some((t) => t.key === key)) continue
    group.topics.push({ key, label, noteId: String(note.id), section: noteSection(note.title) })
  }
  return [...bySlug.values()]
    .map((g) => ({
      ...g,
      topics: g.topics.sort((a, b) => compareSections(a.section, b.section) || a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject))
}

/**
 * One list from the catalog's subjects and the notes' subjects.
 *
 * A topic in both keeps the catalog's question counts and gains the note.
 * A catalog topic with no note stays, as it works today. A note topic with
 * no tagged questions has `count: 0`, which Take a quiz reads as "use mixed
 * questions from this subject's papers".
 */
export function mergeTopicSubjects(catalogSubjects, noteSubjects) {
  const out = new Map()
  for (const s of Array.isArray(noteSubjects) ? noteSubjects : []) {
    if (!s || !s.slug) continue
    out.set(s.slug, {
      subject: s.subject,
      slug: s.slug,
      topics: (s.topics || []).map((t) => ({ ...t, count: 0, freeCount: 0, fromNotes: true })),
    })
  }
  for (const s of Array.isArray(catalogSubjects) ? catalogSubjects : []) {
    if (!s || !s.slug) continue
    if (!out.has(s.slug)) out.set(s.slug, { subject: s.subject || s.slug, slug: s.slug, topics: [] })
    const group = out.get(s.slug)
    for (const t of s.topics || []) {
      if (!t || !t.key) continue
      const hit = group.topics.find((x) => x.key === t.key)
      if (hit) Object.assign(hit, { count: Number(t.count) || 0, freeCount: Number(t.freeCount) || 0, label: hit.label || t.label })
      else group.topics.push({ ...t, count: Number(t.count) || 0, freeCount: Number(t.freeCount) || 0, fromNotes: false })
    }
  }
  return [...out.values()].filter((s) => s.topics.length)
}

/** "Unit 2: Decimals" and "3.2 Decimals" are both "Decimals". */
function plainTopicName(topic) {
  return bareTopic(String(topic ?? '').trim().replace(/^unit\s+\d+\s*[:.–-]\s*/i, ''))
}

/**
 * The Study a topic page for a topic the learner chose by NAME, or null when
 * that page does not list it (it would open its picker instead).
 *
 * `topicSubjects` is the merged list from `mergeTopicSubjects`; `subjects` is
 * every spelling the caller holds for the subject (id, label). The match is
 * exact on the key, never a near one, as everywhere else topics are linked.
 */
export function studyTopicLink(topicSubjects, { subjects = [], topic } = {}) {
  const key = topicKey(plainTopicName(topic))
  if (!key) return null
  const slugs = new Set((Array.isArray(subjects) ? subjects : [subjects]).map(subjectSlug).filter(Boolean))
  const group = (Array.isArray(topicSubjects) ? topicSubjects : []).find((s) => slugs.has(s?.slug))
  if (!group || !(group.topics || []).some((t) => t.key === key)) return null
  return `/study-topic?${new URLSearchParams({ subject: group.slug, topic: key }).toString()}`
}

/** The topics of one subject in that list, or []. */
export function topicsOfSubject(topicSubjects, subjects = []) {
  const slugs = new Set((Array.isArray(subjects) ? subjects : [subjects]).map(subjectSlug).filter(Boolean))
  return (Array.isArray(topicSubjects) ? topicSubjects : []).find((s) => slugs.has(s?.slug))?.topics || []
}
