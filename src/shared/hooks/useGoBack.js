/**
 * useBackTo / useGoUp / useGoBack — what an on-screen "‹" arrow does.
 *
 * Use `useBackTo` on every learner page. It returns the button's words AND its
 * action, so "Back to My progress" opens My progress:
 *
 *   const back = useBackTo('/papers')
 *   <LearnerBackButton label={back.label} onClick={back.go} />
 *
 * It goes back to the page the learner came from when that is a page to browse,
 * the same page the phone's own Back button gives, and to the fallback when it
 * is not, or when nothing is behind (navHistoryCore.backTo). The other two are
 * for screens with their own fixed words.
 *
 * All read the rules in `shared/utils/navHistoryCore.js`; see that file for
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
import { useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  backAction, backTo, upAction, previousPathFor, readHistoryIdx, stepBack, declarePageParent,
} from '../utils/navHistoryCore.js'
import { SUBJECT_MAP } from '../../config/curriculum'

function run(navigate, action) {
  if (action.type === 'pop') stepBack(navigate)
  else navigate(action.to, { replace: true })
}

const subjectName = (id) => SUBJECT_MAP[id]?.label

/**
 * @param {string} fallback where to go when the page behind is not one to go
 *   back to. A plain string literal where it can be (see below).
 * @returns {{label: string, go: () => void}}
 */
export function useBackTo(fallback) {
  const navigate = useNavigate()
  const { key, pathname, search } = useLocation()
  useEffect(() => declarePageParent(fallback), [fallback])
  // Decided once per page, so the button does what its words said when they
  // were drawn. `key` changes with every entry, which is when "behind" can.
  const action = useMemo(() => {
    const idx = readHistoryIdx()
    const previousPath = previousPathFor(idx)
    return { idx, ...backTo({ idx, previousPath, currentPath: `${pathname}${search}`, fallback, subjectName }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key`: see above
  }, [key, pathname, search, fallback])
  const go = useCallback(() => {
    // Already moving: this page is only still on screen while the next loads.
    if (readHistoryIdx() === action.idx) run(navigate, action)
  }, [navigate, action])
  return { label: action.label, go }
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

/**
 * A link Home that keeps history honest: when Home is the page right behind,
 * it goes back to it instead of adding a second Home. Modified clicks (new tab)
 * are left to the browser.
 * @returns {{to: string, onClick: (event: MouseEvent) => void}} spread on a <Link>
 */
export function useHomeLink(to = '/dashboard') {
  const navigate = useNavigate()
  const onClick = useCallback((event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const idx = readHistoryIdx()
    if (upAction({ idx, previousPath: previousPathFor(idx), parent: '/dashboard' }).type !== 'pop') return
    event.preventDefault()
    stepBack(navigate)
  }, [navigate])
  return { to, onClick }
}
