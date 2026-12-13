/**
 * The past-paper quiz's reaction character: celebrating, oops, or neutral.
 *
 * This used to be a small flat drawing of Zed standing in for his commissioned
 * 3D poses. It now shows those real poses, taking turns with Chipo (a learner)
 * and Madam Mwila (a teacher) by `seed`, usually the question number. Who
 * appears for which pose lives in shared/components/quizReaction.
 *
 * Still only three poses and deliberately no sad one. §3: nothing negative
 * ever animates. `oops` is a head-scratch or a "you can do it" wave, the face
 * a person makes at a question they nearly had, not at a child who got it
 * wrong.
 */
import QuizReaction from '../../../../shared/components/quizReaction/QuizReaction'

export default function ZedReaction({ pose = 'neutral', seed = 0, className = 'pq-zed-art' }) {
  return <QuizReaction pose={pose} seed={seed} className={className} />
}
