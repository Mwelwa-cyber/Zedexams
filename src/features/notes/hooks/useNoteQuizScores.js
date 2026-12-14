// src/features/notes/hooks/useNoteQuizScores.js
//
// The learner's best quiz score per quiz id, for the Notes hub's
// "Quiz 8/10" line on a topic whose note links an end-of-topic quiz.
// One read of the learner's recent results (the same read the results
// history uses), folded to the best final result per quiz
// (lib/topicList.bestQuizResults). An empty map when signed out, while
// loading, or if the read fails — a row then simply shows no score.

import { useEffect, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { bestQuizResults } from '../lib/topicList'

const RESULTS_READ = 100
const EMPTY = new Map()

export function useNoteQuizScores() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const { getUserResults } = useLearnerFirestore()
  const [scores, setScores] = useState(EMPTY)

  useEffect(() => {
    if (!uid) { setScores(EMPTY); return }
    let stale = false
    getUserResults(uid, RESULTS_READ)
      .then((results) => { if (!stale) setScores(bestQuizResults(results)) })
      .catch(() => { if (!stale) setScores(EMPTY) })
    return () => { stale = true }
  }, [uid, getUserResults])

  return scores
}
