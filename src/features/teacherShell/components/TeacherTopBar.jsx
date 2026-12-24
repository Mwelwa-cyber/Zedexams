import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useClickAway from '../../../hooks/useClickAway'
import { useNotifications } from '../../../contexts/NotificationContext'
import { useTeachingProfile } from '../../teacherSettings'
import { resolveActiveAssignment } from '../../../utils/plannedTeachingMeta.js'
import { buildGeneratorQueryString } from '../../../utils/useFormDefaultsFromUrl'
import { QUICK_CREATE } from '../lib/teacherNav'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import { Bell, Plus, Search, X } from '../../../shared/components/icons'
import PlanChip from '../../../shared/components/PlanChip'
import StudioReportButton from '../../../shared/components/StudioReportButton'
import Icon from '../../../shared/components/Icon'
import { formatUnreadBadge } from '../../../shared/utils/unreadBadgeCore'
import { openTeacherSearch } from '../../../shared/utils/teacherSearchOpener'

export default function TeacherTopBar() {
  const { currentUser } = useAuth()
  // The Create menu offers only studios a teacher may still open.
  const { filterEntries } = useStudioAvailability()
  const createItems = filterEntries(QUICK_CREATE)

  const [createOpen, setCreateOpen] = useState(false)

  // Seed the Create menu with the ACTIVE Teaching Profile assignment (the same
  // choice the dashboard persists) so each studio opens on the teacher's real
  // grade/subject/term instead of the generic default. Fail-open: with no
  // profile the query string is empty and the links behave exactly as before.
  const tp = useTeachingProfile()
  const createQuery = useMemo(() => {
    const uid = currentUser?.uid || null
    const active = tp.assignments.filter((a) => a.isActive)
    let storedId = ''
    try { storedId = uid ? (localStorage.getItem(`zedexams:prep-assignment:${uid}`) || '') : '' } catch { /* private mode */ }
    const assignment = resolveActiveAssignment(active, tp.effectiveDefaultId, storedId)
    if (!assignment) return ''
    const term = tp.context?.status === 'ok' ? tp.context.termNumber : null
    return buildGeneratorQueryString({ grade: assignment.grade, subject: assignment.subject, term })
  }, [currentUser?.uid, tp.assignments, tp.effectiveDefaultId, tp.context])

  const createRef = useRef(null)

  useClickAway(createRef, () => setCreateOpen(false))

  // The panel itself is the shell's (TeacherNotifications); the bell opens it.
  const { unreadCount, setOpen: setNotificationsOpen } = useNotifications()
  const unreadBadge = formatUnreadBadge(unreadCount)

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') setCreateOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // The frosted tint is `.tdv2-topbar` in dashboardV2.css, not an inline
  // style: it is a `color-mix()`, and an inline one has no fallback — a
  // WebView that cannot parse the value drops it and the bar goes
  // transparent. Declared in CSS, the cascade carries a fallback.
  // The side margins cancel .studio-shell's own gutters (px-5, lg:px-8 at the
  // widths this bar shows at). A wider margin makes the page scroll sideways.
  return (
    <div
      className="tdv2-topbar md:sticky md:top-0 z-30 -mx-5 lg:-mx-8 px-5 lg:px-8 py-2.5 mb-4 hidden md:flex items-center justify-end gap-2 backdrop-blur"
    >
      <button
        type="button"
        onClick={openTeacherSearch}
        aria-haspopup="dialog"
        className="mr-auto flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 text-left"
        style={{ background: 'var(--zt-card)', borderColor: 'var(--zt-line)', color: 'var(--zt-text-muted)', height: 40, maxWidth: 320, fontSize: 14 }}
      >
        <Icon as={Search} size="sm" />
        <span className="truncate">Search</span>
        <span aria-hidden="true" className="ml-auto hidden text-xs lg:inline">Ctrl K</span>
      </button>
      {/* Tier 0 — the ambient plan chip. Beside the bell, never blocking,
          never animating. It makes the limit legible before it is hit. */}
      {/* Report a problem in this studio (WhatsApp or email, pre-filled with
          the studio and page). Renders nothing off the studio pages. */}
      <StudioReportButton className="hidden md:block" />
      <PlanChip surface="teacher" className="flex-shrink-0 hidden md:inline-flex" />
      {/* Notifications — desktop and tablet (below md, 768px — the shell's MobileChrome carries the mobile chrome) */}
      <div className="relative flex-shrink-0 hidden md:block">
        <button
          type="button"
          onClick={() => { setNotificationsOpen(true); setCreateOpen(false) }}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          aria-haspopup="dialog"
          className="relative flex items-center justify-center rounded-xl border-2 transition-colors"
          style={{ background: 'var(--zt-card)', borderColor: 'var(--zt-card-border)', width: 40, height: 40 }}
        >
          <Icon as={Bell} size="sm" />
          {unreadBadge && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 flex items-center justify-center rounded-full text-[11px] font-black"
              style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)', minWidth: 18, height: 18, padding: '0 5px', border: '2px solid var(--zt-card)' }}
            >
              {unreadBadge}
            </span>
          )}
        </button>
      </div>

      {/* Quick Create */}
      <div ref={createRef} className="relative flex-shrink-0">
        <button
          type="button"
          onClick={() => setCreateOpen(o => !o)}
          aria-label="Quick create"
          aria-expanded={createOpen}
          className="flex items-center gap-1.5 rounded-xl font-bold transition-colors"
          style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)', padding: '0 14px', height: 40, fontSize: 13.5 }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--zt-accent-deep)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'var(--zt-accent)' }}
        >
          <Icon as={createOpen ? X : Plus} size="sm" />
          <span className="hidden sm:inline">Create</span>
        </button>
        {createOpen && (
          <div
            className="absolute right-0 mt-2 w-64 rounded-xl border-2 shadow-elev-xl overflow-hidden"
            style={{ background: 'var(--zt-card)', borderColor: 'var(--zt-card-border)' }}
          >
            <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--zt-line)' }}>
              <p className="text-xs font-black uppercase tracking-wider" style={{ color: 'var(--zt-accent-text)' }}>
                Quick create
              </p>
            </div>
            <ul>
              {createItems.map((item) => (
                <li key={item.to}>
                  <Link
                    to={`${item.to}${createQuery}`}
                    onClick={() => setCreateOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 no-underline hover:bg-[var(--zt-surface)] transition-colors"
                  >
                    <span
                      style={{ width: 32, height: 32, borderRadius: 9, background: item.accent, display: 'grid', placeItems: 'center', flexShrink: 0 }}
                    >
                      <Icon as={item.icon} size="sm" />
                    </span>
                    <span className="text-sm font-bold" style={{ color: 'var(--zt-text)' }}>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
