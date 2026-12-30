/**
 * Zing reacting to a quiz answer or a finished quiz (see quizReactionCore.js).
 * `act` is another of Zing's moves for the same moment (three right answers in
 * a row). `seed`, usually the question number, makes Zing move afresh for the
 * next question.
 *
 * Purely decorative: the verdict is always said in words next to it, so the
 * whole thing is aria-hidden.
 */
import ZingFriend from '../../characters/ZingFriend'
import { actFor } from './quizReactionCore'
import './quizReaction.css'

export default function QuizReaction({ pose = 'neutral', seed = 0, act, className = '' }) {
  return (
    <span className={`qr ${className}`.trim()} aria-hidden="true" data-character="zing">
      <ZingFriend key={seed} act={act || actFor(pose)} />
    </span>
  )
}
