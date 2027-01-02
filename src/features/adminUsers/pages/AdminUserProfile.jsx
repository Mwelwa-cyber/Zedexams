import { useCallback, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { doc, getDoc, collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import { ArrowLeft, Gift } from '../../../shared/components/icons'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useGoBack } from '../../../shared/hooks/useGoBack'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import UserStatusBadge from '../components/UserStatusBadge'
import TeacherActivityCard from '../components/TeacherActivityCard'
import UserRecordCard from '../components/UserRecordCard'
import GuardianCard from '../components/GuardianCard'
import AccountStatusDialog from '../components/AccountStatusDialog'
import ResetTwoStep from '../components/ResetTwoStep'
import GiftDialog from '../components/GiftDialog'
import { planLine, formatDay } from '../lib/userRecordCore'
import { ROLE_LABELS } from '../lib/userListCore'
import {
  actionError, lockedReason, notAdminReason, personName, roleChoices, roleDone, roleQuestion, statusDone, withStatus,
} from '../lib/accountActionsCore'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { isAdminRole, isTopAdmin } from '../../../utils/permissions'
import { adminSetUserStatus, adminSetUserRole } from '../../../utils/adminUsersService'
import { useToast } from '../../../shared/components/Toast'
import { allGiftsLeft, giftCountText, giftListText } from '../../../engines/payment-engine/teacherGifts'

function fmt(ts) {
  if (!ts) return '—'
  try {
    const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts)
    if (!d || Number.isNaN(d.getTime?.())) return '—'
    return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  } catch { return '—' }
}

const isLearnerRole = (role) => !role || role === 'learner' || role === 'student'
const linkButton = 'theme-bg-subtle theme-border theme-text inline-flex min-h-[48px] items-center justify-center rounded-2xl border px-5 text-base font-black'

function Field({ label, children, wide = false }) {
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
      <dt className="text-xs theme-text-muted">{label}</dt>
      <dd className="font-bold theme-text break-words">{children}</dd>
    </div>
  )
}

/** The latest quizzes. Loaded on its own, so a failure here says so and nothing else goes. */
function RecentQuizzes({ userId, role }) {
  const [state, setState] = useState({ status: 'loading', rows: [] })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', rows: [] })
    getDocs(query(
      collection(db, 'results'),
      where('userId', '==', userId),
      orderBy('completedAt', 'desc'),
      limit(20),
    )).then((snap) => {
      if (!cancelled) setState({ status: 'ready', rows: seenOrThrow(snap).docs.map((d) => ({ id: d.id, ...d.data() })) })
    }).catch((e) => {
      console.error('AdminUserProfile results:', e)
      if (!cancelled) setState({ status: 'error', rows: [] })
    })
    return () => { cancelled = true }
  }, [userId, attempt])

  // Teachers and admins do not take quizzes: no empty card about it.
  if (!isLearnerRole(role) && state.rows.length === 0) return null
  return (
    <Card variant="flat" size="md" className="!p-0 overflow-hidden">
      <div className="px-5 py-3 border-b theme-border flex flex-wrap items-center justify-between gap-x-4">
        <h3 className="font-black theme-text">Recent quizzes</h3>
        {isLearnerRole(role) && (
          <Link to={`/admin/learners/${userId}`} className="inline-flex min-h-[44px] items-center text-sm font-bold theme-text underline underline-offset-2">
            Daily Quiz, games and notes
          </Link>
        )}
      </div>
      {state.status === 'loading' ? (
        <p className="px-5 py-8 text-sm theme-text-muted text-center">Loading…</p>
      ) : state.status === 'error' ? (
        <ContentLoadError title="Could not load the quizzes" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} className="m-4" />
      ) : state.rows.length === 0 ? (
        <p className="px-5 py-8 text-sm theme-text-muted text-center">No quizzes finished yet.</p>
      ) : (
        state.rows.map((r) => (
          <div key={r.id} className="border-b theme-border last:border-b-0 px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold theme-text truncate">{r.quizTitle || 'Quiz with no title'}</p>
              <p className="text-xs theme-text-muted">{[r.subject, r.grade && `Grade ${r.grade}`].filter(Boolean).join(' · ') || '—'}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-black theme-text">{r.percentage == null ? '—' : `${r.percentage}%`}</p>
              <p className="text-xs theme-text-muted">{fmt(r.completedAt)}</p>
            </div>
          </div>
        ))
      )}
    </Card>
  )
}

export default function AdminUserProfile() {
  const { userId } = useParams()
  const { currentUser, userProfile } = useAuth()
  const toast = useToast()
  const goBack = useGoBack('/admin/users')
  const [profile, setProfile] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | missing | error
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(null) // { target, person } for AccountStatusDialog
  const [pendingRole, setPendingRole] = useState(null)
  const [giving, setGiving] = useState(false)

  const load = useCallback(async (isStale = () => false) => {
    setState('loading')
    try {
      const snap = await getDoc(doc(db, 'users', userId))
      if (isStale()) return
      // With no connection the device answers "no such person": that is not an answer.
      if (!snap.exists() && snap.metadata?.fromCache) throw new Error('No connection to the server.')
      setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null)
      setState(snap.exists() ? 'ready' : 'missing')
    } catch (e) {
      console.error('AdminUserProfile load:', e)
      if (!isStale()) setState('error')
    }
  }, [userId])

  useEffect(() => {
    let stale = false
    load(() => stale)
    return () => { stale = true }
  }, [load])

  async function applyStatus(reason) {
    const { target } = ask
    setBusy(true)
    try {
      await adminSetUserStatus({ uid: userId, status: target, reason })
      setProfile((p) => withStatus(p, target, reason))
      setAsk(null)
      toast.success(statusDone(target, profile))
    } catch (e) {
      toast.error(`Nothing was changed. ${actionError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  async function applyRole() {
    const target = pendingRole
    setBusy(true)
    try {
      await adminSetUserRole({ uid: userId, role: target })
      setProfile((p) => ({ ...p, role: target }))
      setPendingRole(null)
      toast.success(roleDone(target, profile))
    } catch (e) {
      toast.error(`Nothing was changed. ${actionError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  function gave({ tool, count, gifts }) {
    setProfile((p) => ({ ...p, teacherGifts: gifts }))
    setGiving(false)
    toast.success(`${personName(profile)} has ${giftCountText(tool, count)} more. They see it the next time they open ZedExams.`)
  }

  const back = (
    <button type="button" onClick={goBack} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold theme-text-muted hover:theme-text">
      <Icon as={ArrowLeft} size="xs" />
      Back to the list
    </button>
  )

  if (state === 'loading') return <div>{back}<p className="px-4 py-8 text-sm theme-text-muted" role="status">Loading…</p></div>
  if (state === 'error') {
    return (
      <div className="space-y-4">
        {back}
        <ContentLoadError title="Could not load this person" message="Check your connection and try again." onRetry={() => load()} />
      </div>
    )
  }
  if (state === 'missing' || !profile) {
    return (
      <div className="space-y-4">
        {back}
        <Card variant="flat" size="md">
          <h1 className="font-black theme-text text-lg">This account no longer exists</h1>
          <p className="mt-1 text-sm theme-text-muted">It was deleted, or the link is wrong.</p>
          <Link to="/admin/users" className="mt-3 inline-flex min-h-[44px] items-center font-bold theme-text underline underline-offset-2">See all users</Link>
        </Card>
      </div>
    )
  }

  const status = profile.status || 'active'
  const role = profile.role || 'learner'
  const locked = lockedReason({ person: profile, viewerUid: currentUser?.uid, viewerRole: userProfile?.role })
  const canSuspend = status !== 'suspended' && status !== 'deleted' && !profile.scheduledDeletionAt
  const isAdminAccount = isAdminRole(role)
  const topAdmin = isTopAdmin(userProfile)
  const canResetTwoStep = isAdminAccount && topAdmin && profile.id !== currentUser?.uid
  const cannotBeAdmin = notAdminReason(profile)
  const roleAsk = pendingRole ? roleQuestion(pendingRole, profile) : null
  const name = personName(profile)
  const gifts = allGiftsLeft(profile)
  // Only a teacher who can sign in, and never the admin's own account.
  const canGift = role === 'teacher' && status === 'active' && profile.id !== currentUser?.uid

  return (
    <div className="space-y-5">
      <SeoHelmet title={name} noIndex />
      {back}
      <PageHeader eyebrow="Account" title={name} description={profile.email} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card variant="elevated" size="md" className="lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <UserStatusBadge status={status} />
            <span className="text-sm font-bold theme-text-muted">{ROLE_LABELS[role] || role}</span>
            {profile.grade && <span className="text-sm font-bold theme-text-muted">Grade {profile.grade}</span>}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <Field label="Plan">{planLine(profile).text}</Field>
            <Field label="School">{profile.school || '—'}</Field>
            <Field label="Joined">{fmt(profile.createdAt)}</Field>
            {gifts.length > 0 && <Field label="Gifts not used yet">{giftListText(gifts)}</Field>}
            {status === 'suspended' && profile.suspendedAt && (
              <Field label="Suspended" wide>{fmt(profile.suspendedAt)}{profile.suspendReason ? `. ${profile.suspendReason}` : ''}</Field>
            )}
            {status === 'deleted' && profile.deletedAt && <Field label="Deleted" wide>{fmt(profile.deletedAt)}</Field>}
            {profile.scheduledDeletionAt && profile.guardian?.consentStatus !== 'granted' && (
              <div className="sm:col-span-2"><dt className="text-xs theme-text-muted">A guardian declined this account</dt><dd className="font-bold text-danger">It is due to be deleted after {formatDay(profile.scheduledDeletionAt)}. Restore the account to keep it.</dd></div>
            )}
          </dl>
          {(isLearnerRole(role) || !isAdminAccount) && (
            <div className="flex flex-wrap gap-2">
              {isLearnerRole(role) && <Link to={`/admin/learners/${userId}`} className={linkButton}>Results and progress</Link>}
              <Link to={`/admin/payments?for=${encodeURIComponent(userId)}`} className={linkButton}>Give access</Link>
              {canGift && (
                <Button size="lg" className="min-h-[48px]" leadingIcon={<Icon as={Gift} size="sm" />} onClick={() => setGiving(true)}>Gift papers</Button>
              )}
            </div>
          )}
        </Card>

        <Card variant="elevated" size="md" className="space-y-3">
          <h3 className="font-black theme-text">Change this account</h3>
          {locked ? (
            <p className="text-sm font-bold theme-text-muted">{locked}</p>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                {canSuspend ? (
                  <Button variant="secondary" size="lg" onClick={() => setAsk({ target: 'suspended', person: profile })}>Suspend account</Button>
                ) : (
                  <Button variant="primary" size="lg" onClick={() => setAsk({ target: 'active', person: profile })}>Restore account</Button>
                )}
                {canResetTwoStep && <ResetTwoStep person={profile} />}
                {status !== 'deleted' && (
                  <Button variant="secondary" size="lg" onClick={() => setAsk({ target: 'deleted', person: profile })}>Delete account (can be undone)</Button>
                )}
              </div>
              <div className="theme-border border-t pt-3">
                <p className="text-sm font-bold theme-text-muted mb-2">This person is a</p>
                <div className="flex flex-wrap gap-2">
                  {roleChoices(userProfile?.role).map(({ role: r, label }) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setPendingRole(r)}
                      disabled={role === r || (r === 'admin' && Boolean(cannotBeAdmin))}
                      aria-pressed={role === r}
                      className={`min-h-[44px] px-4 rounded-xl text-sm font-black border transition-colors ${
                        role === r
                          ? 'theme-accent-bg theme-accent-text border-transparent'
                          : 'theme-bg-subtle theme-border theme-text disabled:opacity-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!topAdmin && <p className="mt-2 text-xs theme-text-muted">Only a super admin can make somebody an admin.</p>}
                {topAdmin && cannotBeAdmin && <p className="mt-2 text-xs theme-text-muted">{cannotBeAdmin}</p>}
              </div>
            </>
          )}
        </Card>
      </div>

      <GuardianCard profile={profile} />

      <UserRecordCard uid={userId} profile={profile} />

      {role === 'teacher' && <TeacherActivityCard uid={userId} />}

      <RecentQuizzes userId={userId} role={role} />

      {giving && <GiftDialog person={profile} onGiven={gave} onCancel={(tried) => { setGiving(false); if (tried) load() }} />}

      <AccountStatusDialog ask={ask} busy={busy} onConfirm={applyStatus} onCancel={() => setAsk(null)} />

      <ConfirmDialog
        open={Boolean(roleAsk)}
        title={roleAsk?.title || ''}
        message={<div className="space-y-3">{(roleAsk?.lines || []).map((line) => <p key={line}>{line}</p>)}</div>}
        confirmLabel={roleAsk?.confirmLabel}
        variant={roleAsk?.variant || 'primary'}
        loading={busy}
        onConfirm={applyRole}
        onCancel={() => setPendingRole(null)}
      />
    </div>
  )
}
