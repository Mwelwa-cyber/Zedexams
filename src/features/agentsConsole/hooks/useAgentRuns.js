import { useEffect, useState } from 'react'
import {
  collection, getCountFromServer, getDocs, limit, orderBy, query, where,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { AGENTS } from '../../../config/agents'

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000

// Cala also has content jobs, so its latest job may not be the weekly audit.
const LATEST_LIMIT = { cala: 20 }

/**
 * Each agent's own latest run(s) and its 7-day job count.
 *
 * The dashboard's live list is the newest 200 jobs of EVERY agent, and the
 * hourly ones fill that in about three days, so a weekly agent that ran on
 * Sunday is gone from it by Wednesday. These are asked per agent instead
 * (agentId + createdAt index), once per visit; the live list stays live.
 *
 * A read that failed is null, never "no runs" and never 0.
 *
 * @returns {{ ready: boolean, latest: Object<string, Array|null>, counts7d: Object<string, number|null> }}
 */
export function useAgentRuns() {
  const [runs, setRuns] = useState({ ready: false, latest: {}, counts7d: {} })

  useEffect(() => {
    let cancelled = false
    const col = collection(db, 'agentJobs')
    const since = new Date(Date.now() - SEVEN_DAYS_MS)
    Promise.all(AGENTS.map(async ({ id }) => {
      const byAgent = where('agentId', '==', id)
      const [latest, count] = await Promise.all([
        getDocs(query(col, byAgent, orderBy('createdAt', 'desc'), limit(LATEST_LIMIT[id] || 1)))
          .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })))
          .catch(() => null),
        getCountFromServer(query(col, byAgent, where('createdAt', '>=', since), orderBy('createdAt', 'desc')))
          .then((snap) => snap.data().count)
          .catch(() => null),
      ])
      return { id, latest, count }
    })).then((rows) => {
      if (cancelled) return
      setRuns({
        ready: true,
        latest: Object.fromEntries(rows.map((r) => [r.id, r.latest])),
        counts7d: Object.fromEntries(rows.map((r) => [r.id, r.count])),
      })
    }).catch((err) => console.error('agent runs load failed', err))
    return () => { cancelled = true }
  }, [])

  return runs
}
