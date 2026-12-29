/**
 * NoteEnd: the one card at the end of a note (FinishCard), with one main next
 * step. Puff, the friend in the notes, jumps for joy on it.
 *
 * Learn: take the quiz; once the learner has a score on it, the next note.
 * Revise: test yourself again. When the quiz is not open to this learner the
 * next note leads and the plan is offered beside it. There is always a quiet
 * way back to where they came from.
 */
import FinishCard from '../../../shared/components/FinishCard'
import PuffFriend from '../../../shared/characters/PuffFriend'

const FINDING = { label: 'Finding your next note…', disabled: true, 'aria-busy': true }

/** Pure: the buttons, in order. The first one is the main button. */
export function noteEndSteps({ mode, endQuiz, nextNote, onUnlockQuiz, onRevise }) {
  const learn = mode === 'learn'
  const open = endQuiz && !endQuiz.locked
  const quiz = open && { label: endQuiz.best ? 'Try the quiz again' : 'Take the quiz', to: `/quiz/${endQuiz.quizId}` }
  const finding = nextNote?.finding
  const next = nextNote && !finding && { label: `Next note: ${nextNote.title}`, onClick: nextNote.open }
  const plans = endQuiz?.locked && { label: 'See plans', onClick: onUnlockQuiz }
  const revise = learn && { label: 'Revise the key points', onClick: onRevise }
  // Waiting for the next note matters only when it would be the main button.
  const nextOrWait = finding ? FINDING : next

  const quizFirst = quiz && (!learn || !endQuiz.best)
  return (quizFirst ? [quiz, next, revise] : [nextOrWait, quiz || plans, revise]).filter(Boolean)
}

export default function NoteEnd({
  mode, endQuiz = null, nextNote = null, name = '', backLabel, onBack, onUnlockQuiz, onRevise, children,
}) {
  const learn = mode === 'learn'
  const { best, locked } = endQuiz || {}
  const line = locked
    ? 'The quiz for this note needs an active plan.'
    : best
      ? `Your best quiz score: ${best.score} out of ${best.totalMarks}.`
      : endQuiz
        ? 'Take the quiz to see how much you remember.'
        : learn
          ? 'You can come back and revise it in Notes at any time.'
          : 'Read it again before your next test.'

  const back = { label: backLabel, onClick: onBack }
  const [main, ...more] = noteEndSteps({ mode, endQuiz, nextNote, onUnlockQuiz, onRevise })
  return (
    <div className="lhx-note-end" data-testid="note-end">
      <FinishCard
        name={name}
        face={<PuffFriend act="done" />}
        title={learn ? undefined : endQuiz && !locked ? 'Test yourself' : 'That is the whole note'}
        line={line}
        next={main || back}
        more={more}
        home={main ? back : null}
      >
        {children}
      </FinishCard>
    </div>
  )
}
