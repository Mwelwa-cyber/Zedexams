import { useEffect, useMemo, useState } from 'react'
import { watchLobby } from '../services/duelService'
import { lobbyView } from '../lib/duelLobbyCore'

/** How often the view is re-read while nothing new arrives — a waiting
 *  learner stops being advertised after WAITING_FRESH_MS even if the doc
 *  itself has not changed. */
export const LOBBY_TICK_MS = 15 * 1000

/**
 * The live-challenge lobby for one grade: `{ othersOnline, waitingNow }`.
 * Listens only while `enabled` (a signed-in learner who may race) and the
 * grade is known; otherwise reports nothing and reads nothing.
 */
export function useDuelLobby(grade, { enabled = true } = {}) {
  const [lobby, setLobby] = useState(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled || !grade) {
      setLobby(null)
      return undefined
    }
    const unsubscribe = watchLobby(grade, (data) => {
      setLobby(data)
      setNow(Date.now())
    })
    const timer = setInterval(() => setNow(Date.now()), LOBBY_TICK_MS)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [grade, enabled])

  return useMemo(() => lobbyView(lobby, { now }), [lobby, now])
}
