/**
 * The paper's marking key, for teachers only (2026-12-26): each question's
 * right answer. Explanations are off until SHOW_KEY_EXPLANATIONS
 * (lib/markingKeyCore.js) turns them on. It is a tab on the paper's page, drawn only for a teacher or an admin, so there is no address a
 * learner could open. Loaded when the tab is first pressed.
 *
 * It reads the quiz's questions, which the learner's quiz reads too (a practice
 * quiz marks itself on the phone), so nothing new is made readable here.
 */
import { useEffect, useMemo, useState } from 'react'
import { loadPublicQuiz, QUIZ_LOAD } from '../../../../utils/pastPaperQuiz'
import { paperQuizIsAttached } from '../../../../utils/pastPaperQuizStatus'
import { whenAppCheckReady } from '../../../../firebase/config'
import RichContent from '../../../../editor/RichContent'
import LearnerLoading from '../../../../shared/components/LearnerLoading'
import { OptionPicture } from '../../quiz/components/QuestionCard'
import { buildMarkingKey } from '../../lib/markingKeyCore'

function KeyRow({ row }) {
  const { question, explanation } = row
  return (
    <li className="zs-key-row">
      <span className="zs-key-n">{row.n}</span>
      <div className="zs-key-body">
        <div className="zs-key-q">
          <RichContent value={question.textJSON ?? question.text ?? ''} fallback={<p>{row.stem}</p>} />
        </div>
        <p className="zs-key-a">
          {row.letter ? <><b>{row.letter}</b>{row.answer ? ` ${row.answer}` : ''}</> : 'No answer recorded yet'}
        </p>
        {row.letter && <OptionPicture question={question} index={row.index} />}
        {explanation && (
          <p className="zs-key-why">
            {explanation.text}
            {!explanation.checked && <span className="zs-key-flag">Not checked yet</span>}
          </p>
        )}
      </div>
    </li>
  )
}

export default function MarkingKeyPanel({ paper }) {
  // null while loading, then { rows } or { problem: 'none' | 'failed' }.
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const quizId = paperQuizIsAttached(paper) ? paper.quizId : null

  useEffect(() => {
    let cancelled = false
    setState(null)
    if (!quizId) { setState({ problem: 'none' }); return undefined }
    whenAppCheckReady()
      .then(() => loadPublicQuiz(quizId))
      .then(({ outcome, questions }) => {
        if (cancelled) return
        if (outcome === QUIZ_LOAD.OK && questions.length) setState({ questions })
        else setState({ problem: outcome === QUIZ_LOAD.FAILED ? 'failed' : 'none' })
      })
      .catch(() => { if (!cancelled) setState({ problem: 'failed' }) })
    return () => { cancelled = true }
  }, [quizId, attempt])
  const retry = () => setAttempt((n) => n + 1)

  const rows = useMemo(() => buildMarkingKey(state?.questions), [state])

  if (!state) return <LearnerLoading shape="list" label="Loading the marking key…" onRetry={retry} />
  if (state.problem) {
    return (
      <div className="zs-paper-card" role={state.problem === 'failed' ? 'alert' : undefined}>
        <p className="zs-paper-card-p">
          {state.problem === 'failed'
            ? "We couldn't load the marking key. Check your connection and try again."
            : 'There is no marking key for this paper yet.'}
        </p>
        {state.problem === 'failed' && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block zs-paper-gap" onClick={retry}>Try again</button>
        )}
      </div>
    )
  }

  return (
    <section className="zs-paper-card" aria-label="Marking key">
      <div className="zs-paper-card-head"><h2 className="zs-paper-card-h">Marking key</h2></div>
      <p className="zs-paper-card-p">
        {`${rows.length} questions. Only teachers see this page. If a number differs from your printed paper, go by the question's words.`}
      </p>
      <ol className="zs-key">{rows.map((row) => <KeyRow key={row.id} row={row} />)}</ol>
    </section>
  )
}
