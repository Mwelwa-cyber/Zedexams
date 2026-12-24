/**
 * May this quiz go live from a list (Manage content, Content approvals)?
 *
 * The lists used to publish anything: an empty quiz, or a past paper whose
 * questions nobody had answered, went straight to learners. They now ask the
 * same questions the Quiz Editor's Publish asks, from the same check
 * (`collectQuizIssues`), plus "has every question got an answer".
 *
 * Pure — no React, no Firebase — so the plain-node test imports it directly.
 */
import { collectQuizIssues, countUnansweredQuestions } from '../../../utils/quizValidation.js'
import { hydrateQuizSections } from '../../../utils/quizSections.js'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** What stops this quiz being published, in words, or '' when nothing does. */
export function whyNotPublish(quiz = {}, questions = []) {
  if (!questions.length) return 'It has no questions.'
  const unanswered = countUnansweredQuestions(questions)
  const { sections, parts } = hydrateQuizSections(questions, quiz.passages || [], quiz.parts || [])
  const { issues } = collectQuizIssues({ form: quiz, sections, parts })
  const errors = issues.filter(issue => issue.severity !== 'warn')
  const toFix = new Set(errors.map(issue => issue.localId || issue.id)).size
  const reasons = []
  if (unanswered) reasons.push(`${plural(unanswered, 'question')} with no answer chosen`)
  if (toFix) reasons.push(`${plural(toFix, 'thing')} to fix`)
  return reasons.length ? `It has ${reasons.join(' and ')}.` : ''
}

/**
 * Check several quizzes, a few at a time. `loadQuestions(id)` must throw when
 * the questions cannot be read: a failed read is never "nothing wrong".
 * @returns {Promise<{ready: object[], blocked: {quiz: object, reason: string}[]}>}
 */
export async function checkQuizzes(quizzes = [], loadQuestions, atOnce = 4) {
  const ready = []
  const blocked = []
  for (let i = 0; i < quizzes.length; i += atOnce) {
    const group = quizzes.slice(i, i + atOnce)
    const reasons = await Promise.all(group.map(async quiz => {
      try {
        return whyNotPublish(quiz, await loadQuestions(quiz.id))
      } catch {
        return 'Its questions could not be checked. Try again when the connection is better.'
      }
    }))
    group.forEach((quiz, n) => {
      if (reasons[n]) blocked.push({ quiz, reason: reasons[n] })
      else ready.push(quiz)
    })
  }
  return { ready, blocked }
}
