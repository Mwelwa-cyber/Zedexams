import Logo from './Logo'
import TopLine from './TopLine'
import useDelayedFlag from '../hooks/useDelayedFlag'

/**
 * How long the page may stay empty before words appear. Most chunks arrive
 * well inside this, and then only the thin line (or nothing) is seen.
 */
export const PAGE_LOADER_WORDS_MS = 700

/**
 * PageLoader — the Suspense fallback for lazily-loaded routes.
 *
 * The shared 2px accent line, held back ~200ms by TopLine's own gate so a
 * quick chunk paints no loader at all. On a slow connection a page's code
 * takes seconds, and a line over an empty page looks broken, so after
 * PAGE_LOADER_WORDS_MS the logo and "Loading…" join it.
 *
 * Colours come from the theme on the page (`--text-muted`), never a literal.
 */
export default function PageLoader() {
  const showWords = useDelayedFlag(true, { delay: PAGE_LOADER_WORDS_MS })
  return (
    <>
      {/* Seen by nobody, and there from the first moment: the Android app's
          opening screen waits for the page behind it (src/app/firstPageDrawn.js). */}
      <span hidden aria-busy="true" />
      <TopLine fixed label="Loading page" />
      {showWords && (
        <div
          role="status"
          className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center"
        >
          <Logo variant="icon" size="md" />
          <p className="theme-text-muted text-sm font-bold">Loading…</p>
        </div>
      )}
    </>
  )
}
