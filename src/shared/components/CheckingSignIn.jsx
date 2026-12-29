import { useEffect, useState } from 'react'
import Button from './Button'

const OFFER_RETRY_MS = 8_000

/**
 * Shown to an admin while Google has not yet said whether two-step sign-in is
 * on for the account (`mfaUnknown` in AuthContext). It opens nothing and
 * decides nothing. After a few seconds it offers a way out, so a connection
 * that never answers is not a dead end.
 */
export default function CheckingSignIn() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), OFFER_RETRY_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div
      role="status"
      aria-busy={!slow}
      className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center"
      style={{ backgroundColor: 'var(--zt-surface)', color: 'var(--zt-text, #1A1F2E)' }}
    >
      <p className="text-[17px] font-bold">Checking your sign-in…</p>
      {slow && (
        <>
          <p className="max-w-sm text-[14px]">
            This is taking longer than usual. Check your internet connection, then try again.
          </p>
          <Button variant="primary" size="lg" onClick={() => window.location.reload()}>Try again</Button>
        </>
      )}
    </div>
  )
}
