/**
 * The pages around a quiz that is not running: the start card, and the loading,
 * error and empty pages. All four carry the way back and the learner colours.
 * The route is outside the learner shell, so the frame draws its own `.lhx`.
 */
import { useState } from 'react'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { subjectIdOf, subjectPictureUrl } from '../../learnerHome'

export function QuizPageFrame({ quizId, back, title, busy = false, children }) {
  return (
    <div className="quiz-proto lhx lhx-bare" aria-busy={busy || undefined}>
      <SeoHelmet title={title} path={`/quiz/${quizId}`} noIndex />
      <main className="lhx-page quiz-cover">
        <LearnerPageTop back={back} title={title} />
        {children}
      </main>
    </div>
  )
}

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

export default function QuizStartCard({ quiz, questionCount, canExam, examMinutes, onStart, onLocked }) {
  const [mode, setMode] = useState('practice')
  const [noPicture, setNoPicture] = useState(false)
  const picture = subjectPictureUrl(subjectIdOf(quiz.subject))
  // Only what the quiz really has: many carry no term, and some no marks.
  const about = [quiz.subject, quiz.grade && `Grade ${quiz.grade}`, quiz.term && `Term ${quiz.term}`].filter(Boolean).join(' · ')
  const marks = Number(quiz.totalMarks) || 0
  const size = [questionCount > 0 && many(questionCount, 'question'), marks > 0 && many(marks, 'mark')].filter(Boolean).join(', ')
  const choices = [
    { id: 'practice', label: 'Practice', sub: 'See if you are right after each answer. No clock.' },
    { id: 'exam', label: 'Exam', sub: `${many(examMinutes, 'minute')} on the clock. Your answers are marked at the end.`, locked: !canExam },
  ]

  return (
    <section className="quiz-cover-card" aria-label="Start this quiz">
      <div className="quiz-cover-head">
        {picture && !noPicture && (
          <img src={picture} alt="" width="64" height="64" className="quiz-cover-pic" onError={() => setNoPicture(true)} />
        )}
        <div>
          {size && <p className="quiz-cover-size">{size}</p>}
          <p className="quiz-cover-about">{about}</p>
        </div>
      </div>

      <div className="quiz-cover-modes" role="group" aria-label="How do you want to do it?">
        {choices.map((choice) => {
          const on = mode === choice.id
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={choice.locked ? undefined : on}
              onClick={() => (choice.locked ? onLocked() : setMode(choice.id))}
              className={`quiz-cover-mode${on ? ' is-on' : ''}`}
            >
              <span className="quiz-cover-mode-name">
                {choice.label}
                {choice.locked && <span className="quiz-cover-lock">🔒 Premium</span>}
              </span>
              <span className="quiz-cover-mode-sub">{choice.sub}</span>
              {!choice.locked && <span className="quiz-cover-dot" aria-hidden="true" />}
            </button>
          )
        })}
      </div>

      <button type="button" onClick={() => onStart(mode)} className="lhx-btn lhx-btn-primary lhx-btn-block">
        {mode === 'exam' ? 'Start exam' : 'Start practice'}
      </button>
    </section>
  )
}
