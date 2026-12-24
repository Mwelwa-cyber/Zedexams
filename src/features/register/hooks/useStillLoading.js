import { useEffect, useState } from 'react'

/** True once something has been loading for long enough to need saying so. */
export default function useStillLoading(loading, ms = 6000) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) return undefined
    const timer = setTimeout(() => setSlow(true), ms)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [loading, ms])
  return loading && slow
}
