/**
 * TeacherQuizTools — what a teacher gets for a note's practice quiz on
 * /teacher/notes-guides, in place of the learner's "Take the quiz" button.
 *
 * Learners sit the quiz in the timed quiz runner. Teachers use it in class,
 * so they get:
 *   • the quiz as a printable PDF (questions only, ready to copy);
 *   • the answer key as a SEPARATE PDF, so the class copy never carries it;
 *   • an optional "Try it as a learner" preview: the same answer buttons a
 *     learner sees, with no timer, and nothing saved anywhere.
 *
 * The quiz and its questions are read once, on the first press, through the
 * same reads the learner runner uses (getQuizById / getQuestions). Nothing is
 * written. Firestore rules decide whether this account may read the
 * questions; when it may not, getQuestions returns [] and the card says the
 * questions could not be loaded rather than printing an empty paper.
 */
import { useState } from 'react'
import { useFirestore } from '../../../hooks/useFirestore'
import { useAuth } from '../../../contexts/AuthContext'
import { isFreePlanTeacher } from '../../../utils/teacherLibraryService'
import { normaliseAssessment, canRender } from '../../../engines/assessment-engine'
import { QuestionRenderer, QuestionPrompt } from '../../../engines/assessment-engine/render'
import { downloadNoteQuizPdf, printableQuestion } from '../../../engines/export-engine/noteQuizToPdf'

const NOT_LOADED = 'Couldn\'t load this quiz\'s questions. Check your connection and try again.'

function Preview({ data, onClose }) {
  const assessment = normaliseAssessment({ source: 'quiz', quiz: data.quiz, questions: data.questions })
  const printable = data.questions.map(printableQuestion)
  const [answers, setAnswers] = useState({})
  const [checked, setChecked] = useState(false)

  const choiceQs = assessment.questions.filter((q) => canRender(q.type))
  const right = choiceQs.filter((q) => answers[q.id] != null && answers[q.id] === q.correctIndex).length

  return (
    <div className="tng-modal" role="dialog" aria-modal="true" aria-label="Try the quiz as a learner">
      <div className="tng-modal-panel tng-card">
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

export default function TeacherQuizTools({ quizId, quizTitle }) {
  const { getQuizById, getQuestions } = useFirestore()
  const { userProfile, isAdmin } = useAuth()
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)

  if (!quizId) return null

  async function load() {
    if (data) return data
    const [quiz, questions] = await Promise.all([getQuizById(quizId), getQuestions(quizId)])
    if (!quiz || !Array.isArray(questions) || !questions.length) throw new Error(NOT_LOADED)
    const loaded = { quiz, questions }
    setData(loaded)
    return loaded
  }

  async function run(kind) {
    setError('')
    setBusy(kind)
    try {
      const loaded = await load()
      if (kind === 'preview') setPreviewOpen(true)
      else {
        await downloadNoteQuizPdf(loaded, {
          includeAnswers: kind === 'key',
          attribution: isFreePlanTeacher({ userProfile, isAdmin }),
        })
      }
    } catch (err) {
      setError(err?.message === NOT_LOADED ? NOT_LOADED : 'Something went wrong making the PDF. Please try again.')
    } finally {
      setBusy('')
    }
  }

  const title = quizTitle || data?.quiz?.title || 'Practice quiz'

  return (
    <div className="tng-box tng-quiz" data-testid="teacher-quiz-tools">
      <div className="tng-box-head">📝 {title}</div>
      <p className="tng-muted text-[13.5px]">
        Print it for your class. The answer key is a separate file, so the class copy has no answers.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" className="tng-btn tng-btn-primary" disabled={!!busy} onClick={() => run('quiz')}>
          {busy === 'quiz' ? 'Making the PDF…' : 'Download quiz (PDF)'}
        </button>
        <button type="button" className="tng-btn" disabled={!!busy} onClick={() => run('key')}>
          {busy === 'key' ? 'Making the PDF…' : 'Download answer key (PDF)'}
        </button>
        <button type="button" className="tng-btn" disabled={!!busy} onClick={() => run('preview')}>
          {busy === 'preview' ? 'Loading…' : 'Try it as a learner'}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-[13.5px] font-semibold">{error}</p> : null}
      {previewOpen && data ? <Preview data={data} onClose={() => setPreviewOpen(false)} /> : null}
    </div>
  )
}
