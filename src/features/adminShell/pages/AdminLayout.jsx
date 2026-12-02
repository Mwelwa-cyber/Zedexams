import { useCallback, useState, useEffect, useMemo } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Menu,
  X,
  LogOut,
  Search,
} from '../../../shared/components/icons'
import {
  ADMIN_NAV_SECTIONS,
  ADMIN_PALETTE_SECTIONS,
  ADMIN_SWITCH_ITEMS,
} from '../lib/adminNav'
import { resolveAdminNav } from '../lib/adminNavActive'
import { useAuth } from '../../../contexts/AuthContext'
import Icon from '../../../shared/components/Icon'
import ErrorBoundary from '../../../shared/components/ErrorBoundary'
import ThemeSelector from '../../../shared/components/ThemeSelector'
import { collection, getCountFromServer, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import CommandPalette from '../components/CommandPalette'
import AdminSectionTabs, { SECTION_TABS_SPACE, showsSectionTabs } from '../components/AdminSectionTabs'
import NavBadge from '../components/NavBadge'

function AdminBrand({ compact = false }) {
  return (
    <div className="inline-flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden="true"
        className={`admin-game-display grid shrink-0 place-items-center rounded-xl border-2 ${compact ? 'h-9 w-9 text-lg' : 'h-10 w-10 text-xl'}`}
        style={{ background: '#0F1B2D', borderColor: '#0F1B2D', color: '#FFFFFF', boxShadow: '0 2px 0 #D97757' }}
      >
        Z
      </span>
      <div className="min-w-0 leading-tight">
        <p className="admin-game-display truncate" style={{ fontSize: compact ? 16 : 18, margin: 0, color: 'var(--zt-text)' }}>
          ZedExams
        </p>
        <p className="truncate" style={{ fontSize: compact ? 10.5 : 11.5, color: 'var(--zt-text-muted)', margin: 0, fontWeight: 700 }}>
          Admin
        </p>
      </div>
    </div>
  )
}

/**
 * Pending counts for the sidebar badges and the ⌘K palette.
 *
 * Five aggregate queries per refresh. The refresh used to be an unconditional
 * 60s interval that ran for as long as the tab existed, so an admin who left
 * /admin open in a background tab over a weekend billed ~14,400 count queries
 * against Firestore having never looked at the badges — and came back to a
 * number computed a minute ago either way.
 *
 * Now the timer only fires while the document is visible, and becoming
 * visible refreshes immediately. That is strictly better on both axes: a
 * hidden tab costs nothing, and a returning admin sees fresh counts at once
 * instead of up to a minute of stale ones.
 */
function useAdminBadges() {
  const [badges, setBadges] = useState({ content: 0, agents: 0, payments: 0, feedback: 0 })
  useEffect(() => {
    let cancelled = false
    let interval = null

    async function load() {
      try {
        const [pendingQuiz, pendingLesson, awaitingApproval, pendingPayments, newFeedback] = await Promise.all([
          getCountFromServer(query(collection(db, 'quizzes'), where('status', '==', 'pending'))).catch(() => null),
          getCountFromServer(query(collection(db, 'lessons'), where('status', '==', 'pending'))).catch(() => null),
          getCountFromServer(query(collection(db, 'agentJobs'), where('status', '==', 'awaiting_approval'))).catch(() => null),
          getCountFromServer(query(collection(db, 'payments'), where('status', '==', 'pending'))).catch(() => null),
          getCountFromServer(query(collection(db, 'feedback'), where('status', '==', 'new'))).catch(() => null),
        ])
        if (cancelled) return
        setBadges({
          content: (pendingQuiz?.data()?.count ?? 0) + (pendingLesson?.data()?.count ?? 0),
          agents: awaitingApproval?.data()?.count ?? 0,
          payments: pendingPayments?.data()?.count ?? 0,
          feedback: newFeedback?.data()?.count ?? 0,
        })
      } catch {
        // Soft-fail: badges are decorative; never block the shell.
      }
    }

    const stop = () => { if (interval) { clearInterval(interval); interval = null } }
    const start = () => { stop(); interval = setInterval(load, 60_000) }

    function onVisibility() {
      if (document.visibilityState === 'hidden') { stop(); return }
      load()
      start()
    }

    if (document.visibilityState !== 'hidden') { load(); start() }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])
  return badges
}

export default function AdminLayout({ children }) {
  const { logout, userProfile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const badges = useAdminBadges()
  // Which menu entry — and which of its tabs — this page belongs to. One
  // answer for the sidebar, the drawer and the tab row: a NavLink only knows
  // its own `to`, so on /admin/teachers the "Users" entry would read as
  // inactive. See lib/adminNavActive.js.
  const active = useMemo(() => resolveAdminNav(ADMIN_NAV_SECTIONS, location.pathname), [location.pathname])

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login')
  }, [logout, navigate])

  // Actions the palette can dispatch. Keyed by the `command` string on the
  // registry entry, so adding an action is a registry edit plus a handler
  // here — the palette itself stays unaware of what any of them do.
  const runShellCommand = useCallback((command) => {
    if (command === 'logout') handleLogout()
  }, [handleLogout])

  // Cmd/Ctrl+K opens the global command palette so an admin can jump to
  // any section by name without reaching for the sidebar.
  useEffect(() => {
    function onKey(e) {
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setPaletteOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The mobile drawer covers the page, so Escape must close it — otherwise a
  // keyboard user who opened it has no way out but to find the toggle again.
  // It also locks body scroll while open: without that, scrolling past the
  // end of the drawer scrolls the page underneath it.
  useEffect(() => {
    if (!mobileOpen) return undefined
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); setMobileOpen(false) }
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [mobileOpen])

  // A route change closes the drawer. Every nav item already does this on
  // click, but the browser Back button does not go through them.
  useEffect(() => { setMobileOpen(false) }, [location.pathname])

  const navClass = ({ isActive }) =>
    `relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-extrabold transition-all duration-fast ease-out ${
      isActive
        ? 'admin-game-nav-active'
        : 'theme-text-muted hover:theme-bg-subtle hover:theme-text'
    }`
  const mobileNavClass = ({ isActive }) =>
    `relative flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-extrabold transition-colors ${
      isActive ? 'admin-game-nav-active' : 'theme-text-muted hover:theme-bg-subtle hover:theme-text'
    }`

  const renderSection = (section, isMobile) => (
    <div key={section.label} className="mb-2">
      <p className="px-3 pt-3 pb-1 text-[10px] font-black uppercase tracking-[0.14em] theme-text-muted">
        {section.label}
      </p>
      {section.items.map(item => {
        // One answer drives both the highlight and aria-current, so what a
        // sighted admin sees and what a screen reader announces cannot drift.
        const isActive = active.entry === item
        return item.external ? (
          // External preview links open in a new tab so admins keep
          // their admin context. Plain <a>: an external page is not a route.
          // (The class builders are functions, so they are CALLED here — a
          // function handed straight to a DOM className renders no class.)
          <a
            key={item.to}
            href={item.to}
            target="_blank"
            rel="noopener noreferrer"
            onClick={isMobile ? () => setMobileOpen(false) : undefined}
            className={(isMobile ? mobileNavClass : navClass)({ isActive: false })}
          >
            <Icon as={item.icon} size="sm" />
            <span className="flex-1">{item.label}</span>
            <span className="text-[10px] theme-text-muted">↗</span>
          </a>
        ) : (
          <Link
            key={item.to}
            to={item.to}
            aria-current={isActive ? 'page' : undefined}
            onClick={isMobile ? () => setMobileOpen(false) : undefined}
            className={(isMobile ? mobileNavClass : navClass)({ isActive })}
          >
            <Icon as={item.icon} size="sm" />
            <span className="flex-1">{item.label}</span>
            <NavBadge count={item.badgeKey ? badges[item.badgeKey] : 0} />
          </Link>
        )
      })}
    </div>
  )

  return (
    <div className="admin-game-theme theme-bg theme-text min-h-screen flex">
      {/* ── Desktop Sidebar ─────────────────────────────── */}
      <aside
        className="hidden w-64 flex-shrink-0 flex-col md:flex md:sticky md:top-0 md:h-screen md:self-start"
        style={{ backgroundColor: 'var(--zt-card)', borderRight: '2px solid #0F1B2D', boxShadow: '2px 0 0 #0F1B2D' }}
      >
        <div className="px-4 py-5" style={{ backgroundColor: 'var(--zt-surface)', borderBottom: '2px solid #0F1B2D' }}>
          <Link to="/admin" className="inline-flex items-center gap-2.5 no-underline" style={{ color: 'var(--zt-text)' }}>
            <AdminBrand />
          </Link>
          <div className="mt-3 pl-1 flex items-center justify-between">
            <span className="admin-game-eyebrow">Control centre</span>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="admin-game-btn-ghost inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black uppercase tracking-wider"
              title="Quick search (⌘K)"
            >
              <Icon as={Search} size="xs" />
              ⌘K
            </button>
          </div>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto p-2">
          {ADMIN_NAV_SECTIONS.map(section => renderSection(section, false))}
          <div className="theme-border my-3 border-t" />
          <p className="px-3 pt-1 pb-1 text-[10px] font-black uppercase tracking-[0.14em] theme-text-muted">
            Quick switch
          </p>
          {ADMIN_SWITCH_ITEMS.map(item => (
            <Link
              key={item.to}
              to={item.to}
              className="theme-text-muted hover:theme-bg-subtle hover:theme-text flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold transition-all duration-fast ease-out"
            >
              <Icon as={item.icon} size="sm" />{item.label}
            </Link>
          ))}
        </nav>

        <div className="p-3" style={{ borderTop: '2px solid #0F1B2D' }}>
          <div className="flex items-center gap-2 px-3 py-2 mb-1">
            <div
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-black"
              style={{ background: '#D97757', color: '#FFFFFF', border: '2px solid #0F1B2D', boxShadow: '0 2px 0 #0F1B2D' }}
            >
              {(userProfile?.displayName || 'A')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="theme-text truncate text-xs font-black">{userProfile?.displayName || 'Admin'}</p>
              <p className="theme-text-muted truncate text-xs">{userProfile?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-bold text-danger hover:bg-danger-subtle transition-colors min-h-0"
          >
            <Icon as={LogOut} size="sm" />Sign out
          </button>
        </div>
      </aside>

      {/* ── Mobile Header ───────────────────────────────── */}
      <div className="fixed left-0 right-0 top-0 z-40 md:hidden" style={{ backgroundColor: 'var(--zt-card)', borderBottom: '2px solid #0F1B2D', boxShadow: '0 2px 0 #0F1B2D' }}>
        <div className="flex items-center justify-between px-4 h-16">
          <Link to="/admin" className="flex items-center gap-2.5 no-underline" style={{ color: 'var(--zt-text)' }}>
            <AdminBrand compact />
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="theme-text-muted hover:theme-bg-subtle min-h-0 rounded-lg p-2 transition-colors"
              aria-label="Open command palette"
            >
              <Icon as={Search} size="md" />
            </button>
            <button
              onClick={() => setMobileOpen(o => !o)}
              aria-label={mobileOpen ? 'Close admin navigation' : 'Open admin navigation'}
              aria-expanded={mobileOpen}
              className="theme-text-muted hover:theme-bg-subtle min-h-0 rounded-lg p-2 transition-colors"
            >
              <Icon as={mobileOpen ? X : Menu} size="md" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Mobile Drawer Overlay ────────────────────────── */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-30" onClick={() => setMobileOpen(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in" />
          <nav
            className="theme-card theme-border absolute left-0 right-0 top-16 bottom-0 overflow-y-auto overscroll-contain border-t p-2 shadow-elev-xl"
            onClick={e => e.stopPropagation()}
          >
            {ADMIN_NAV_SECTIONS.map(section => renderSection(section, true))}
            <div className="theme-border my-2 border-t" />
            {ADMIN_SWITCH_ITEMS.map(item => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="theme-text-muted hover:theme-bg-subtle hover:theme-text flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-bold transition-colors"
              >
                <Icon as={item.icon} size="sm" />{item.label}
              </Link>
            ))}
            <button
              onClick={handleLogout}
              className="w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold text-danger hover:bg-danger-subtle min-h-0 transition-colors"
            >
              <Icon as={LogOut} size="sm" />Sign out
            </button>
          </nav>
        </div>
      )}

      {/* ── Main Content ────────────────────────────────── */}
      <main className="flex-1 min-w-0 md:pt-0 pt-16">
        {/* Top utility bar — theme picker. The Teacher/Learner view switch
            lives in the sidebar "Quick switch" section, so no separate
            view-as control is needed here. Hidden on mobile because the
            mobile header already carries the brand. */}
        <div
          className="hidden md:flex items-center justify-end gap-3 px-6 py-3"
          style={{ background: '#FFFAF0', borderBottom: '2px solid #0F1B2D' }}
        >
          <ThemeSelector />
        </div>
        <div
          className="studio-shell py-6 pb-28"
          // The room the tab row takes, for pages that size themselves to the
          // window (CBC KB's panes). Unset — so 0px — where there is no row.
          style={showsSectionTabs(active.entry) ? { '--admin-section-tabs-space': SECTION_TABS_SPACE } : undefined}
        >
          {/* The current entry's pages, one click apart. Outside the error
              boundary on purpose: a page that crashes still shows its
              siblings, which is the quickest way off it. */}
          <AdminSectionTabs entry={active.entry} activeTab={active.tab} badges={badges} />
          <ErrorBoundary inline resetKey={location.pathname}>
            {children}
          </ErrorBoundary>
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        sections={ADMIN_PALETTE_SECTIONS}
        badges={badges}
        onCommand={runShellCommand}
      />
    </div>
  )
}
