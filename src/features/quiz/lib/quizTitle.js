/**
 * Quiz titles as a learner reads them. The quizzes that go with the notes are
 * all named "3.8 Notices — Practice Quiz", so a list of them says "Practice
 * Quiz" on every row and cuts off the words that differ.
 */
const SUFFIX = /\s+[—–-]\s+Practice Quiz\s*$/i

export function shortQuizTitle(title) {
  const text = typeof title === 'string' ? title.trim() : ''
  return text.replace(SUFFIX, '') || text
}

/** True when a topic only repeats the title it would be printed under. */
export function topicRepeatsTitle(topic, title) {
  const plain = (value) => shortQuizTitle(value).replace(/\s+/g, ' ').toLowerCase()
  return Boolean(plain(topic)) && plain(topic) === plain(title)
}
