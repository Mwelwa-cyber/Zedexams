/**
 * What the quiz says after a checked answer, in one box under the choices:
 * a character, the verdict in words, the right answer and one explanation.
 *
 * It used to be three things at once (a cartoon over the choices, an owl tip
 * and a second explanation box), and the cartoon hid the right answer.
 */
import QuizReaction from '../../../shared/components/quizReaction/QuizReaction'
import { runMoment } from '../../../shared/components/quizReaction/quizReactionCore'
import RichContent, { getRichPlainText } from '../../../editor/RichContent'

export const feedbackBoxId = (questionId) => `quiz-feedback-${questionId}`

export default function AnswerFeedback({ questionId, seed = 0, run = 0, correct, title, explanation, children }) {
  const inARow = correct ? runMoment(run) : null
  const ink = correct ? 'quiz-ink-correct' : 'quiz-ink-wrong'
  // An empty rich-text document is a long string with nothing in it.
  const hasExplanation = getRichPlainText(explanation).trim().length > 0
  return (
    <div
      id={feedbackBoxId(questionId)}
      role="status"
      className={`quiz-feedback rounded-2xl border-2 p-4 ${correct ? 'quiz-verdict-correct' : 'quiz-verdict-wrong'}`}
    >
      <div className="quiz-feedback-char">
        <QuizReaction pose={correct ? 'celebrate' : 'oops'} seed={seed} character={inARow?.character} act={inARow?.act} />
      </div>
      <p className={`text-lg font-black ${ink}`}>{title}{inARow && ` ${inARow.words}`}</p>
      {children && <div className={`mt-1 text-sm ${ink}`}>{children}</div>}
      {hasExplanation && (
        <RichContent value={explanation} className="quiz-feedback-why mt-2 text-sm leading-relaxed theme-text" />
      )}
    </div>
  )
}
