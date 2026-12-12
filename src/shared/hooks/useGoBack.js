/**
 * useGoUp / useGoBack — what an on-screen "‹" arrow does.
 *
 * Both read the rules in `shared/utils/navHistoryCore.js`; see that file for
 * why an arrow must never simply push its destination.
 *
 *   useGoUp('/notes')      → "‹ Back to Notes": pop if Notes is the page
 *                            behind this one, otherwise replace with Notes.
 *   useGoBack('/dashboard')→ "‹ Go back": step back if the app has history,
 *                            otherwise land on the fallback, never outside.
 */
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  backAction, upAction, previousPathFor, readHistoryIdx,
} from '../utils/navHistoryCore.js'

function run(navigate, action) {
  if (action.type === 'pop') navigate(-1)
  else navigate(action.to, { replace: true })
}

export function useGoUp(parent) {
  const navigate = useNavigate()
  return useCallback(() => {
    const idx = readHistoryIdx()
    run(navigate, upAction({ idx, previousPath: previousPathFor(idx), parent }))
  }, [navigate, parent])
}

export function useGoBack(fallback) {
  const navigate = useNavigate()
  return useCallback(() => {
    run(navigate, backAction({ idx: readHistoryIdx(), fallback }))
  }, [navigate, fallback])
}
