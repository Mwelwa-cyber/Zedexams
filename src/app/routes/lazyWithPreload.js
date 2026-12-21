import { lazy } from 'react'

/**
 * React.lazy, plus a `preload()` that starts downloading the chunk before the
 * component is rendered.
 *
 * Why the teacher routes need it: a cold load of a teacher page used to be a
 * strict waterfall. ProtectedRoute holds the branded "Restoring your session"
 * screen until Firebase has re-verified the stored session over the network
 * (and minted an App Check token for that request), which routinely takes
 * several seconds on a slow link. Only THEN did React render the lazy shell,
 * which only then asked for TeacherLayout's chunk, which only then rendered
 * the lazy studio, which only then asked for the studio's chunk. None of those
 * downloads depends on who the user is, so they can run while the session is
 * being restored instead of after it.
 *
 * `preload()` never throws and never reports: a failed early download just
 * forgets its promise, so the real render tries again and fails (or succeeds)
 * exactly as it would have without the head start — including the stale-chunk
 * recovery in ErrorBoundary/swRecovery. A successful early download is shared
 * with React.lazy, so the chunk is fetched once.
 *
 * @template T
 * @param {() => Promise<{ default: T }>} factory  the `() => import('…')` thunk
 * @returns {import('react').LazyExoticComponent<T> & { preload: () => Promise<void> }}
 */
export default function lazyWithPreload(factory) {
  let pending = null
  let loaded = null
  const load = () => {
    // Already downloaded: hand React a thenable that resolves synchronously.
    // React.lazy reads a synchronous resolve as "ready" and renders the page in
    // the same pass instead of suspending to the nearest fallback for a frame.
    // That is what lets the home page replace its prerendered copy with the
    // live one without a loader flashing in between (see main.jsx).
    if (loaded) return { then: (onFulfilled) => onFulfilled(loaded) }
    if (!pending) {
      pending = factory().then(
        (mod) => {
          loaded = mod
          return mod
        },
        (err) => {
          pending = null
          throw err
        },
      )
    }
    return pending
  }
  const Component = lazy(load)
  /**
   * Start the download. Resolves (never rejects) once it has finished or
   * failed, so a caller can wait for it without handling errors.
   * @returns {Promise<void>}
   */
  Component.preload = () => {
    if (loaded) return Promise.resolve()
    return load().then(() => {}, () => { /* the real render retries and handles it */ })
  }
  return Component
}

/**
 * The preload of the lazy page an element renders, looking through single-child
 * wrappers (StudioGate, FlaggedStudioRoute) to find it. Returns null when there
 * is nothing to preload — a redirect, a page that is not lazy, or a wrapper with
 * several children.
 *
 * @param {import('react').ReactNode} element
 * @param {number} [depth]
 * @returns {(() => void) | null}
 */
export function preloadOf(element, depth = 0) {
  if (!element || typeof element !== 'object' || depth > 4) return null
  if (typeof element.type?.preload === 'function') return element.type.preload
  const child = element.props?.children
  if (Array.isArray(child)) return null
  return preloadOf(child, depth + 1)
}
