import { useSyncExternalStore } from 'react'

// The width at which the topic list and the topic sit side by side
// (teacherGuides.css and the page's lg: classes use the same one).
const QUERY = '(min-width: 1024px)'
const media = () => (typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null)

function subscribe(onChange) {
  const mql = media()
  // Older WebViews have only addListener.
  if (mql?.addEventListener) {
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }
  mql?.addListener?.(onChange)
  return () => mql?.removeListener?.(onChange)
}

export function useWideScreen() {
  return useSyncExternalStore(subscribe, () => media()?.matches ?? true)
}
