/**
 * Zing in the past-paper quiz: celebrating, oops, or neutral (see
 * shared/components/quizReaction).
 *
 * Still only three poses and deliberately no sad one. §3: nothing negative
 * ever animates. `oops` is a kind "go again", the face a friend makes at a
 * question they nearly had, not at a child who got it wrong.
 */
import QuizReaction from '../../../../shared/components/quizReaction/QuizReaction'

export default function PaperReaction({ pose = 'neutral', seed = 0, className = 'pq-zed-art', ...rest }) {
  return <QuizReaction pose={pose} seed={seed} className={className} {...rest} />
}
