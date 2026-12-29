/**
 * The past-paper quiz's reaction character: celebrating, oops, or neutral.
 *
 * Zing takes turns with Chipo (a learner) and Madam Mwila (a teacher) by
 * `seed`, usually the question number. Who appears for which pose lives in
 * shared/components/quizReaction.
 *
 * Still only three poses and deliberately no sad one. §3: nothing negative
 * ever animates. `oops` is a kind "go again" or a "you can do it" wave, the face
 * a person makes at a question they nearly had, not at a child who got it
 * wrong.
 */
import QuizReaction from '../../../../shared/components/quizReaction/QuizReaction'

export default function PaperReaction({ pose = 'neutral', seed = 0, className = 'pq-zed-art', ...rest }) {
  return <QuizReaction pose={pose} seed={seed} className={className} {...rest} />
}
