import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useNotifications } from '../../../contexts/NotificationContext'
import useTeacherReminders from '../../../hooks/useTeacherReminders'
import { NotificationCenter } from '../../notifications'

const EMPTY_HINT = 'News about your plan, your documents and your classes will show here.'

/** Reminders worked out from the teacher's own work, above the list. */
function Reminders({ close }) {
  const { currentUser, isAdmin } = useAuth()
  const { reminders, status, retry } = useTeacherReminders(currentUser, { enabled: true, isAdmin })

  if (status === 'error') {
    return (
      <div className="border-b theme-border px-4 py-3 text-sm theme-text-muted">
        Your reminders did not load.{' '}
        <button type="button" onClick={retry} className="font-bold theme-accent-text underline">
          Try again
        </button>
      </div>
    )
  }
  if (reminders.length === 0) return null
  return (
    <section aria-label="Reminders" className="border-b theme-border px-4 pb-1 pt-3">
      <h3 className="text-sm font-black theme-text">Reminders</h3>
      <ul>
        {reminders.map((r) => (
          <li key={r.id} className="border-t theme-border first:border-t-0">
            <Link to={r.to} onClick={close} className="block py-2.5 no-underline">
              <span className="block text-sm font-bold theme-text">{r.title}</span>
              <span className="block text-xs theme-text-muted">{r.body}</span>
              <span className="mt-0.5 block text-sm font-bold theme-accent-text">{r.cta} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The teacher's one notification panel, mounted once by TeacherLayout. Every
 * bell in the teacher area only opens it, so a teacher meets the same list and
 * the same count on every page.
 */
export default function TeacherNotifications() {
  const { open } = useNotifications()
  if (!open) return null
  return (
    <NotificationCenter
      className="studio-theme"
      emptyHint={EMPTY_HINT}
      showCategories={false}
      pinned={({ close }) => <Reminders close={close} />}
    />
  )
}
