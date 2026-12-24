/**
 * First-visit cards for the learner hubs.
 *
 * Every line here must be true on the page it opens over, for a free, a
 * premium and a new learner alike: say only what is on the screen. Each card
 * has its own localStorage key, so closing one does not close the others.
 */

import OnboardingOverlay from './OnboardingOverlay'

const QUIZZES_STEPS = [
  {
    id: 'welcome',
    title: 'All the quizzes',
    body: 'Tap a subject to see its quizzes, or search for a topic. A quiz with a padlock needs Premium. Take a quiz has free questions too.',
    icon: '✏️',
  },
]

const LESSONS_STEPS = [
  {
    id: 'welcome',
    title: 'Slide lessons',
    body: 'Pick a subject, open a lesson, and move through it one slide at a time.',
    icon: '📖',
  },
]

const GAMES_STEPS = [
  {
    id: 'welcome',
    title: 'Learning games',
    body: 'Short games that help you practise your school subjects. Tap a game to play it.',
    icon: '🎮',
  },
  {
    id: 'daily',
    title: 'Today’s challenge',
    body: 'There is one challenge each day. The cup at the top of the page opens this week’s leaderboard for your grade.',
    icon: '🏆',
  },
]

export function QuizzesHubTour() {
  return (
    <OnboardingOverlay
      tone="learner"
      steps={QUIZZES_STEPS}
      storageKey="zedexams:quizzes-onboarded"
      finishLabel="OK"
    />
  )
}

export function LessonsHubTour() {
  return (
    <OnboardingOverlay
      steps={LESSONS_STEPS}
      storageKey="zedexams:lessons-onboarded"
      finishLabel="OK"
    />
  )
}

export function GamesHubTour() {
  return (
    <OnboardingOverlay
      tone="learner"
      steps={GAMES_STEPS}
      storageKey="zedexams:games-onboarded"
      finishLabel="Let’s play"
    />
  )
}
