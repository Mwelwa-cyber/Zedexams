import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import { Search, Download, ChevronRight, MoreHorizontal } from '../../../shared/components/icons'
import UserStatusBadge from '../components/UserStatusBadge'
import AccountStatusDialog from '../components/AccountStatusDialog'
import ActionMenu from '../../../shared/components/ActionMenu'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore from '../../../shared/components/ShowMore'
import { adminSetUserStatus } from '../../../utils/adminUsersService'
import { ADMIN_QUERY_LIMIT } from '../../../hooks/useFirestore'
import { useToast } from '../../../shared/components/Toast'
import { useAdminUsersPaged } from '../../../hooks/useAdminUsersPaged.js'
import { findUserByEmail } from '../../../hooks/firestore/adminData.js'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import { downloadCSV } from '../../../utils/csvExport'
import { useOnlineNow } from '../../../hooks/useOnlineNow'
import AdminOnlineNow from '../../../components/ui/AdminOnlineNow'
import {
  ROLE_LABELS, csvFilename, filterUsers, formatSignInTime, sharedNameIds, sortUsersByJoined,
  sortUsersByLastSignIn, userCsvRows,
} from '../lib/userListCore'
import { actionError, lockedReason, personName, statusDone, withStatus } from '../lib/accountActionsCore'
import { useUserSignIns } from '../hooks/useUserSignIns'
import { useListAddress } from '../hooks/useListAddress'
import { useReadRest } from '../hooks/useReadRest'
import './adminUsersList.css'

const STEP = 50
// 'current' = active + suspended. Deleted accounts used to sit among live
// ones; they are one choice away under Deleted / All statuses.
const DEFAULTS = { q: '', role: 'all', status: 'current', verified: 'all', sort: 'joined', show: String(STEP) }
const FULL_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function fmtDate(ts) {
  if (!ts) return '—'
  try {
    const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts)
    if (!d || Number.isNaN(d.getTime?.())) return '—'
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return '—' }
}

/**
 * "Last signed in" for one row. Firebase Auth's sign-in time only moves when
 * someone types a password or picks Google; a phone that stays signed in
 * keeps an old date there. So when the app was used later than that, a
 * second line says when ("Used today, 06:00").
 */
function SignInCell({ entry, loading, failed }) {
  const label = <span className="admin-users-cell-label">Last signed in: </span>
  if (!entry) {
    return (
      <div data-col="signin" className="text-xs theme-text-muted whitespace-nowrap">
        {label}{loading ? 'Loading…' : failed ? 'Not loaded' : '—'}
      </div>
    )
  }
  if (entry.missing) {
    return (
      <div data-col="signin" className="text-xs theme-text-muted whitespace-nowrap" title="This profile has no sign-in account behind it.">
        {label}No account
      </div>
    )
  }
  const signedIn = formatSignInTime(entry.lastSignInAt)
  const usedLater = Number.isFinite(entry.lastActiveAt)
    && (!Number.isFinite(entry.lastSignInAt) || entry.lastActiveAt - entry.lastSignInAt > 60 * 60 * 1000)
  return (
    <div data-col="signin" className="text-xs whitespace-nowrap">
      <span className="theme-text font-bold">{label}{signedIn || 'Never'}</span>
      {usedLater && (
        <span className="block theme-text-muted">Used {formatSignInTime(entry.lastActiveAt).replace(/^(Today|Yesterday)/, (m) => m.toLowerCase())}</span>
      )}
    </div>
  )
}

/**
 * AdminUsersList — unified user table for learners, teachers and admins.
 *
 * The `defaultRole` prop is used by the per-role routes (/admin/teachers,
 * /admin/admins) to lock the role filter so admins land directly on the
 * audience they expect. The `?status=suspended` query string can pre-fill
 * the status filter (used by the "Suspended" sidebar quick link).
 */
export default function AdminUsersList({ defaultRole = 'all' }) {
  const { currentUser, userProfile } = useAuth()
  const toast = useToast()
  const { values, set, text, setText, term, reloadToken } = useListAddress(DEFAULTS)
  const roleFilter = defaultRole === 'all' ? values.role : defaultRole
  const statusFilter = values.status
  // Verification filter reads the users.emailVerified MIRROR field —
  // display-only (the Auth token claim is what rules/functions enforce),
  // backfilled by scripts/migrate-backfill-email-verified.mjs. Docs that
  // predate the backfill have no field and show as "Unknown".
  const verifiedFilter = values.verified
  const sortBy = values.sort
  const show = Math.max(STEP, Number(values.show) || STEP)
  const changeFilter = (patch) => set({ ...patch, show: '' })
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(null) // { target, person }

  // One page at a time, with the true total beside it — see
  // useAdminUsersPaged. Opening the page again from the menu reloads it.
  const paged = useAdminUsersPaged(defaultRole, reloadToken)
  const { users, setUsers, total, loading, loadingMore, error, done, loadMore, loadAll, reload } = paged

  // Last sign-in times come from Firebase Auth through an admin-only
  // callable, fetched for each page as it loads.
  const userIds = useMemo(() => users.map((u) => u.id), [users])
  const signInState = useUserSignIns(userIds)
  const { signIns } = signInState

  const group = defaultRole === 'all' ? 'all' : defaultRole
  const online = useOnlineNow({ group })
  const [onlineOnly, setOnlineOnly] = useState(false)

  // Newest sign-ups first, so the teacher who joined this morning is the
  // first row rather than wherever Firestore's id order put them.
  const sorted = useMemo(
    () => (sortBy === 'signin' ? sortUsersByLastSignIn(users, signIns) : sortUsersByJoined(users)),
    [users, sortBy, signIns],
  )
  const sameName = useMemo(() => sharedNameIds(users), [users])

  const filters = useMemo(() => ({
    roleFilter, lockedRole: defaultRole, statusFilter, verifiedFilter, term, onlineIds: online.onlineIds, onlineOnly,
  }), [roleFilter, defaultRole, statusFilter, verifiedFilter, term, online.onlineIds, onlineOnly])
  const filtered = useMemo(() => filterUsers(sorted, filters), [sorted, filters])
  const shown = filtered.slice(0, show)

  const looking = Boolean(term.trim()) || onlineOnly || sortBy !== DEFAULTS.sort
    || (defaultRole === 'all' && roleFilter !== 'all') || statusFilter !== DEFAULTS.status || verifiedFilter !== 'all'
  const searching = useReadRest(paged, { looking, wanted: show > STEP ? show : 0 })

  // The status filter hides deleted accounts: say so when one is the match.
  const deletedMatches = useMemo(
    () => (term.trim() && statusFilter === 'current'
      ? filterUsers(sorted, { ...filters, statusFilter: 'deleted' }).length : 0),
    [sorted, filters, term, statusFilter],
  )

  // A whole email address is looked up directly, whatever role or status the
  // person has and however long the list is.
  const email = term.trim().toLowerCase()
  const nobodyYet = !loading && filtered.length === 0 && deletedMatches === 0
  const [byEmail, setByEmail] = useState(null) // { email, person }
  useEffect(() => {
    if (!nobodyYet || !FULL_EMAIL.test(email)) return undefined
    let stale = false
    findUserByEmail(email)
      .then((person) => { if (!stale) setByEmail({ email, person }) })
      .catch(() => {}) // the list below still says what it could and could not read
    return () => { stale = true }
  }, [email, nobodyYet])
  const foundByEmail = nobodyYet && byEmail?.email === email ? byEmail.person : null

  async function applyStatus(reason) {
    const { target, person } = ask
    setBusy(true)
    try {
      await adminSetUserStatus({ uid: person.id, status: target, reason: target === 'deleted' ? 'soft delete by admin' : reason })
      setUsers((prev) => prev.map((u) => (u.id === person.id ? withStatus(u, target, reason) : u)))
      setAsk(null)
      toast.success(statusDone(target, person))
    } catch (e) {
      toast.error(`Nothing was changed for ${personName(person)}. ${actionError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const titleByRole = {
    all: 'All users',
    teacher: 'Teachers',
    admin: 'Admins',
    learner: 'Learners',
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="User management"
        title={titleByRole[defaultRole]}
        description={defaultRole === 'all'
          ? 'View, search, suspend, and edit anyone with a ZedExams account.'
          : `${titleByRole[defaultRole]} only. Use All users to switch audience.`}
      />

      <Card variant="flat" size="md">
        {/* Wraps instead of overflowing: with the admin sidebar open, five
            controls on one row pushed Export CSV out past the card's edge.
            On a phone they sit two to a row under a full-width search. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative col-span-2 sm:flex-1 sm:min-w-[12rem]">
            <Icon as={Search} size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 theme-text-muted" />
            <input
              type="text"
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Search by name, email, or school"
              aria-label="Search people"
              className="theme-input min-h-[44px] w-full rounded-xl border theme-border pl-9 pr-3 text-base"
            />
          </div>
          {defaultRole === 'all' && (
            <select
              value={roleFilter}
              onChange={e => changeFilter({ role: e.target.value })}
              aria-label="Role"
              className="theme-input min-h-[44px] min-w-0 rounded-xl border theme-border px-3 text-sm font-bold"
            >
              <option value="all">All roles</option>
              <option value="learner">Learners</option>
              <option value="teacher">Teachers</option>
              <option value="admin">Admins</option>
            </select>
          )}
          <select
            value={statusFilter}
            onChange={e => changeFilter({ status: e.target.value })}
            aria-label="Account status"
            className="theme-input min-h-[44px] min-w-0 rounded-xl border theme-border px-3 text-sm font-bold"
          >
            <option value="current">Active and suspended</option>
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="suspended">Suspended</option>
            <option value="deleted">Deleted</option>
          </select>
          <select
            value={verifiedFilter}
            onChange={e => changeFilter({ verified: e.target.value })}
            aria-label="Email status"
            className="theme-input min-h-[44px] min-w-0 rounded-xl border theme-border px-3 text-sm font-bold"
          >
            <option value="all">Any email status</option>
            <option value="verified">Email verified</option>
            <option value="unverified">Email unverified</option>
          </select>
          <select
            value={sortBy}
            onChange={e => changeFilter({ sort: e.target.value })}
            aria-label="Sort users"
            className="theme-input min-h-[44px] min-w-0 rounded-xl border theme-border px-3 text-sm font-bold"
          >
            <option value="joined">Newest sign-ups first</option>
            <option value="signin">Last signed in first</option>
          </select>
          <Button
            variant="secondary"
            size="md"
            className="col-span-2 min-h-[44px] shrink-0 whitespace-nowrap"
            onClick={() => downloadCSV(csvFilename(defaultRole), userCsvRows(filtered, signIns))}
            disabled={!filtered.length}
            leadingIcon={<Icon as={Download} size="sm" />}
          >
            Export CSV ({filtered.length})
          </Button>
        </div>
      </Card>

      <AdminOnlineNow
        group={group}
        rows={online.rows}
        loading={online.loading}
        error={online.error}
        refreshedAt={online.refreshedAt}
        onRefresh={online.refresh}
        onlineOnly={onlineOnly}
        onToggleOnlineOnly={() => setOnlineOnly(v => !v)}
      />

      {signInState.error && (
        <p className="text-xs font-bold text-amber-700 flex flex-wrap items-center gap-2">
          <span>Could not load sign-in times right now. The rest of the list is up to date.</span>
          {signInState.retry && (
            <button
              type="button"
              onClick={signInState.retry}
              className="rounded-lg bg-amber-100 hover:bg-amber-200 px-2 py-0.5 text-amber-800"
            >
              Try again
            </button>
          )}
        </p>
      )}

      {error && users.length > 0 && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2 text-sm font-bold bg-danger-subtle text-danger" style={{ borderColor: 'currentColor' }}>
          <span className="flex-1 min-w-[12rem]">{error}</span>
          <button type="button" onClick={loadAll} className="min-h-[44px] px-3 underline underline-offset-2">Try again</button>
        </p>
      )}

      {/* Columns come from adminUsersList.css: they follow the list's own
          width, so the sidebar can never squeeze the User column to nothing.
          Every column but User has a fixed width, so a row with fewer
          buttons cannot pull the cells out from under their headings. The
          card must not clip: each row's menu opens past its edge. */}
      <Card variant="flat" size="md" className="!p-0 admin-users-table">
        <div data-testid="user-list-head" className="admin-users-head px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted">
          <span data-col="user">User</span>
          <span data-col="role">Role</span>
          <span data-col="grade">Grade</span>
          <span data-col="status">Status</span>
          <span data-col="joined">Joined</span>
          <span data-col="signin">Last signed in</span>
          <span data-col="actions" className="text-right">Actions</span>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading users…</p>
        ) : error && users.length === 0 ? (
          <ContentLoadError title="Could not load the list" message="Check your connection and try again." onRetry={reload} className="m-4" />
        ) : filtered.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm theme-text-muted space-y-3" role="status">
            {foundByEmail ? (
              <p>
                <Link to={`/admin/users/${foundByEmail.id}`} className="font-bold theme-text underline underline-offset-2">{personName(foundByEmail)}</Link>
                {' '}has this email. {ROLE_LABELS[foundByEmail.role] || 'Learner'} account{foundByEmail.status === 'deleted' ? ', deleted' : foundByEmail.status === 'suspended' ? ', suspended' : ''}.
              </p>
            ) : searching ? (
              <p>Looking through all {total != null ? `${total} ` : ''}accounts…</p>
            ) : (
              <p>{onlineOnly ? 'Nobody in this list is online right now.' : term.trim() ? `Nobody matches “${term.trim()}”.` : 'Nobody matches these filters.'}</p>
            )}
            {!foundByEmail && !searching && deletedMatches === 0 && (looking && !onlineOnly) && (
              <button type="button" onClick={() => { setText(''); set({ q: '', role: '', status: '', verified: '', sort: '', show: '' }) }} className="min-h-[44px] px-3 font-bold theme-text underline underline-offset-2">
                Show everyone
              </button>
            )}
            {deletedMatches > 0 && (
              <p>
                {deletedMatches === 1 ? 'One deleted account matches.' : `${deletedMatches} deleted accounts match.`}{' '}
                <button type="button" onClick={() => changeFilter({ status: 'all' })} className="min-h-[44px] px-2 font-bold theme-text underline underline-offset-2">Show {deletedMatches === 1 ? 'it' : 'them'}</button>
              </p>
            )}
          </div>
        ) : (
          shown.map(u => {
            const locked = lockedReason({ person: u, viewerUid: currentUser?.uid, viewerRole: userProfile?.role })
            const status = u.status || 'active'
            const isSelf = u.id === currentUser?.uid
            const isDeleted = status === 'deleted'
            const isOnline = online.onlineIds.has(u.id)
            return (
              <div
                key={u.id}
                data-testid="user-row"
                className={`admin-users-row border-b theme-border last:border-b-0 px-5 py-3 ${isDeleted ? 'opacity-60 theme-bg-subtle' : ''}`}
              >
                <div data-col="user" className="min-w-0">
                  <p className={`font-black theme-text truncate flex items-center gap-1.5 ${isDeleted ? 'line-through' : ''}`}>
                    {isOnline && <span title="Online now" aria-label="Online now" className="h-2 w-2 shrink-0 rounded-full bg-green-500" />}
                    <Link to={`/admin/users/${u.id}`} className="truncate hover:underline">{u.displayName || u.email || 'No name'}</Link>
                    {isSelf && <span className="text-[10px] font-bold theme-text-muted no-underline">(you)</span>}
                  </p>
                  <p className="text-xs theme-text-muted truncate" title={u.email || ''}>{u.email}</p>
                  {(u.emailVerified === false || sameName.has(u.id)) && (
                    <p className="mt-1 flex flex-wrap gap-1 text-[11px] font-bold">
                      {u.emailVerified === false && (
                        <span className="rounded-full bg-orange-100 text-orange-800 px-2 py-0.5 whitespace-nowrap">Email not verified</span>
                      )}
                      {sameName.has(u.id) && (
                        <span className="rounded-full theme-bg-subtle theme-text-muted px-2 py-0.5 whitespace-nowrap">Same name as another account</span>
                      )}
                    </p>
                  )}
                </div>
                <div data-col="role" className="text-sm font-bold theme-text whitespace-nowrap">{ROLE_LABELS[u.role] || u.role || '—'}</div>
                <div data-col="grade" className="text-sm theme-text-muted whitespace-nowrap">{u.grade ? `G${u.grade}` : '—'}</div>
                <div data-col="status"><UserStatusBadge status={status} /></div>
                <div data-col="joined" className="text-xs theme-text-muted whitespace-nowrap">{fmtDate(u.createdAt)}</div>
                <SignInCell
                  entry={signIns[u.id]}
                  loading={signInState.pending ? signInState.pending.has(u.id) : signInState.loading}
                  failed={Boolean(signInState.error)}
                />
                <div data-col="actions" className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/admin/users/${u.id}`}
                    className="theme-bg-subtle theme-border hover:theme-accent-bg hover:theme-accent-text inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-4 text-sm font-bold transition-colors"
                  >
                    Open
                    <Icon as={ChevronRight} size="xs" />
                  </Link>
                  {!locked && isDeleted && (
                    <button
                      type="button"
                      onClick={() => setAsk({ target: 'active', person: u })}
                      className="theme-bg-subtle theme-border theme-text min-h-[44px] rounded-xl border px-4 text-sm font-bold"
                    >
                      Restore
                    </button>
                  )}
                  {!locked && !isDeleted && (
                    <ActionMenu
                      icon={MoreHorizontal}
                      ariaLabel={`More for ${personName(u)}`}
                      buttonClassName="theme-bg-subtle theme-border theme-text inline-flex h-11 w-11 items-center justify-center rounded-xl border"
                      items={[
                        status === 'suspended'
                          ? { label: 'Restore', onSelect: () => setAsk({ target: 'active', person: u }) }
                          : { label: 'Suspend', onSelect: () => setAsk({ target: 'suspended', person: u }) },
                        { label: 'Delete', danger: true, onSelect: () => setAsk({ target: 'deleted', person: u }) },
                      ]}
                    />
                  )}
                </div>
              </div>
            )
          })
        )}
      </Card>

      <ShowMore left={filtered.length - shown.length} step={STEP} onMore={() => set({ show: show + STEP })} />

      {!loading && users.length > 0 && !searching && (
        <LoadedCountBar
          loaded={users.length}
          total={total}
          done={done}
          loadingMore={loadingMore}
          onLoadMore={loadMore}
          onLoadAll={loadAll}
          noun="users"
          pageSize={ADMIN_QUERY_LIMIT}
        />
      )}

      <AccountStatusDialog ask={ask} busy={busy} onConfirm={applyStatus} onCancel={() => setAsk(null)} />
    </div>
  )
}
