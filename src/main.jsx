import React from 'react'
import ReactDOM from 'react-dom/client'
import App, { preloadHomePage, preloadLearnerHome, preloadLoginPage, preloadPapersPage } from './app/App'
import { takeSavedPapersList } from './app/savedPapersList'
import { hasAuthSessionHint } from './firebase/authSessionHint'
import { isNativePlatform } from './utils/runtime'
import { addBrowserStandIns } from './utils/browserStandIns'
import AppProviders from './app/providers/AppProviders'
import ErrorBoundary from './shared/components/ErrorBoundary'
import { initNativeShell } from './utils/nativeShell'
import { initKeyboardAvoidance } from './utils/keyboardAvoidance'
import { initSentry } from './utils/sentry'
import { initAnalytics, capture as captureAnalytics } from './utils/analytics'
import { initClientErrorReporting, reportClientError } from './utils/clientErrorReporting'
import { bootstrapCurriculumCatalogue } from './config/curriculumCatalogBootstrap'
// Audit A7 — initialise the i18n runtime before <App /> mounts so the
// detected language is in place for the first render. Side-effect
// import; the singleton is consumed via useTranslation() in components.
import './i18n'
// Puts the saved text size, contrast and motion on <body> for every page (it
// applies itself when loaded). public/boot.js does the same before first paint.
import './utils/accessibility'
// Lexend and Andika, and the names every stylesheet uses for them.
import './shared/styles/fonts.css'
import './index.css'
// The loading system (tokens + top line + skeletons + button states). Global
// because its `:root` tempo/easing tokens are read from several stylesheets,
// and because a route fallback must not wait on a feature chunk to be styled.
import './shared/styles/zxLoading.css'
// The learners' theme colours (Teal, Royal blue, Purple, Green), and the one
// this learner picked, on <html> before anything is drawn. Global because a
// quiz, a paper and some pop-ups are drawn outside the learner shell.
import './shared/styles/learnerThemes.css'
// Settings > Text size: how much bigger the words are on learner pages.
import './shared/styles/learnerTextSize.css'
import { applyLearnerTheme } from './shared/utils/learnerThemeColour.js'

// For the web page part of an old Android phone: at(), replaceAll() and a few
// more that the app uses and it does not have.
addBrowserStandIns()
applyLearnerTheme()
initNativeShell()
// Phones and the Android app: keep the box being typed in above the keyboard.
initKeyboardAvoidance()
// Sentry is a support-triage error sink, not part of first paint, so its
// ~130 KiB chunk has no business loading on the critical path — when it
// did, PageSpeed flagged it as a long main-thread task (~106 ms) firing
// right as React mounts, plus the bulk of its bytes as "unused JS" during
// load. Defer the download/parse/init to browser idle (after first paint /
// LCP). Any error thrown in the gap before Sentry loads still reaches the
// PostHog client-error sink wired synchronously below — that is its
// documented "we have a signal even without Sentry" role. initSentry stays
// a no-op + tree-shaken when VITE_SENTRY_DSN is unset.
//   • requestIdleCallback keeps it off the busy initial main thread; the
//     `timeout` guarantees it still runs on a saturated thread.
//   • setTimeout fallback covers Safari, which lacks requestIdleCallback.
const scheduleSentryInit = (cb) => {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(cb, { timeout: 5000 })
  } else {
    setTimeout(cb, 2000)
  }
}
scheduleSentryInit(() => { initSentry() })
// Audit B2 — wire the PostHog consent listener. Silent no-op without
// VITE_POSTHOG_KEY. When the user accepts the cookie banner, the SDK
// dynamically imports + initialises; when they decline, it tears down.
initAnalytics()
// Wire window-level error + unhandledrejection listeners so async crashes
// the ErrorBoundary can't catch still reach the analytics sink. Sentry
// installs its own listeners independently — this is the "we have a
// signal even without a Sentry DSN" fallback. Rate-limited + deduped to
// keep the analytics event stream usable.
initClientErrorReporting(captureAnalytics)
// Register the canonical curriculum catalogue's syllabi-backed topic provider +
// diagnostics sink so every studio wired to useCurriculumSelection resolves
// topics from one source and picker-resolution telemetry reaches observability.
bootstrapCurriculumCatalogue({ capture: captureAnalytics, reportError: reportClientError })

// Service worker registration moved to src/hooks/usePwaUpdate.js so the
// "new version available" UX (audit A1.2) can wire registerSW's
// onNeedRefresh callback into React state. The hook is consumed by
// <UpdatePrompt /> mounted inside <App />. Capacitor still skips the SW
// entirely — the hook returns no-ops on native.
// editor.css is imported by the AUTHORING surfaces only (RichEditor,
// NoteEditor). Keeping it out of the root entry trims ~50 KB of parse-time CSS
// on public pages, and that is still right.
//
// It used to say editor.css arrived "via safeRender". It did not, and the gap
// was real: safeRender imports katex.min.css and, since the fix, the school
// notation rules it emits markup for (`editor/mathNotation.css`). Before that
// the learner quiz route rendered a stacked fraction with no CSS to stack it.
// A renderer's stylesheet travels with the renderer; the editor's stays with
// the editor.

// On a prerendered home page ("/"), wait for the home page's own chunk before
// the first render. createRoot() clears #root on its first commit, so if that
// commit is a loader (the lazy page still downloading), the prerendered page
// the visitor is already reading vanishes until the chunk arrives — seconds on
// a slow phone, and the reason PageSpeed timed LCP at 15.9 s. Waiting keeps the
// prerendered copy on screen and swaps it for the identical live page in one
// step. Only for a visitor with no signed-in hint (a returning user is sent to
// their dashboard, not the home page) and never longer than HOME_CHUNK_WAIT_MS,
// so a stalled download cannot hold the app back: React then renders as before.
// The saved /papers page waits in the same way, signed in or not, and starts
// from the list of papers saved inside it.
const HOME_CHUNK_WAIT_MS = 4000

function shouldWaitForHomePage() {
  try {
    if (isNativePlatform()) return false
    if (window.location.pathname !== '/') return false
    if (hasAuthSessionHint()) return false
    // Only when there is a prerendered page to keep on screen.
    return !!document.querySelector('#root .marketing-page')
  } catch {
    return false
  }
}

function shouldWaitForPapersPage() {
  return !isNativePlatform() && window.location.pathname === '/papers' && takeSavedPapersList()
}

/**
 * Is this device about to open a learner's Home? "/dashboard" is that page. "/"
 * (where the Android app starts) sends every signed-in person to their own
 * landing page, so there it also takes the marker Home leaves on a device after
 * a full load; without one it could be a teacher's phone, and nothing is
 * downloaded early.
 */
function opensLearnerHome() {
  try {
    if (!hasAuthSessionHint()) return false
    const { pathname } = window.location
    if (pathname === '/dashboard') return true
    if (pathname !== '/') return false
    return Object.keys(localStorage).some((key) => key.startsWith('lhx:home-saved:'))
  } catch {
    return false
  }
}

function renderApp() {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary>
        <AppProviders>
          <App />
        </AppProviders>
      </ErrorBoundary>
    </React.StrictMode>
  )

  // Tell the boot watchdog (public/boot.js) that the app started. This flag is
  // the ONLY signal it trusts: #root having children proves nothing, because a
  // prerendered page puts them there before any script runs. If a script fails
  // before this line, the watchdog is free to show its recovery UI.
  window.__ZED_APP_MOUNTED__ = true
}

if (opensLearnerHome()) preloadLearnerHome()
if (window.location.pathname === '/login') preloadLoginPage()

const waitForHome = shouldWaitForHomePage()
if (waitForHome || shouldWaitForPapersPage()) {
  let rendered = false
  const renderOnce = () => {
    if (rendered) return
    rendered = true
    renderApp()
  }
  if (waitForHome) preloadHomePage().finally(renderOnce)
  else preloadPapersPage().finally(renderOnce)
  setTimeout(renderOnce, HOME_CHUNK_WAIT_MS)
} else {
  renderApp()
}
