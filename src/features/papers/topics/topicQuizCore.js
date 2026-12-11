/**
 * Topic quizzes — the pure half of the learner side.
 *
 * The server writes `topicQuizIndex/{grade}_{subject}` (see
 * functions/topicQuiz/topicQuizIndexCore.js): for each topic, references to
 * tagged past-paper questions. This module picks ten of them for one go.
 *
 * Two rules shape the pick:
 *
 *   • Spread across papers. Ten questions from one year is that year's paper
 *     again; a topic quiz is worth having because it mixes years. So the pick
 *     takes one question from each paper in turn before taking a second.
 *   • The free set holds. A learner without premium gets only questions that
 *     sit inside each paper's free run, the same questions the paper quiz
 *     already gives them for free.
 *
 * A fresh pick every time, so "Try another ten" is a new set.
 */

export const TOPIC_QUIZ_LENGTH = 10

/** Fisher–Yates on a copy, with an injectable random source for tests. */
function shuffled(list, rng) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** The refs a learner may draw on. */
export function availableRefs(refs, { unlocked = false } = {}) {
  const list = Array.isArray(refs) ? refs.filter((r) => r && r.quizId && r.id) : []
  return unlocked ? list : list.filter((r) => r.free === true)
}

/**
 * Pick up to `count` refs, one paper at a time.
 *
 * @returns {Array<object>} refs in the order they will be asked
 */
export function pickTopicQuestions(refs, { count = TOPIC_QUIZ_LENGTH, unlocked = false, rng = Math.random } = {}) {
  const pool = availableRefs(refs, { unlocked })
  const byPaper = new Map()
  for (const ref of pool) {
    if (!byPaper.has(ref.quizId)) byPaper.set(ref.quizId, [])
    byPaper.get(ref.quizId).push(ref)
  }
  const queues = shuffled([...byPaper.values()], rng).map((q) => shuffled(q, rng))
  const picked = []
  while (picked.length < count && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (picked.length >= count) break
      if (q.length) picked.push(q.shift())
    }
  }
  return picked
}

/**
 * The question as the runner needs it. The question's own fields are passed
 * through untouched; only the runner's bookkeeping is added.
 *
 * `id` is made unique across papers, because two papers can both have a
 * question called "q12" and the runner keys answers by id. `section` is the
 * runner's own meta line, so the learner sees which paper a question is from.
 */
export function toRunnerQuestion(ref, data) {
  return {
    ...data,
    id: `${ref.quizId}~${ref.id}`,
    sourceQuestionId: ref.id,
    sourceQuizId: ref.quizId,
    section: ref.source ? `From the ${ref.source}${ref.n ? `, question ${ref.n}` : ''}` : '',
  }
}

/** The /topics/... link for a topic. */
export function topicQuizPath({ grade, slug, key }) {
  return `/topics/${encodeURIComponent(String(grade))}/${encodeURIComponent(String(slug))}/${encodeURIComponent(String(key))}`
}

/** "8 of 10" for the results line. */
export function scoreLine(marked) {
  const total = marked?.total ?? 0
  const right = marked?.right ?? 0
  return `${right} of ${total}`
}
