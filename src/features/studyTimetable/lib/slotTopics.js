/**
 * The topics a study slot can open: the grade's published notes (titles only)
 * and the topic-quiz catalog, merged as Study a topic lists them. Two small
 * reads, kept for the rest of the visit. A slot keeps the topic's name as
 * text; the link is worked out here each time, so it follows the notes.
 */
import { getGradeNoteTitles, getTopicCatalog } from '../../../utils/topicQuizCatalog.js'
import { mergeTopicSubjects, studyTopicLink, subjectsFromNotes } from '../../../shared/utils/notesTopics.js'
import { gradeKey, subjectsForGrade } from '../../../shared/utils/topicQuizLinks.js'

const kept = new Map() // grade → promise

/** Never rejects: with no answer a slot opens its subject page instead. */
export function loadSlotTopics(grade) {
  const g = gradeKey(grade)
  if (!g) return Promise.resolve([])
  if (!kept.has(g)) {
    const read = Promise.all([
      getTopicCatalog().catch(() => null),
      getGradeNoteTitles(g).catch(() => null),
    ]).then(([catalog, notes]) => {
      if (!notes || notes.length === 0) kept.delete(g) // ask again next time
      return mergeTopicSubjects(subjectsForGrade(catalog, g), subjectsFromNotes(notes))
    })
    kept.set(g, read)
  }
  return kept.get(g)
}

/** Where "Study" on a slot goes: its topic when that opens, else its subject. */
export function slotPath(slot, { topicSubjects = [], subjectLabel = '' } = {}) {
  return studyTopicLink(topicSubjects, { subjects: [slot.subject, subjectLabel], topic: slot.topic })
    || `/subjects/${encodeURIComponent(slot.subject)}`
}
