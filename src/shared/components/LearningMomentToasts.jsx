/**
 * LearningMomentToasts — says the one line a finished activity earned: a
 * missed day that was forgiven, a new level, a streak milestone, the first
 * thing of the day, or the XP. Mounted once (App.jsx); renders nothing itself.
 *
 * It also listens for a past-paper exam being marked and records it, because
 * an attempt is saved by the server and no code on this device saves it.
 * `recordLearning` is loaded only then, so the app's first load does not carry
 * it, and it answers through the same channel as every other activity.
 *
 * It is a toast, not a dialog, and it only ever follows something the learner
 * has just FINISHED — it never appears over work in progress.
 */
import { useEffect } from 'react'
import { useToast } from './Toast'
import { subscribeLearningMoments } from '../utils/learningMoments'
import { subscribePaperExamMarked } from '../utils/paperExamMarked'

// A forgiven day and a new level are worth reading; plain XP is a glance.
const DURATION = { forgiven: 7000, level: 6000, streak: 5000, day: 4500, xp: 3000 }

export default function LearningMomentToasts() {
  const toast = useToast()
  useEffect(() => subscribeLearningMoments((moment) => {
    toast.success(moment.text, { duration: DURATION[moment.tone] ?? 4000 })
  }), [toast])
  useEffect(() => subscribePaperExamMarked(({ uid, attemptId, percentage, at }) => {
    // `at`: an exam handed in once the internet is back counts on its own day.
    import('../../utils/learningDay')
      .then(({ recordLearning }) => recordLearning({ kind: 'paper', id: attemptId, percentage, uid, ...(at ? { now: new Date(at) } : {}) }))
      .catch((err) => { console.warn('paper exam not counted', err?.message || err) })
  }), [])
  return null
}
