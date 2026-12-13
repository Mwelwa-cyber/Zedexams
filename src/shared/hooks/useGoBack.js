/**
 * useGoUp / useGoBack — what an on-screen "‹" arrow does.
 *
 * Both read the rules in `shared/utils/navHistoryCore.js`; see that file for
 * why an arrow must never simply push its destination.
 *
 *   useGoUp(parent)    → "‹ Back to Notes": pop if the parent is the page
 *                        behind this one, otherwise replace with the parent.
 *   useGoBack(fallback)→ "‹ Go back": step back if the app has history,
 *                        otherwise land on the fallback, never outside.
 *
 * While mounted, each also publishes its destination as the page's "up", so
 * the Android back button lands there too when the page was opened with
 * nothing behind it (navHistoryCore.declarePageParent).
 *
 * Pass the destination as a plain string literal at the call site:
 * `test:learner-link-audience` reads these calls as links, exactly as it
 * reads `navigate(...)`, and it cannot classify a computed one.
 */
import { useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  backAction, upAction, previousPathFor, readHistoryIdx, declarePageParent,
} from '../utils/navHistoryCore.js'

function run(navigate, action) {
  if (action.type === 'pop') navigate(-1)
  else navigate(action.to, { replace: true })
}

export function useGoUp(parent) {
  const navigate = useNavigate()
  useEffect(() => declarePageParent(parent), [parent])
  return useCallback(() => {
    const idx = readHistoryIdx()
    run(navigate, upAction({ idx, previousPath: previousPathFor(idx), parent }))
  }, [navigate, parent])
}

export function useGoBack(fallback) {
  const navigate = useNavigate()
  useEffect(() => declarePageParent(fallback), [fallback])
  return useCallback(() => {
    run(navigate, backAction({ idx: readHistoryIdx(), fallback }))
  }, [navigate, fallback])
}
