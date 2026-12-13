import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import { Search, Download, ChevronRight } from '../../../shared/components/icons'
import UserStatusBadge from '../components/UserStatusBadge'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { adminSetUserStatus } from '../../../utils/adminUsersService'
import { ADMIN_QUERY_LIMIT } from '../../../hooks/useFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useToast } from '../../../shared/components/Toast'
import { useAdminUsersPaged } from '../../../hooks/useAdminUsersPaged.js'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import { downloadCSV } from '../../../utils/csvExport'
import { useOnlineNow } from '../../../hooks/useOnlineNow'
import AdminOnlineNow from '../../../components/ui/AdminOnlineNow'
import {
  ROLE_LABELS, csvFilename, filterUsers, sharedNameIds, sortUsersByJoined, userCsvRows,
} from '../lib/userListCore'

// One grid for the heading row and every user row. Every column has a fixed
// width — the old last column was `auto`, so a row with fewer buttons (a
// deleted account shows only Open) was narrower and pulled the Grade, Status
// and Joined cells out from under their headings.
//
// The name column is the flexible one, but it needs a floor: with
// `minmax(0,1fr)` it got only what the five fixed columns (37.5rem) left over,
// which beside the admin sidebar is often almost nothing — names showed as a
// single letter. 11rem is the floor, and TABLE_MIN_WIDTH (that + the fixed
// columns + gaps + padding) is the width below which the table scrolls
// sideways instead of squeezing the names.
const GRID = 'md:grid-cols-[minmax(11rem,1fr)_6.5rem_3.5rem_6.5rem_7rem_14rem]'
const TABLE_MIN_WIDTH = 'md:min-w-[57rem]'

function fmtDate(ts) {
  if (!ts) return '—'
  try {
    const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts)
    if (!d || Number.isNaN(d.getTime?.())) return '—'
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return '—' }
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
  const { currentUser } = useAuth()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 200)
  const [roleFilter, setRoleFilter] = useState(defaultRole)
  // The three routes mount this one component with no key, so moving from
  // Teachers to All users kept "Teachers" selected and hid everyone else.
  useEffect(() => { setRoleFilter(defaultRole) }, [defaultRole])
  const [params] = useSearchParams()
  // 'current' = active + suspended. Deleted accounts used to sit among live
  // ones; they are one choice away under Deleted / All statuses.
  const [statusFilter, setStatusFilter] = useState(params.get('status') || 'current')
  // Verification filter reads the users.emailVerified MIRROR field —
  // display-only (the Auth token claim is what rules/functions enforce),
  // backfilled by scripts/migrate-backfill-email-verified.mjs. Docs that
  // predate the backfill have no field and show as "Unknown".
  const [verifiedFilter, setVerifiedFilter] = useState(params.get('verified') || 'all')
  const [busy, setBusy] = useState({})
  // Suspend/soft-delete confirm through ConfirmDialog instead of
  // window.confirm/prompt — { kind: 'suspend' | 'delete', uid, name }.
  const [pendingAction, setPendingAction] = useState(null)
  const [suspendReason, setSuspendReason] = useState('')
  const location = useLocation()

  // One page at a time, with the true total beside it — see
  // useAdminUsersPaged. `location.key` reloads when the same route is
  // re-entered.
  const {
    users, setUsers, total, loading, loadingMore, error, done, loadMore, loadAll,
  } = useAdminUsersPaged(defaultRole, location.key)

  const group = defaultRole === 'all' ? 'all' : defaultRole
  const online = useOnlineNow({ group })
  const [onlineOnly, setOnlineOnly] = useState(false)

  // Newest sign-ups first, so the teacher who joined this morning is the
  // first row rather than wherever Firestore's id order put them.
  const sorted = useMemo(() => sortUsersByJoined(users), [users])
  const sameName = useMemo(() => sharedNameIds(users), [users])

  const filtered = useMemo(() => filterUsers(sorted, {
    roleFilter,
    lockedRole: defaultRole,
    statusFilter,
    verifiedFilter,
    term: debouncedSearch,
    onlineIds: online.onlineIds,
    onlineOnly,
  }), [sorted, roleFilter, statusFilter, verifiedFilter, debouncedSearch, defaultRole, online.onlineIds, onlineOnly])

  function handleSuspend(u, current) {
    if (busy[u.id]) return
    if (u.id === currentUser?.uid) {
      toast.error("You can't suspend your own account from here.")
      return
    }
    if (current === 'suspended') {
      performStatusChange(u.id, 'active', '')
      return
    }
    setSuspendReason('')
    setPendingAction({ kind: 'suspend', uid: u.id, name: u.displayName || u.email || 'this user' })
  }

  async function performStatusChange(uid, goal, reason) {
    setBusy(b => ({ ...b, [uid]: true }))
    try {
      await adminSetUserStatus({ uid, status: goal, reason })
      setUsers(prev => prev.map(u => u.id === uid ? { ...u, status: goal, suspendReason: reason } : u))
      setPendingAction(null)
    } catch (e) {
      toast.error(`Could not update status: ${e.message || e}`)
    } finally {
      setBusy(b => ({ ...b, [uid]: false }))
    }
  }

  function handleSoftDelete(u) {
    if (busy[u.id]) return
    if (u.id === currentUser?.uid) {
      toast.error("You can't soft-delete your own account from here.")
      return
    }
    setPendingAction({ kind: 'delete', uid: u.id, name: u.displayName || u.email || 'this user' })
  }

  async function performSoftDelete(uid) {
    setBusy(b => ({ ...b, [uid]: true }))
    try {
      await adminSetUserStatus({ uid, status: 'deleted', reason: 'soft delete by admin' })
      setUsers(prev => prev.map(u => u.id === uid ? { ...u, status: 'deleted' } : u))
      setPendingAction(null)
    } catch (e) {
      toast.error(`Could not delete: ${e.message || e}`)
    } finally {
      setBusy(b => ({ ...b, [uid]: false }))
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
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 relative">
            <Icon as={Search} size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 theme-text-muted" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, email, or school"
              className="theme-input w-full rounded-xl border theme-border pl-9 pr-3 py-2 text-sm"
            />
          </div>
          {defaultRole === 'all' && (
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              className="theme-input rounded-xl border theme-border px-3 py-2 text-sm font-bold"
            >
              <option value="all">All roles</option>
              <option value="learner">Learners</option>
              <option value="teacher">Teachers</option>
              <option value="admin">Admins</option>
            </select>
          )}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="theme-input rounded-xl border theme-border px-3 py-2 text-sm font-bold"
          >
            <option value="current">Active and suspended</option>
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="suspended">Suspended</option>
            <option value="deleted">Deleted</option>
          </select>
          <select
            value={verifiedFilter}
            onChange={e => setVerifiedFilter(e.target.value)}
            className="theme-input rounded-xl border theme-border px-3 py-2 text-sm font-bold"
          >
            <option value="all">Any email status</option>
            <option value="verified">Email verified</option>
            <option value="unverified">Email unverified</option>
          </select>
          <Button
            variant="secondary"
            size="md"
            onClick={() => downloadCSV(csvFilename(defaultRole), userCsvRows(filtered))}
            disabled={!filtered.length}
            leadingIcon={<Icon as={Download} size="sm" />}
          >
            Export CSV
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

      {error && (
        <Card variant="flat" size="md" className="border-red-200 bg-red-50">
          <p className="text-sm font-bold text-red-700">{error}</p>
        </Card>
      )}

      <Card variant="flat" size="md" className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
        <div className={TABLE_MIN_WIDTH}>
        <div className={`hidden md:grid ${GRID} gap-4 px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted`}>
          <span>User</span>
          <span>Role</span>
          <span>Grade</span>
          <span>Status</span>
          <span>Joined</span>
          <span className="text-right">Actions</span>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading users…</p>
        ) : filtered.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">
            {onlineOnly ? 'Nobody in this list is online right now.' : 'No users match these filters.'}
          </p>
        ) : (
          filtered.map(u => {
            const status = u.status || 'active'
            const isSelf = u.id === currentUser?.uid
            const isDeleted = status === 'deleted'
            const isOnline = online.onlineIds.has(u.id)
            return (
              <div
                key={u.id}
                data-testid="user-row"
                className={`border-b theme-border last:border-b-0 px-5 py-3 grid grid-cols-1 ${GRID} gap-2 md:gap-4 items-center ${isDeleted ? 'opacity-60 theme-bg-subtle' : ''}`}
              >
                <div className="min-w-0">
                  <p className={`font-black theme-text truncate flex items-center gap-1.5 ${isDeleted ? 'line-through' : ''}`}>
                    {isOnline && <span title="Online now" aria-label="Online now" className="h-2 w-2 shrink-0 rounded-full bg-green-500" />}
                    <span className="truncate">{u.displayName || '—'}</span>
                    {isSelf && <span className="text-[10px] font-bold theme-text-muted no-underline">(you)</span>}
                  </p>
                  <p className="text-xs theme-text-muted truncate" title={u.email || ''}>{u.email}</p>
                  {(u.emailVerified === false || sameName.has(u.id)) && (
                    <p className="text-[11px] font-bold truncate">
                      {u.emailVerified === false && <span className="text-orange-700">Email not verified</span>}
                      {u.emailVerified === false && sameName.has(u.id) && <span className="theme-text-muted"> · </span>}
                      {sameName.has(u.id) && <span className="theme-text-muted">Same name as another account</span>}
                    </p>
                  )}
                </div>
                <div className="text-sm font-bold theme-text whitespace-nowrap">{ROLE_LABELS[u.role] || u.role || '—'}</div>
                <div className="text-sm theme-text-muted whitespace-nowrap">{u.grade ? `G${u.grade}` : '—'}</div>
                <div><UserStatusBadge status={status} /></div>
                <div className="text-xs theme-text-muted whitespace-nowrap">{fmtDate(u.createdAt)}</div>
                <div className="flex items-center md:justify-end gap-2">
                  <Link
                    to={`/admin/users/${u.id}`}
                    className="theme-bg-subtle theme-border hover:theme-accent-bg hover:theme-accent-text inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors"
                  >
                    Open
                    <Icon as={ChevronRight} size="xs" />
                  </Link>
                  {!isSelf && !isDeleted && (
                    <button
                      onClick={() => handleSuspend(u, status)}
                      disabled={!!busy[u.id]}
                      className="bg-amber-100 text-amber-800 hover:bg-amber-200 rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-50"
                    >
                      {status === 'suspended' ? 'Unsuspend' : 'Suspend'}
                    </button>
                  )}
                  {!isSelf && !isDeleted && (
                    <button
                      onClick={() => handleSoftDelete(u)}
                      disabled={!!busy[u.id]}
                      className="bg-red-100 text-red-700 hover:bg-red-200 rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )
          })
        )}
        </div>
        </div>
      </Card>

      {!loading && (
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

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.kind === 'suspend' ? 'Suspend this account?' : 'Soft-delete this user?'}
        message={pendingAction?.kind === 'suspend' ? (
          <div className="space-y-3">
            <p>
              <strong className="theme-text">{pendingAction?.name}</strong> loses access immediately.
              You can unsuspend the account later.
            </p>
            <label className="block">
              <span className="block text-xs font-black theme-text-muted mb-1">Reason (optional, logged in the audit trail)</span>
              <input
                type="text"
                value={suspendReason}
                onChange={e => setSuspendReason(e.target.value)}
                placeholder="e.g. payment dispute, abuse report"
                className="theme-input w-full rounded-xl border theme-border px-3 py-2 text-sm"
              />
            </label>
          </div>
        ) : (
          <>
            <strong className="theme-text">{pendingAction?.name}</strong> loses access immediately.
            The record stays for audit; reverse by setting the account active again.
          </>
        )}
        confirmLabel={pendingAction?.kind === 'suspend' ? 'Suspend' : 'Soft delete'}
        variant="danger"
        loading={Boolean(pendingAction && busy[pendingAction.uid])}
        onConfirm={() => {
          if (!pendingAction) return
          if (pendingAction.kind === 'suspend') performStatusChange(pendingAction.uid, 'suspended', suspendReason.trim())
          else performSoftDelete(pendingAction.uid)
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  )
}
