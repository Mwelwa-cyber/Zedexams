/**
 * AdminOnlineNow — the "Online now" panel on the admin user lists. Pure
 * presentation: the page owns the data (hooks/useOnlineNow) so it can also
 * mark rows and filter by it.
 */
import { Link } from 'react-router-dom'
import Card from '../../shared/components/Card'
import Icon from '../../shared/components/Icon'
import { RefreshCw } from '../../shared/components/icons'
import { relativeTime } from '../../shared/utils/loginSessionCore'
import { ONLINE_WINDOW_MS } from '../../shared/utils/presenceCore'

const NOUN = {
  all: ['person', 'people'],
  learner: ['learner', 'learners'],
  teacher: ['teacher', 'teachers'],
  admin: ['admin', 'admins'],
}
const GROUP_LABEL = { learner: 'Learner', teacher: 'Teacher', admin: 'Admin', parent: 'Parent', other: 'Account' }
const SHOWN = 12

export function profilePath(row) {
  return row.group === 'learner' ? `/admin/learners/${row.uid}` : `/admin/users/${row.uid}`
}

export default function AdminOnlineNow({
  group = 'all', rows = [], loading = false, error = null, refreshedAt = null,
  onRefresh, onlineOnly = false, onToggleOnlineOnly,
}) {
  const [one, many] = NOUN[group] || NOUN.all
  const count = rows.length
  const minutes = Math.round(ONLINE_WINDOW_MS / 60000)
  const headline = loading
    ? 'Checking who is online…'
    : error
      ? 'Could not check who is online'
      : count === 0
        ? `No ${many} online right now`
        : `${count} ${count === 1 ? one : many} online now`

  return (
    <Card variant="flat" size="md" data-testid="online-now">
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
          {count > 0 && <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60 animate-ping" />}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${count > 0 ? 'bg-green-500' : 'bg-gray-300'}`} />
        </span>
        <p className="font-black theme-text" data-testid="online-now-headline">{headline}</p>
        <div className="ml-auto flex items-center gap-2">
          {onToggleOnlineOnly && count > 0 && (
            <button
              type="button"
              onClick={onToggleOnlineOnly}
              className="rounded-lg border theme-border px-2.5 py-1 text-xs font-bold theme-text hover:theme-bg-subtle"
              aria-pressed={onlineOnly}
            >
              {onlineOnly ? 'Show everyone' : 'Show only online'}
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-lg border theme-border px-2.5 py-1 text-xs font-bold theme-text hover:theme-bg-subtle"
            >
              <Icon as={RefreshCw} size="xs" /> Refresh
            </button>
          )}
        </div>
      </div>

      {error && <p className="mt-2 text-sm font-bold text-red-700">{error}</p>}

      {count > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {rows.slice(0, SHOWN).map((r) => (
            <li key={r.uid}>
              <Link
                to={profilePath(r)}
                className="inline-flex items-center gap-2 rounded-full border theme-border px-3 py-1 text-xs hover:theme-bg-subtle"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-green-500" aria-hidden="true" />
                <span className="font-bold theme-text">{r.name || r.email || 'Unnamed account'}</span>
                {group === 'all' && <span className="theme-text-muted">{GROUP_LABEL[r.group]}</span>}
                <span className="theme-text-muted">{relativeTime(r.lastActiveAt, refreshedAt || Date.now())}</span>
              </Link>
            </li>
          ))}
          {count > SHOWN && <li className="self-center text-xs theme-text-muted">and {count - SHOWN} more</li>}
        </ul>
      )}

      <p className="mt-3 text-[11px] theme-text-muted">
        Counts anyone with ZedExams open in the last {minutes} minutes. Checked again every minute.
      </p>
    </Card>
  )
}
