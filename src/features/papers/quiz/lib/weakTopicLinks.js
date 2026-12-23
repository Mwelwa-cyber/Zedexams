/**
 * Where "What to work on next" can send a learner for one weak topic.
 *
 *   signed-in learner  the published note on the topic, and Take a quiz on it
 *                      (which saves its score);
 *   anyone else        the public topic quiz (/topics), when there is one.
 *
 * A topic with no match gets no link, never a near one: the page then shows
 * the plain box it always did. The matching rule is the shared one
 * (`sameTopic`: exact apart from case, spacing and a section number).
 *
 * Pure: node-tested (test:paper-attempts), no Firebase.
 */
import {
  findTopicQuiz, gradeKey, practiceQuizPath, sameTopic, subjectSlug, subjectsForGrade, topicKey,
} from '../../../../shared/utils/topicQuizLinks.js'
import { isTopicNote, noteTopicLabel } from '../../../../shared/utils/notesTopics.js'

/** The names a question is filed under when nobody has tagged it. */
const UNTAGGED = new Set(['', 'general'])

function noteFor(notes, slugs, topic) {
  const usable = (Array.isArray(notes) ? notes : [])
    .filter((n) => n?.id && n.noteFormat && slugs.includes(subjectSlug(n.subject)) && isTopicNote(n))
  return usable.find((n) => sameTopic(n.title, topic)) || usable.find((n) => sameTopic(n.topic, topic)) || null
}

/**
 * @param {object} args
 * @param {string} args.topic            the topic's name, as the paper tags it
 * @param {string[]} args.subjects       every name held for the paper's subject
 * @param {string|number} args.grade     the paper's grade
 * @param {boolean} [args.learner]       a signed-in learner of this grade
 * @param {Array} [args.notes]           the grade's note list (titles only)
 * @param {object} [args.catalog]        topicQuizIndex/catalog
 * @param {boolean} [args.unlocked]      premium
 * @returns {{note: string|null, practise: string|null}}
 */
export function weakTopicLinks({
  topic, subjects = [], grade, learner = false, notes = [], catalog = null, unlocked = false,
} = {}) {
  const none = { note: null, practise: null }
  if (UNTAGGED.has(topicKey(topic))) return none
  const slugs = subjects.map(subjectSlug).filter(Boolean)
  if (!slugs.length || !gradeKey(grade)) return none
  if (!learner) {
    const quiz = findTopicQuiz(catalog, { grade, subjects, topic, unlocked })
    return { note: null, practise: quiz?.path || null }
  }
  const note = noteFor(notes, slugs, topic)
  // Take a quiz lists a topic that has a note, or tagged questions.
  if (note) {
    return {
      note: `/notes/${note.id}`,
      practise: practiceQuizPath({ subject: note.subject, topic: noteTopicLabel(note.title) }),
    }
  }
  const tagged = subjectsForGrade(catalog, grade)
    .filter((s) => slugs.includes(s.slug))
    .flatMap((s) => s.topics.map((t) => ({ slug: s.slug, key: t.key, label: t.label || t.key })))
    .find((t) => t.key === topicKey(topic) || sameTopic(t.label, topic))
  return { note: null, practise: tagged ? practiceQuizPath({ subject: tagged.slug, topic: tagged.key }) : null }
}
