import { useEffect, useMemo, useState } from 'react'
import { getMyBestForGame, HISTORY_WINDOW } from '../services/gamesService'

/**
 * The learner's best saved score for each listed game, as a Map.
 *
 * The recent rounds answer it while they are ALL the learner's rounds. Once the
 * window is full an older, better round may have dropped out of it, so each
 * listed game is then looked up on its own (one read each).
 */
export function useMyBestScores(uid, history, gameIds) {
  const [older, setOlder] = useState({ uid: null, best: {} })
  const full = history.length >= HISTORY_WINDOW
  const key = full ? [...new Set(gameIds)].filter(Boolean).sort().join('|') : ''

  useEffect(() => {
    if (!uid || !key) return undefined
    let cancelled = false
    const ids = key.split('|')
    Promise.all(ids.map((id) => getMyBestForGame(id)))
      .then((scores) => {
        if (cancelled) return
        setOlder({ uid, best: Object.fromEntries(ids.map((id, i) => [id, scores[i] || 0])) })
      })
      .catch(() => { /* the recent rounds still answer */ })
    return () => { cancelled = true }
  }, [uid, key])

  return useMemo(() => {
    const map = new Map()
    const keep = (id, score) => {
      if (id) map.set(id, Math.max(map.get(id) || 0, Number(score) || 0))
    }
    for (const row of history) keep(row?.gameId, row?.score)
    if (uid && older.uid === uid) {
      for (const [id, score] of Object.entries(older.best)) if (score > 0) keep(id, score)
    }
    return map
  }, [history, older, uid])
}
