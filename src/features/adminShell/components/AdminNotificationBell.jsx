import { useNavigate } from 'react-router-dom'
import { useNotifications } from '../../../contexts/NotificationContext'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore'
import Icon from '../../../shared/components/Icon'
import { Bell, BellRing, ChevronRight } from '../../../shared/components/icons'
import { NotificationCenter } from '../../notifications'
import { waitingRows, waitingTotal, waitingUnknown } from '../lib/waitingItems'

/**
 * The admin shell's notification bell.
 *
 * Two things live behind it, and they are deliberately different:
 *
 *   • the FEED — notifications/{uid}/feed, the same in-app centre learners and
 *     teachers have. The server drops admin items into it (notifyAdmins):
 *     sign-ups, payments, feedback and problem reports, Posta's email drafts,
 *     and a copy of every ops alert. These are events: read or unread.
 *   • WAITING ON YOU — the pending counts the shell already computes for the
 *     menu badges. These are not events; they stay
 *     until the work is done, so they cannot be "marked read" and they do not
 *     count toward the unread number on the bell.
 *
 * The number on the bell is unread feed items only. When nothing is unread but
 * something is waiting, the bell shows a plain dot instead, so "there is work
 * for you" is visible at a glance without a number that "Mark all read" could
 * never clear.
 */

/** The "Waiting on you" block pinned above the feed in the admin centre. */
export function AdminWaitingList({ badges, onClose }) {
  const navigate = useNavigate()
  const rows = waitingRows(badges)

  const go = (to) => {
    if (!confirmShellNavigation()) return
    onClose?.()
    navigate(to)
  }

  return (
    <section aria-label="Waiting on you" className="border-b theme-border px-4 py-3">
      <h3 className="text-[11px] font-black uppercase tracking-wide theme-text-muted">Waiting on you</h3>
      {waitingUnknown(badges) ? (
        <p className="mt-1.5 text-xs theme-text-muted">Some numbers could not be loaded, so there may be more. Check your internet.</p>
      ) : rows.length === 0 ? (
        <p className="mt-1.5 text-xs theme-text-muted">Nothing is waiting for you right now.</p>
      ) : null}
      {rows.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {rows.map((row) => (
            <li key={row.key}>
              <button
                type="button"
                onClick={() => go(row.to)}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:theme-bg-subtle"
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${row.urgent ? 'bg-danger-subtle text-danger' : 'theme-accent-bg theme-accent-text'}`}>
                  <Icon as={row.icon} size="sm" />
                </span>
                <span className="min-w-0 flex-1 text-body-sm theme-text">
                  {row.text || (
                    <>
                      <span className="font-black">{row.count > 99 ? '99+' : row.count}</span>{' '}
                      {row.count === 1 ? row.one : row.many}
                    </>
                  )}
                </span>
                <Icon as={ChevronRight} size="xs" className="theme-text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * The bell button. `variant` picks the chrome it sits in: the desktop top bar
 * (`topbar`) or the phone header (`mobile`, the shell's 44px icon button).
 * It only opens the centre; AdminLayout mounts the centre once, so the two
 * variants can never stack two overlays.
 */
export default function AdminNotificationBell({ badges, variant = 'topbar' }) {
  const { unreadCount, open, setOpen } = useNotifications()
  const waiting = waitingTotal(badges)
  const hasUnread = unreadCount > 0
  const label = [
    'Notifications',
    hasUnread ? `${unreadCount} unread` : null,
    waiting > 0 ? `${waiting} waiting on you` : null,
  ].filter(Boolean).join(', ')

  const badge = hasUnread ? (
    <span className="adm-bell-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>
  ) : waiting > 0 ? (
    <span className="adm-bell-dot" aria-hidden="true" data-testid="admin-bell-waiting-dot" />
  ) : null

  return (
    <button
      type="button"
      className={variant === 'mobile' ? 'tdv2m-iconbtn adm-bell is-mobile' : 'adm-bell'}
      aria-label={label}
      title="Notifications"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      {variant === 'mobile'
        ? (hasUnread ? <BellRing size={21} strokeWidth={1.75} aria-hidden="true" /> : <Bell size={21} strokeWidth={1.75} aria-hidden="true" />)
        : <Icon as={hasUnread ? BellRing : Bell} size="sm" />}
      {badge}
    </button>
  )
}

/** The admin centre: the shared Notification Center with the waiting block. */
export function AdminNotificationCenter({ badges }) {
  const { open } = useNotifications()
  if (!open) return null
  return (
    <NotificationCenter
      // Drawn outside the admin shell, so it takes the workspace theme here;
      // without it a Midnight reading theme gave a dark panel on a light page.
      className="studio-theme"
      showSettings={false}
      showCategories={false}
      emptyHint="New sign-ups, payments, feedback, email drafts and site alerts will show here."
      pinned={({ close }) => <AdminWaitingList badges={badges} onClose={close} />}
    />
  )
}
