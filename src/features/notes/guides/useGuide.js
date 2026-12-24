import { useEffect, useState } from 'react'
import { loadGuide } from './guideIndex'

/**
 * One Teacher's Guide, loaded when `wanted`.
 * status: 'idle' (no guide, or not wanted yet) | 'loading' | 'ready' | 'error'.
 */
export function useGuide(key, wanted) {
  const [state, setState] = useState({ key: '', status: 'idle', guide: null })
  const [attempt, setAttempt] = useState(0)
  const have = state.key === key && state.status === 'ready'
  const need = !!key && wanted && !have

  useEffect(() => {
    if (!need) return undefined
    let live = true
    setState({ key, status: 'loading', guide: null })
    loadGuide(key)
      .then((guide) => { if (live) setState({ key, status: guide ? 'ready' : 'error', guide }) })
      .catch(() => { if (live) setState({ key, status: 'error', guide: null }) })
    return () => { live = false }
  }, [key, need, attempt])

  const settled = state.key === key ? state : null
  return {
    status: !key ? 'idle' : settled?.status || (wanted ? 'loading' : 'idle'),
    guide: settled?.guide || null,
    retry: () => setAttempt((n) => n + 1),
  }
}
