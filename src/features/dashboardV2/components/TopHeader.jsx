import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  CircleHelp,
  Search,
} from 'lucide-react'
import { useNotifications } from '../../../contexts/NotificationContext'
import { formatUnreadBadge } from '../../../shared/utils/unreadBadgeCore'
import { openTeacherSearch } from '../../../shared/utils/teacherSearchOpener'

export default function TopHeader({ termChip }) {
  // Real notification feed (notifications/{uid}/feed) — same source as the
  // learner/admin shells; unread count is 0 when signed out (preview route).
  const { unreadCount, setOpen: setNotifOpen } = useNotifications()
  const unreadBadge = formatUnreadBadge(unreadCount)
  const [isMac, setIsMac] = useState(false)

  useEffect(() => {
    setIsMac(/Mac|iP(hone|ad|od)/.test(navigator.platform || ''))
  }, [])

  return (
    <header className="tdv2-header">
      <button type="button" className="tdv2-search" aria-haspopup="dialog" onClick={openTeacherSearch}>
        <Search size={18} strokeWidth={2} aria-hidden="true" />
        <span className="tdv2-search-text">Search tools, documents, classes</span>
        <span className="tdv2-kbd" aria-hidden="true">{isMac ? '⌘ K' : 'Ctrl K'}</span>
      </button>

      <div className="tdv2-header-right">
        <button
          type="button"
          className="tdv2-iconbtn"
          aria-haspopup="dialog"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          onClick={() => setNotifOpen(true)}
        >
          <Bell size={19} strokeWidth={1.75} aria-hidden="true" />
          {unreadBadge ? (
            <span className="tdv2-badge-dot" aria-hidden="true">
              {unreadBadge}
            </span>
          ) : null}
        </button>
        <Link to="/teacher/help" className="tdv2-iconbtn" aria-label="Help and support">
          <CircleHelp size={19} strokeWidth={1.75} aria-hidden="true" />
        </Link>
        {/* No user chip here — the teacher's name already appears in the
            hero greeting and on the sidebar profile card (the account
            control); a third copy was pure noise. */}
        {termChip ? (
          <Link to="/teacher/calendar" className="tdv2-datechip" aria-label={`School calendar: ${termChip}`}>
            <CalendarDays size={17} strokeWidth={1.75} aria-hidden="true" />
            {termChip}
          </Link>
        ) : null}
      </div>
    </header>
  )
}
