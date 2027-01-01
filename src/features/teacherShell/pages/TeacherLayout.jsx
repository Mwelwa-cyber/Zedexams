import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { confirmShellNavigation, isPlainInAppLinkClick } from '../../../shared/utils/shellNavGuardCore'
import { ShieldCheck } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import TeacherTopBar from '../components/TeacherTopBar'
import ErrorBoundary from '../../../shared/components/ErrorBoundary'
import PageLoader from '../../../shared/components/PageLoader'
import { isImmersiveStudioPath } from '../lib/immersiveStudioRoutes'
import Sidebar from '../components/Sidebar'
import LogoutDialog from '../components/LogoutDialog'
import TeacherNotifications from '../components/TeacherNotifications'
import { MobileHeader, MobileBottomNav } from '../components/MobileChrome'
import { TEACHER_NAV_GROUPS } from '../../../shared/constants/dashboardV2Config'
import { teacherFromAuth } from '../../../shared/utils/dashboardV2Data'
import { keepTeacherPages } from '../../../utils/swFirstInstall'
import { wakeBooks } from '../../../utils/booksDoor'
import { TEACHER_SEARCH_EVENT } from '../../../shared/utils/teacherSearchOpener'
import { TEACHER_LOGOUT_EVENT, TEACHER_THEME_TOGGLE_EVENT } from '../../../shared/utils/teacherShellActions'
import useDashboardTheme from '../hooks/useDashboardTheme'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import useSidebarCollapsed from '../hooks/useSidebarCollapsed'
import useRecordStudioVisit from '../hooks/useRecordStudioVisit'
import useLoginSessionRecorder from '../hooks/useLoginSessionRecorder'
import { choseToSignOut, signInPage } from '../../../shared/utils/signedOutPage'
import { PuffGuide, usePuffAvailable } from '../../puffGuide'
import '../../../shared/styles/dashboardV2.css'

// Its code and its lists are fetched only when a teacher searches.
const TeacherSearch = lazy(() => import('../components/TeacherSearch'))

/**
 * Suspense boundary INSIDE the shell, so a page chunk still downloading
 * suspends only the page well. App.jsx's boundary is outside the layout, so
 * without this every navigation between teacher pages blanks the sidebar to
 * a full-screen loader and paints it back — the shell would be "shared" in
 * source and still flicker like two shells on screen.
 */
function PageContent({ children }) {
  return <Suspense fallback={<PageWellLoader />}>{children}</Suspense>
}

// How long a page's code may take to arrive before the well says so.
const PAGE_WELL_SLOW_MS = 1200

/**
 * The thin top line on its own, then — if the page's code is still on its way
 * after PAGE_WELL_SLOW_MS (a slow phone connection, or the first visit after a
 * new release) — a plain "Loading…" in the page well. Without it the well sat
 * completely empty for as long as the download took, which read as a broken
 * page (seen on My Library). Quick loads still show nothing extra.
 */
function PageWellLoader() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), PAGE_WELL_SLOW_MS)
    return () => clearTimeout(t)
  }, [])
  return (
    <>
      <PageLoader />
      {slow && (
        <div role="status" aria-live="polite" className="w-full flex items-center justify-center py-16 px-4">
          <p className="font-bold text-sm" style={{ color: 'var(--zt-text-muted)' }}>Loading…</p>
        </div>
      )}
    </>
  )
}

/**
 * The one shell for the whole teacher area — sidebar, mobile chrome, account
 * menu and logout — with an outlet for page content. Every /teacher/* route
 * renders inside it (guarded by teacherRoutes.spec.jsx), including the
 * dashboard, which used to bring its own copy of this chrome.
 *
 * `variant` selects the content container only, never the chrome:
 *   • 'studio'    — the standard page well (.studio-shell) plus the global
 *                   search/quick-create bar.
 *   • 'dashboard' — the page owns its own grid (.tdv2-main/.tdv2-content) and
 *                   header, so the shell supplies the design-system scope and
 *                   otherwise gets out of the way.
 * A page choosing its own inner layout is normal; a page choosing its own
 * NAVIGATION is the thing this component exists to prevent.
 */
export default function TeacherLayout({ children, variant = 'studio' }) {
  const { logout, currentUser, userProfile, isAdmin } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const puffAvailable = usePuffAvailable()
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  const { dark, toggleTheme } = useDashboardTheme()
  // ONE navigation system is mounted at a time — the other is absent from the
  // DOM, not hidden, not moved off-screen. The CSS rules that also hide each
  // at the wrong width are a backstop for the frame where this state could be
  // stale (first paint, mid-rotate), never the mechanism.
  const isMobile = useIsMobile()
  // Desktop/tablet only. The hook is still called on a phone (hooks are not
  // conditional) but nothing reads it there: the sidebar isn't mounted, so a
  // remembered collapse can't reach the mobile chrome.
  const { collapsed, toggleCollapsed } = useSidebarCollapsed()

  // Every route into a studio (sidebar, bottom nav, deep link) counts as a
  // "recently used" visit — not only taps on the dashboard launcher.
  useRecordStudioVisit()

  // Feeds Settings › Security (Active devices, Login history) and honours a
  // remote "sign out this device".
  useLoginSessionRecorder()

  // Their pages open without internet after an update too.
  useEffect(() => { keepTeacherPages() }, [])

  // The books' server sleeps when nobody reads, and takes seconds to start. It
  // starts while the teacher is still on the way to Books & Guides.
  const { settings } = usePlatformSettings()
  const booksOpen = isAdmin || settings?.featureFlags?.booksForTeachers === true
  useEffect(() => { if (booksOpen) wakeBooks() }, [booksOpen, pathname])

  // A page (currently the Class Register) can register an unsaved-changes gate
  // via the module-scope shell-nav registry. The shell's own nav lives outside
  // that page's React context, so we intercept anchor navigations in the CAPTURE
  // phase — before React Router's <Link> handler runs — and cancel the ones the
  // gate refuses. A no-op when no page has an unsaved gate registered, which is
  // every teacher page but a dirty register.
  //
  // The exemption is by the `data-register-self-guarded` marker, NOT by <main>.
  // Only the register's OWN content (whose links already call guardLink) marks
  // itself, so gating it here too would double-prompt. Everything else is
  // gated — crucially including shared chrome that also renders inside <main>
  // (TeacherTopBar's Quick Create links), which an earlier `closest('main')`
  // exemption let slip through and discard unsaved marks.
  useEffect(() => {
    const onCaptureClick = (e) => {
      const anchor = e.target?.closest?.('a[href]')
      if (!anchor || anchor.closest('[data-register-self-guarded]')) return
      if (!isPlainInAppLinkClick(e, anchor, window.location.origin)) return
      if (!confirmShellNavigation()) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    document.addEventListener('click', onCaptureClick, true)
    return () => document.removeEventListener('click', onCaptureClick, true)
  }, [])

  // One search for the whole teacher area: any header opens it
  // (openTeacherSearch), and so does Ctrl/⌘+K on every page. Not over another
  // open dialog, which would leave two on screen.
  useEffect(() => {
    const openSearch = () => setSearchOpen(true)
    const onKey = (e) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (e.key?.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!document.querySelector('[aria-modal="true"]')) openSearch()
    }
    window.addEventListener(TEACHER_SEARCH_EVENT, openSearch)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(TEACHER_SEARCH_EVENT, openSearch)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  // Publish the sidebar's state on <html> while the panel is mounted, for the
  // one piece of fixed chrome that has to clear it and lives outside this tree
  // (the dashboard-preview banner). Removed when the sidebar isn't there, so a
  // phone never inherits a desktop offset.
  useEffect(() => {
    const root = document.documentElement
    if (isMobile) {
      delete root.dataset.teacherSidebar
      return undefined
    }
    root.dataset.teacherSidebar = collapsed ? 'collapsed' : 'expanded'
    // No dock here, so the offline pill sits at the foot of the page.
    root.style.setProperty('--teacher-dock-h', '0px')
    return () => {
      delete root.dataset.teacherSidebar
      // The phone menu may have set its own height already: leave that alone.
      if (root.style.getPropertyValue('--teacher-dock-h') === '0px') root.style.removeProperty('--teacher-dock-h')
    }
  }, [isMobile, collapsed])

  const teacher = teacherFromAuth({
    displayName: userProfile?.displayName || currentUser?.displayName,
    email: userProfile?.email || currentUser?.email,
  })

  // Same full teacher map for everyone; admins get an extra jump back to the
  // admin panel at the top (the old Teacher Panel had the same shortcut).
  const groups = useMemo(() => {
    if (!isAdmin) return TEACHER_NAV_GROUPS
    const [root, ...rest] = TEACHER_NAV_GROUPS
    return [
      {
        ...root,
        items: [
          { id: 'admin', label: 'Admin Panel', icon: ShieldCheck, to: '/admin' },
          ...root.items,
        ],
      },
      ...rest,
    ]
  }, [isAdmin])

  // Logout is a <button>, not an anchor, so the capture listener above can't see
  // it — gate it here. Confirm the unsaved-marks discard BEFORE opening the
  // logout dialog, so a teacher signing out mid-edit is warned like any other
  // navigation away.
  function requestLogout() {
    if (confirmShellNavigation()) setLogoutOpen(true)
  }

  // Log out and the dark/light switch are on the phone's My profile, a page
  // inside this shell, so they arrive as events (teacherShellActions.js).
  useEffect(() => {
    const askToLogOut = () => { if (confirmShellNavigation()) setLogoutOpen(true) }
    window.addEventListener(TEACHER_LOGOUT_EVENT, askToLogOut)
    window.addEventListener(TEACHER_THEME_TOGGLE_EVENT, toggleTheme)
    return () => {
      window.removeEventListener(TEACHER_LOGOUT_EVENT, askToLogOut)
      window.removeEventListener(TEACHER_THEME_TOGGLE_EVENT, toggleTheme)
    }
  }, [toggleTheme])

  async function confirmLogout() {
    setLogoutOpen(false)
    setLogoutFailed(false)
    try {
      choseToSignOut()
      await logout()
    } catch {
      // A failed sign-out must not send the teacher to /login while still
      // signed in — that reads as "logged out" and isn't. It must not be
      // silent either: the dialog has closed, so without this notice the
      // button simply appears to do nothing.
      setLogoutFailed(true)
      return
    }
    navigate(signInPage())
  }

  return (
    <div
      className="tshell-root studio-theme theme-bg theme-text min-h-screen flex"
      // The marker teacherRoutes.spec.jsx looks for. Deliberately NOT the
      // sidebar: below 768px the sidebar is legitimately unmounted, so keying
      // the guard to it would report every teacher page as shell-less on a
      // phone.
      data-testid="teacher-shell"
      data-teacher-shell=""
    >
      {/* ── Desktop sidebar (≥768px) — the V2 panel carrying the one teacher
             map (TEACHER_NAV_GROUPS). Scoped under .tdv2 so the dashboard
             design system styles the panel without leaking into the page
             content.

             The panel collapses to a 76px icon rail from its own toggle, at
             every width it renders at. The rail is driven by `is-collapsed`
             on this column, not by a media query: the width only picks the
             DEFAULT (rail on a tablet, full panel on a desktop), and a
             teacher's stored choice outranks it. ────────────────────────── */}
      {!isMobile && (
        <div className={`tdv2 tdv2-shell ${collapsed ? 'is-collapsed' : ''} ${dark ? 'is-dark' : ''}`}>
          <Sidebar
            teacher={teacher}
            groups={groups}
            onRequestLogout={requestLogout}
            dark={dark}
            onToggleTheme={toggleTheme}
            collapsed={collapsed}
            onToggleCollapse={toggleCollapsed}
          />
        </div>
      )}

      {/* ── Mobile chrome (< 768px) — header and floating dock. No side menu:
             its pages are on Home and behind the picture in the corner. The
             cut-over is 768px, the same point the sidebar appears, so a
             teacher never sees BOTH or NEITHER. It used to be 1024px here and 768px on the dashboard, which is why an iPad showed the
             dashboard an icon rail and every studio page a bottom dock. ── */}
      {isMobile && (
        <div className={`tdv2 tdv2-bare tdv2-mchrome ${dark ? 'is-dark' : ''}`}>
          <MobileHeader initials={teacher.initials} />
          {/* Suppressed on a full-screen studio that pins a bar of its own to
              the bottom — two stacked bars collide. No route is one today (the
              assessment studio's tabs are pinned at the top); see
              immersiveStudioRoutes.js before adding one back. */}
          {!isImmersiveStudioPath(pathname) && <MobileBottomNav />}
        </div>
      )}

      {/* ── Main content ────────────────────────────────── */}
      <main className="flex-1 min-w-0">
        {variant === 'dashboard' ? (
          // The dashboard renders its own header and grid. It still needs a
          // .tdv2 scope for the design-system variables, but not the grid or
          // background the bare scope drops.
          <div className={`tdv2 tdv2-bare tdv2-page ${dark ? 'is-dark' : ''}`}>
            <ErrorBoundary inline resetKey={pathname}>
              <PageContent>{children}</PageContent>
            </ErrorBoundary>
          </div>
        ) : (
          <div className="studio-shell pt-3.5 pb-24 md:py-6">
            <TeacherTopBar />
            <ErrorBoundary inline resetKey={pathname}>
              <PageContent>{children}</PageContent>
            </ErrorBoundary>
          </div>
        )}
      </main>

      {/* The one notification panel and the one search. Every bell and search
          button in the teacher area opens these. */}
      <TeacherNotifications />
      {searchOpen ? (
        <Suspense fallback={null}>
          <TeacherSearch onClose={closeSearch} />
        </Suspense>
      ) : null}

      {/* Puff's guide. Quietly absent if its code cannot be fetched. */}
      {puffAvailable ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}><PuffGuide /></Suspense>
        </ErrorBoundary>
      ) : null}

      {/* Logout confirmation lives in its own always-mounted scope: the shell
          and mobile-chrome scopes are display:none at the opposite breakpoint,
          which would hide the fixed overlay with them. */}
      {logoutOpen ? (
        <div className={`tdv2 tdv2-bare ${dark ? 'is-dark' : ''}`}>
          <LogoutDialog onCancel={() => setLogoutOpen(false)} onConfirm={confirmLogout} />
        </div>
      ) : null}
      {logoutFailed ? (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 z-50 flex w-[min(92vw,26rem)] -translate-x-1/2 items-start gap-3 rounded-2xl border border-red-200 bg-white p-4 text-sm font-bold text-red-700 shadow-lg md:bottom-6"
        >
          <span className="flex-1">You're still signed in — logging out didn't work. Check your connection and try again.</span>
          <button
            type="button"
            onClick={() => setLogoutFailed(false)}
            className="rounded-lg px-2 text-red-700 hover:bg-red-50"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  )
}
