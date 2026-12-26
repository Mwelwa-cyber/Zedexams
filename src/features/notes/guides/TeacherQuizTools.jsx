/**
 * NOT SHOWN ANYWHERE since 2026-12-26: the owner took the notes' quizzes off
 * the teacher's side with the notes. Kept, not deleted, in case it is wanted
 * again.
 *
 * TeacherQuizTools — what a teacher got for a note's practice quiz on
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
 * same reads the learner runner uses (getQuizById / getQuestions), and the PDF
 * and preview code is loaded then too. Nothing is
 * written. Firestore rules decide whether this account may read the
 * questions; when it may not, getQuestions returns [] and the card says the
 * questions could not be loaded rather than printing an empty paper.
 */
import { useCallback, useRef, useState } from 'react'
import { useFirestore } from '../../../hooks/useFirestore'
import { useAuth } from '../../../contexts/AuthContext'
import { isFreePlanTeacher } from '../../../utils/teacherLibraryService'

const NOT_LOADED = 'Couldn\'t load this quiz\'s questions. Check your connection and try again.'

export default function TeacherQuizTools({ quizId, quizTitle }) {
  const { getQuizById, getQuestions } = useFirestore()
  const { userProfile, isAdmin } = useAuth()
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [Preview, setPreview] = useState(null) // the component, while open
  const previewButton = useRef(null)
  const closePreview = useCallback(() => {
    setPreview(null)
    // The button was disabled while the quiz loaded, which drops its focus.
    requestAnimationFrame(() => previewButton.current?.focus())
  }, [])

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
      if (kind === 'preview') {
        const mod = await import('./QuizPreview')
        setPreview(() => mod.default)
      } else {
        const { downloadNoteQuizPdf } = await import('../../../engines/export-engine/noteQuizToPdf')
        await downloadNoteQuizPdf(loaded, {
          includeAnswers: kind === 'key',
          schoolName: typeof userProfile?.school === 'string' ? userProfile.school : '',
          attribution: isFreePlanTeacher({ userProfile, isAdmin }),
        })
      }
    } catch (err) {
      if (err?.message === NOT_LOADED) setError(NOT_LOADED)
      else if (kind === 'preview') setError('The quiz could not open. Check your connection and try again.')
      else setError('Something went wrong making the PDF. Please try again.')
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
        <button ref={previewButton} type="button" className="tng-btn" disabled={!!busy} onClick={() => run('preview')}>
          {busy === 'preview' ? 'Loading…' : 'Try it as a learner'}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-[13.5px] font-semibold">{error}</p> : null}
      {Preview && data ? <Preview data={data} onClose={closePreview} /> : null}
    </div>
  )
}
