/**
 * paperProgress — what the builder's status chip says is left to do.
 *
 * The chip used to read "N to fix", where N was every blocking issue on the
 * paper. A question the teacher has not started is several of those at once (no
 * text, no options, no answer), so a template that lays out fifteen blank
 * questions opened on "95 to fix" before a single word was typed. That is not
 * ninety-five mistakes; it is fifteen questions still to write.
 *
 * So the count is split by what the teacher would do about it:
 *
 *   • to WRITE — questions with nothing in them yet (`isQuestionBlank`)
 *   • to FIX   — blocking issues on questions that HAVE been started, plus the
 *                paper-level ones (no title, a section with no questions, marks
 *                that do not add up)
 *
 * **This is wording only. It gates nothing.** Save and every export still read
 * `computePaperHealth` and the export-readiness gate, where a blank question
 * blocks exactly as before — a paper with an unwritten question must not print.
 * Nothing here may be used to decide whether a paper can leave the studio.
 *
 * Pure, so it tests under plain node.
 */

import { isQuestionBlank } from '../../../utils/quizSections.js'

function asArray(value) {
  return Array.isArray(value) ? value : []
}

/** Every question on the paper, standalone and inside passages, in order. */
function paperQuestions(sections) {
  return asArray(sections).flatMap((section) => {
    if (!section || section.kind === 'pagebreak') return []
    if (section.kind === 'passage') return asArray(section.passage?.questions)
    return section.question ? [section.question] : []
  })
}

/**
 * @param {object} input
 * @param {Array}  input.sections  the studio's sections (standalone / passage / pagebreak)
 * @param {Array<{severity?: string, localId?: string|null}>} input.issues
 *        collectQuizIssues() output. `severity: 'warn'` rows are advisory and ignored.
 * @param {number} [input.otherBlockerCount] paper-level blockers that do not come
 *        from collectQuizIssues (the export validation report's).
 * @returns {{ questionCount: number, toWrite: number, toFix: number }}
 */
export function summarisePaperProgress({ sections = [], issues = [], otherBlockerCount = 0 } = {}) {
  const questions = paperQuestions(sections)
  const blankIds = new Set()
  let toWrite = 0
  for (const question of questions) {
    if (!isQuestionBlank(question)) continue
    toWrite += 1
    if (question.localId) blankIds.add(question.localId)
  }

  const toFixFromIssues = asArray(issues).filter((issue) => {
    if (!issue || issue.severity === 'warn') return false
    // An issue on a question nobody has started is that question still being
    // "to write" — already counted once above, not once per missing field.
    return !(issue.localId && blankIds.has(issue.localId))
  }).length

  const extra = Number.isFinite(otherBlockerCount) && otherBlockerCount > 0 ? Math.floor(otherBlockerCount) : 0

  return { questionCount: questions.length, toWrite, toFix: toFixFromIssues + extra }
}

/**
 * The chip's words and tone for a progress summary.
 *
 * `tone` is 'fix' when something already written needs correcting (the amber
 * chip), 'write' when the only thing left is unwritten questions (a quiet
 * chip — an empty question is not a warning), and 'done' when neither.
 */
export function describePaperProgress(progress) {
  const toFix = Math.max(0, Number(progress?.toFix) || 0)
  const toWrite = Math.max(0, Number(progress?.toWrite) || 0)
  if (toFix > 0 && toWrite > 0) return { tone: 'fix', label: `${toFix} to fix · ${toWrite} to write` }
  if (toFix > 0) return { tone: 'fix', label: `${toFix} to fix` }
  if (toWrite > 0) return { tone: 'write', label: `${toWrite} to write` }
  return { tone: 'done', label: '' }
}
