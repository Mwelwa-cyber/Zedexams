import { useCallback, useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronDown, PanelLeftClose, PanelLeftOpen, UserRound } from 'lucide-react'
import {
  Menu,
  X,
  LogOut,
  Search,
  Settings,
} from '../../../shared/components/icons'
import {
  ADMIN_NAV_SECTIONS,
  ADMIN_PALETTE_SECTIONS,
  ADMIN_SWITCH_ITEMS,
} from '../lib/adminNav'
import { resolveAdminNav } from '../lib/adminNavActive'
import { useAuth } from '../../../contexts/AuthContext'
import { DARK_TEACHER_THEME_IDS, TEACHER_THEMES } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue, writeTeacherTheme } from '../../../contexts/teacherThemeStore'
import Icon from '../../../shared/components/Icon'
import ErrorBoundary from '../../../shared/components/ErrorBoundary'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore'
import { isNativePlatform } from '../../../utils/runtime'
import { AdminBadgesContext, useAdminBadgeCounts } from '../lib/adminBadges'
import { navCount, navUrgent } from '../lib/navBadge'
import CommandPalette from '../components/CommandPalette'
import AdminSectionTabs, { SECTION_TABS_SPACE, showsSectionTabs } from '../components/AdminSectionTabs'
import AdminThemePicker from '../components/AdminThemePicker'
import NavBadge from '../components/NavBadge'
import AdminNotificationBell, { AdminNotificationCenter } from '../components/AdminNotificationBell'
import { choseToSignOut, signInPage } from '../../../shared/utils/signedOutPage'
// The admin shell is drawn with the teacher shell's own stylesheet — sidebar,
// drawer and mobile header are the SAME classes, so the two cannot drift.
import '../../../shared/styles/dashboardV2.css'
import '../adminShell.css'

const LOGO_WEBP = '/zedexams-logo.webp?v=2'
const LOGO_PNG = '/zedexams-logo.png?v=5'

function LogoChip({ className = '' }) {
  return (
    <span className={`tdv2-logo-chip ${className}`}>
      <picture>
        <source type="image/webp" srcSet={LOGO_WEBP} />
        <img src={LOGO_PNG} alt="ZedExams" width={312} height={384} />
      </picture>
    </span>
  )
}

/**
 * Whether the desktop sidebar is the 76px icon rail. Remembered per device
 * under its own key (an admin who also teaches may want the two differently);
 * with nothing remembered, a tablet-width window starts on the rail — the same
 * default the teacher sidebar uses.
 */
const COLLAPSE_KEY = 'zedexams:admin-sidebar-collapsed'

function useAdminSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(COLLAPSE_KEY)
      if (saved === 'collapsed') return true
      if (saved === 'expanded') return false
      return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023px)').matches
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try { localStorage.setItem(COLLAPSE_KEY, next ? 'collapsed' : 'expanded') } catch { /* still applies this session */ }
      return next
    })
  }, [])
  return [collapsed, toggle]
}

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'A'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

/**
 * The one shell for every /admin/* route — and it is the TEACHER shell's look:
 * the same dark sidebar (and 76px icon rail), the same frosted mobile header
 * and slide-out drawer, the same four workspace themes from the same store.
 * What differs is content, not chrome: the admin menu registry, the pending
 * counts, the ⌘K palette and the page tab row.
 *
 * Exactly ONE navigation system is mounted at a time (`useIsMobile`, 768px):
 * the sidebar at ≥768, the header + drawer below. The teacher shell works the
 * same way and for the same reason — a hidden-but-mounted second menu is a
 * second set of links for a screen reader and a second thing to keep in step.
 */
export default function AdminLayout({ children }) {
  const { logout, userProfile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isMobile = useIsMobile()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, toggleCollapsed] = useAdminSidebarCollapsed()
  const badgeCounts = useAdminBadgeCounts(location.pathname)
  const { badges } = badgeCounts
  const theme = useTeacherThemeValue()
  const dark = DARK_TEACHER_THEME_IDS.includes(theme)
  const profileWrapRef = useRef(null)
  const profileButtonRef = useRef(null)
  const headerRef = useRef(null)
  const drawerCloseRef = useRef(null)
  const menuButtonRef = useRef(null)
  // Which menu entry — and which of its tabs — this page belongs to. One
  // answer for the sidebar, the drawer and the tab row: a link only knows
  // its own `to`, so on /admin/teachers the "Users" entry would read as
  // inactive. See lib/adminNavActive.js.
  const active = useMemo(() => resolveAdminNav(ADMIN_NAV_SECTIONS, location.pathname), [location.pathname])
  const activeSection = useMemo(
    () => ADMIN_NAV_SECTIONS.find((section) => section.items.includes(active.entry)) || null,
    [active.entry],
  )

  const adminName = userProfile?.displayName || 'Admin'
  const adminEmail = userProfile?.email || ''
  const initials = initialsOf(adminName)
  const roleName = userProfile?.role === 'superAdmin' ? 'Super admin' : 'Admin'

  // The page may hold unsaved work, and its guard sees links only. These are
  // buttons, so they ask it themselves.
  const handleLogout = useCallback(async () => {
    if (!confirmShellNavigation()) return
    choseToSignOut()
    await logout()
    navigate(signInPage())
  }, [logout, navigate])
  const openFromMenu = (to) => {
    setMenuOpen(false)
    if (confirmShellNavigation()) navigate(to)
  }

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

  // Opening moves the keyboard into the drawer; closing hands it back to the
  // menu button. While closed the drawer is `inert`, so Tab cannot reach it.
  useEffect(() => {
    if (!mobileOpen) return undefined
    const menuButton = menuButtonRef.current
    drawerCloseRef.current?.focus()
    return () => menuButton?.focus()
  }, [mobileOpen])

  // The phone header is fixed, so the page starts below it. The room is made
  // on #root, not on <main>: App.jsx draws announcements and other notices
  // above this shell, and they have to clear the header too. Same channel and
  // same CSS rule as the teacher header (dashboardV2.css); a layout effect, so
  // the page is not painted once in the wrong place.
  useLayoutEffect(() => {
    if (!isMobile) return undefined
    const root = document.documentElement
    root.dataset.teacherMobileHeader = 'shown'
    const height = headerRef.current?.offsetHeight
    if (height) root.style.setProperty('--teacher-mobile-header-h', `${height}px`)
    return () => {
      delete root.dataset.teacherMobileHeader
      root.style.removeProperty('--teacher-mobile-header-h')
    }
  }, [isMobile])

  // A route change closes the drawer and the account menu. Every nav item
  // already does this on click, but the browser Back button does not go
  // through them.
  useEffect(() => { setMobileOpen(false); setMenuOpen(false) }, [location.pathname])

  // Crossing the breakpoint unmounts the drawer; it must not come back open.
  useEffect(() => { if (!isMobile) setMobileOpen(false) }, [isMobile])

  // Account menu: Escape and a press outside both close it.
  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      profileButtonRef.current?.focus()
    }
    const onPointer = (e) => {
      if (!profileWrapRef.current?.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [menuOpen])

  // `rail` = the collapsed desktop sidebar, where a label is visually hidden
  // and so is offered as a native tooltip instead.
  const renderItem = (item, { rail = false, onNavigate } = {}) => {
    // One answer drives both the highlight and aria-current, so what a
    // sighted admin sees and what a screen reader announces cannot drift.
    const isActive = active.entry === item
    const inner = (
      <>
        <Icon as={item.icon} size="md" strokeWidth={1.75} />
        <span className="tdv2-nav-text">{item.label}</span>
      </>
    )
    // The Android app has no tabs: there it is a page like the others.
    if (item.external && !isNativePlatform()) {
      // External preview links open in a new tab so admins keep their admin
      // context. Plain <a>: an external page is not a route.
      return (
        <a
          key={item.to}
          href={item.to}
          target="_blank"
          rel="noopener noreferrer"
          className="tdv2-nav-item"
          title={rail ? item.label : undefined}
          onClick={onNavigate}
        >
          {inner}
          <span className="adm-external" aria-hidden="true">↗</span>
        </a>
      )
    }
    return (
      <Link
        key={item.to}
        to={item.to}
        aria-current={isActive ? 'page' : undefined}
        className={`tdv2-nav-item ${isActive ? 'is-active' : ''}`}
        title={rail ? item.label : undefined}
        onClick={onNavigate}
      >
        {inner}
        <NavBadge count={navCount(item, badges)} urgent={navUrgent(item, badges)} />
      </Link>
    )
  }

  const renderGroups = (options) => (
    <>
      {ADMIN_NAV_SECTIONS.map((section) => (
        <div className="tdv2-nav-group" key={section.label}>
          <div className="tdv2-nav-label" aria-hidden="true">{section.label}</div>
          {section.items.map((item) => renderItem(item, options))}
        </div>
      ))}
      <div className="tdv2-nav-group">
        <div className="tdv2-nav-label" aria-hidden="true">Quick switch</div>
        {ADMIN_SWITCH_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="tdv2-nav-item"
            title={options?.rail ? item.label : undefined}
            onClick={options?.onNavigate}
          >
            <Icon as={item.icon} size="md" strokeWidth={1.75} />
            <span className="tdv2-nav-text">{item.label}</span>
          </Link>
        ))}
      </div>
    </>
  )

  const closeDrawer = () => setMobileOpen(false)

  return (
    <div
      className="studio-theme admin-game-theme theme-bg theme-text min-h-screen flex"
      data-admin-shell=""
      // For a page's own fixed bar, so it starts beside the menu, not over it.
      // The two widths are the ones in dashboardV2.css.
      style={{ '--admin-sidebar-w': isMobile ? '0px' : collapsed ? '76px' : '248px' }}
    >
      {/* ── Desktop sidebar (≥768px) ─────────────────────── */}
      {!isMobile && (
        <div className={`tdv2 tdv2-shell ${collapsed ? 'is-collapsed' : ''} ${dark ? 'is-dark' : ''}`}>
          <aside
            className={`tdv2-sidebar ${collapsed ? 'is-collapsed' : 'is-expanded'}`}
            aria-label="Admin navigation"
            data-collapsed={collapsed ? 'true' : 'false'}
          >
            <div className="tdv2-logo">
              <LogoChip />
              <span className="tdv2-logo-text">
                <span className="tdv2-logo-name">ZedExams</span>
                <br />
                <span className="tdv2-logo-sub">Admin</span>
              </span>
              <button
                type="button"
                className="tdv2-sidebar-toggle"
                onClick={toggleCollapsed}
                aria-expanded={!collapsed}
                aria-controls="admin-primary-nav"
                aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
              >
                {collapsed
                  ? <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />
                  : <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </div>

            <nav className="tdv2-nav" id="admin-primary-nav" aria-label="Primary">
              {renderGroups({ rail: collapsed })}
            </nav>

            <div className="tdv2-profile-wrap" ref={profileWrapRef}>
              {menuOpen ? (
                <div className="tdv2-menu" role="menu" aria-label="Account">
                  <div className="tdv2-menu-header">
                    <span className="tdv2-avatar" aria-hidden="true">{initials}</span>
                    <span style={{ minWidth: 0 }}>
                      <span className="tdv2-profile-name">{adminName}</span>
                      <span className="tdv2-menu-email">{adminEmail}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="tdv2-menu-item"
                    onClick={() => openFromMenu('/admin/account')}
                  >
                    <Icon as={UserRound} size="sm" strokeWidth={1.75} />
                    My account
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="tdv2-menu-item"
                    onClick={() => openFromMenu('/admin/settings')}
                  >
                    <Icon as={Settings} size="sm" strokeWidth={1.75} />
                    Site settings
                  </button>
                  <div className="tdv2-menu-divider" role="separator" />
                  {TEACHER_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={t.id === theme}
                      className="tdv2-menu-item"
                      onClick={() => writeTeacherTheme(t.id)}
                    >
                      <span className="adm-theme-swatch" data-theme={t.id} aria-hidden="true" style={{ pointerEvents: 'none', flexShrink: 0 }} />
                      <span style={{ flex: 1 }}>{t.label}</span>
                      {t.id === theme ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : null}
                    </button>
                  ))}
                  <div className="tdv2-menu-divider" role="separator" />
                  <button type="button" role="menuitem" className="tdv2-menu-item is-danger" onClick={handleLogout}>
                    <LogOut size={17} strokeWidth={1.75} aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                ref={profileButtonRef}
                className="tdv2-profile"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={collapsed ? `${adminName} — account menu` : undefined}
                title={collapsed ? adminName : undefined}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="tdv2-avatar" aria-hidden="true">{initials}</span>
                <span className="tdv2-profile-text" style={{ minWidth: 0 }}>
                  <span className="tdv2-profile-name" style={{ display: 'block' }}>{adminName}</span>
                  <span className="tdv2-profile-role">{roleName}</span>
                </span>
                <ChevronDown size={17} strokeWidth={2} className="tdv2-profile-chevron" aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ── Mobile chrome (<768px): frosted header + slide-out drawer ── */}
      {isMobile && (
        <div className={`tdv2 tdv2-bare tdv2-mchrome ${dark ? 'is-dark' : ''}`}>
          <header className="tdv2m-header" ref={headerRef}>
            <button
              ref={menuButtonRef}
              type="button"
              className="tdv2m-iconbtn"
              aria-label="Open admin navigation"
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={22} strokeWidth={2} aria-hidden="true" />
            </button>
            <Link to="/admin" aria-label="Admin dashboard" style={{ display: 'contents' }}>
              <LogoChip className="tdv2m-logo" />
              <span className="tdv2m-title" style={{ minWidth: 0, flex: 1 }}>
                <span className="tdv2m-title-name">ZedExams</span>
                <span className="tdv2m-title-sub">Admin</span>
              </span>
            </Link>
            <AdminNotificationBell badges={badges} variant="mobile" />
            <button
              type="button"
              className="tdv2m-iconbtn"
              aria-label="Search"
              onClick={() => setPaletteOpen(true)}
            >
              <Search size={21} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </header>

          <div className={`tdv2m-drawer-root ${mobileOpen ? 'is-open' : ''}`} aria-hidden={!mobileOpen} inert={!mobileOpen}>
            <div className="tdv2m-backdrop" onClick={closeDrawer} />
            <div className="tdv2m-drawer" role="dialog" aria-modal="true" aria-label="Admin navigation">
              <div className="tdv2m-drawer-head">
                <LogoChip />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className="tdv2-logo-name">ZedExams</span>
                  <br />
                  <span className="tdv2-logo-sub">Admin</span>
                </span>
                <button ref={drawerCloseRef} type="button" className="tdv2m-drawer-close" aria-label="Close admin navigation" onClick={closeDrawer}>
                  <X size={22} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>

              <nav className="tdv2m-drawer-nav" aria-label="Primary">
                {renderGroups({ onNavigate: closeDrawer })}
              </nav>

              <AdminThemePicker onDark showLabel />
              <div className="tdv2-profile-wrap">
                <div className="tdv2-profile" style={{ cursor: 'default' }}>
                  <Link to="/admin/account" className="adm-drawer-me" onClick={closeDrawer}>
                    <span className="tdv2-avatar" aria-hidden="true">{initials}</span>
                    <span className="tdv2-profile-text" style={{ minWidth: 0, flex: 1 }}>
                      <span className="tdv2-profile-name" style={{ display: 'block' }}>{adminName}</span>
                      <span className="tdv2-profile-role">{roleName} · My account</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    className="tdv2m-drawer-close"
                    aria-label="Sign out"
                    title="Sign out"
                    onClick={handleLogout}
                  >
                    <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Main content ────────────────────────────────── */}
      <main className="flex-1 min-w-0">
        {/* Frosted top bar (desktop): where you are, the ⌘K search, the
            notification bell and the theme. On a phone the header above
            carries search and the bell and the drawer carries the theme, so
            this is not rendered there. */}
        <div className="tdv2-topbar adm-topbar">
          <div className="adm-crumbs" aria-hidden="true">
            {activeSection ? (
              <>
                <span>{activeSection.label}</span>
                <span className="adm-crumb-sep">›</span>
              </>
            ) : null}
            <span>{active.tab?.label && active.tab.label !== active.entry?.label
              ? `${active.entry.label} › ${active.tab.label}`
              : (active.entry?.label || 'Admin')}</span>
          </div>
          <button
            type="button"
            className="adm-search"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search admin pages and actions"
            title="Search (⌘K)"
          >
            <Icon as={Search} size="sm" />
            <span>Pages or people…</span>
            <span className="adm-kbd" aria-hidden="true">⌘K</span>
          </button>
          {/* One bell at a time, like the menus: the top bar is display:none
              on a phone but still mounted, and the phone header has its own. */}
          {!isMobile && <AdminNotificationBell badges={badges} />}
          <AdminThemePicker />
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
            <AdminBadgesContext.Provider value={badgeCounts}>{children}</AdminBadgesContext.Provider>
          </ErrorBoundary>
        </div>
      </main>

      {/* The notification centre, mounted once for whichever bell opened it. */}
      <AdminNotificationCenter badges={badges} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        sections={ADMIN_PALETTE_SECTIONS}
        badges={badges}
        findPerson
        onCommand={runShellCommand}
      />
    </div>
  )
}
