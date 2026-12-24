/**
 * QuizPreview — "Try it as a learner": the quiz with the learner's own answer
 * buttons, no timer, and nothing saved.
 *
 * TeacherQuizTools loads this file when the teacher presses the button; it
 * brings the question renderer with it, which nothing else on Notes & Guides
 * needs. Escape (and so the Android back button) closes it.
 */
import { useRef, useState } from 'react'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { normaliseAssessment, canRender } from '../../../engines/assessment-engine'
import { QuestionRenderer, QuestionPrompt } from '../../../engines/assessment-engine/render'
import { printableQuestion } from '../../../engines/export-engine/noteQuizToPdf'

export default function QuizPreview({ data, onClose }) {
  const panelRef = useRef(null)
  useFocusTrap(panelRef, { onEscape: onClose })
  const assessment = normaliseAssessment({ source: 'quiz', quiz: data.quiz, questions: data.questions })
  const printable = data.questions.map(printableQuestion)
  const [answers, setAnswers] = useState({})
  const [checked, setChecked] = useState(false)

  const choiceQs = assessment.questions.filter((q) => canRender(q.type))
  const right = choiceQs.filter((q) => answers[q.id] != null && answers[q.id] === q.correctIndex).length

  return (
    <div className="tng-modal" role="dialog" aria-modal="true" aria-label="Try the quiz as a learner">
      <div ref={panelRef} className="tng-modal-panel tng-card">
        <div className="tng-modal-head">
          <div>
            <div className="tng-muted text-xs font-bold uppercase tracking-wider">Learner preview · no timer · nothing saved</div>
            <h2 className="text-lg font-bold">{data.quiz?.title || 'Practice quiz'}</h2>
          </div>
          <button type="button" className="tng-btn" onClick={onClose}>Close</button>
        </div>

        <div className="tng-modal-body flex flex-col gap-6">
          {assessment.questions.map((q, i) => (
            <div key={q.id}>
              {canRender(q.type) ? (
                <QuestionRenderer
                  question={q}
                  number={i + 1}
                  answer={answers[q.id] ?? null}
                  revealed={checked}
                  onAnswer={(idx) => { if (!checked) setAnswers((a) => ({ ...a, [q.id]: idx })) }}
                />
              ) : (
                <>
                  <QuestionPrompt question={q} number={i + 1} />
                  <p className="tng-muted mt-2 text-sm">Learners write this answer. It is in the answer key.</p>
                </>
              )}
              {(printable[i]?.images || []).map((src) => (
                <img key={src} src={src} alt="" className="tng-quiz-img" loading="lazy" />
              ))}
            </div>
          ))}
        </div>

        <div className="tng-modal-foot">
          {checked ? (
            <>
              <span className="font-bold">{right} of {choiceQs.length} right</span>
              <button type="button" className="tng-btn" onClick={() => { setAnswers({}); setChecked(false) }}>Try again</button>
            </>
          ) : (
            <button type="button" className="tng-btn tng-btn-primary" onClick={() => setChecked(true)}>Check my answers</button>
          )}
        </div>
      </div>
    </div>
  )
}
