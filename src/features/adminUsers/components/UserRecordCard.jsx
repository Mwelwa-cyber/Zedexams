import { useEffect, useMemo, useState } from 'react'
import Card from '../../../shared/components/Card'
import { TOOL_TO_FEATURE, FEATURE_LABELS } from '../../../hooks/useTeacherUsage'
import { STARTER_NAME, allowanceFor, livePlanLabel } from '../../../engines/payment-engine/teacherPlans'
import { fetchUserSignIns } from '../services/userSignIns'
import { loadUserPayments, loadUsage } from '../services/userRecord'
import { formatSignInTime } from '../lib/userListCore'
import { formatKwacha, paymentRows, totalPaidZMW, usageRows } from '../lib/userRecordCore'

const STATUS_TONE = {
  Paid: 'bg-green-100 text-green-800',
  Pending: 'bg-amber-100 text-amber-800',
}

function useSource(load, deps) {
  const [state, setState] = useState({ status: 'loading', data: null })
  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', data: null })
    load()
      .then((data) => { if (!cancelled) setState({ status: 'ready', data }) })
      .catch(() => { if (!cancelled) setState({ status: 'error', data: null }) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}

function Section({ title, children }) {
  return (
    <div className="px-5 py-4 border-b theme-border last:border-b-0 space-y-2">
      <h4 className="text-xs font-black uppercase tracking-wider theme-text-muted">{title}</h4>
      {children}
    </div>
  )
}

const muted = (text) => <p className="text-sm theme-text-muted">{text}</p>

const toMs = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : Number.isFinite(t) ? t : NaN)

/**
 * What the sign-up confirmation email did for this person, from the record
 * the sendVerificationEmail function keeps on users/{uid}.verificationEmail.
 * Sends from before that function existed were never logged.
 */
function VerificationEmailSection({ profile }) {
  const rec = profile?.verificationEmail || null
  const confirmed = profile?.emailVerified === true
  if (!rec && !confirmed) {
    return muted('No confirmation email on record yet. Emails sent before 15 Dec 2026 were not logged.')
  }
  const failed = rec?.lastStatus === 'failed'
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm" data-testid="verification-email">
      <div>
        <dt className="text-xs theme-text-muted">Email confirmed</dt>
        <dd className="font-bold theme-text">{confirmed ? 'Yes' : 'Not yet'}</dd>
      </div>
      <div>
        <dt className="text-xs theme-text-muted">Last confirmation email sent</dt>
        <dd className="font-bold theme-text">{formatSignInTime(toMs(rec?.lastSentAt)) || '—'}</dd>
      </div>
      {failed && (
        <div className="sm:col-span-2">
          <dt className="text-xs theme-text-muted">Last try failed</dt>
          <dd className="font-bold text-red-700">
            {formatSignInTime(toMs(rec.lastAttemptAt)) || 'Unknown time'}
            {rec.lastFailedStage ? ` · at ${rec.lastFailedStage}` : ''}
            {rec.lastError ? ` · ${rec.lastError}` : ''}
          </dd>
        </div>
      )}
    </dl>
  )
}

/**
 * Admin "Account record" for one user: when they last signed in, every
 * payment made by or for them, and (teachers) this month's tool usage, or what they
 * have made from the Free starter.
 * Read-only, and nothing here is newly collected — see userRecordCore.js.
 */
export default function UserRecordCard({ uid, profile }) {
  const signIn = useSource(() => fetchUserSignIns([uid]).then((m) => m[uid] || null), [uid])
  const payments = useSource(() => loadUserPayments(uid), [uid])
  const isTeacher = profile?.role === 'teacher'
  const allowance = useMemo(() => (isTeacher ? allowanceFor(profile) : null), [isTeacher, profile])
  const starter = Boolean(allowance?.starter)
  const usage = useSource(() => (isTeacher ? loadUsage(uid, profile) : Promise.resolve(null)), [uid, isTeacher, starter])

  const payRows = useMemo(
    () => (payments.data ? paymentRows(payments.data.byUser, payments.data.forUser, uid) : []),
    [payments.data, uid],
  )
  const useRows = useMemo(
    () => (isTeacher ? usageRows(usage.data, allowance.limits, TOOL_TO_FEATURE, FEATURE_LABELS) : []),
    [isTeacher, usage.data, allowance],
  )

  const s = signIn.data
  return (
    <Card variant="flat" size="md" className="!p-0 overflow-hidden" data-testid="user-record">
      <div className="px-5 py-3 border-b theme-border">
        <h3 className="font-black theme-text">Account record</h3>
      </div>

      <Section title="Sign-ins">
        {signIn.status === 'loading' && muted('Loading…')}
        {signIn.status === 'error' && muted('Could not load sign-in times right now.')}
        {signIn.status === 'ready' && (!s || s.missing
          ? muted('No sign-in account behind this profile.')
          : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs theme-text-muted">Last signed in</dt>
                <dd className="font-bold theme-text">{formatSignInTime(s.lastSignInAt) || 'Never'}</dd>
              </div>
              <div>
                <dt className="text-xs theme-text-muted">Last used the app</dt>
                <dd className="font-bold theme-text">{formatSignInTime(s.lastActiveAt) || '—'}</dd>
              </div>
            </dl>
          ))}
      </Section>

      <Section title="Confirmation email">
        <VerificationEmailSection profile={profile} />
      </Section>

      <Section title="Payments">
        {payments.status === 'loading' && muted('Loading…')}
        {payments.status === 'error' && muted('Could not load payments right now.')}
        {payments.status === 'ready' && payRows.length === 0 && muted('No payments on record.')}
        {payments.status === 'ready' && payRows.length > 0 && (
          <>
            <p className="text-sm theme-text">
              <span className="font-black">{formatKwacha(totalPaidZMW(payRows))}</span> paid in total
              {' '}across {payRows.filter((r) => r.paid).length} paid of {payRows.length} payment{payRows.length === 1 ? '' : 's'}.
            </p>
            <ul className="divide-y theme-border">
              {payRows.map((r) => (
                <li key={r.id} data-testid="payment-row" className="py-2 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-bold theme-text truncate">{r.plan}</p>
                    <p className="text-xs theme-text-muted">
                      {r.at ? formatSignInTime(r.at) : 'No date'} · {r.provider}
                      {r.reference ? ` · Ref ${r.reference}` : ''}
                    </p>
                    {r.note && <p className="text-xs theme-text-muted">{r.note}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-black theme-text">{r.currency === 'ZMW' ? formatKwacha(r.amount) : `${r.amount ?? '—'} ${r.currency}`}</p>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[r.statusLabel] || 'theme-bg-subtle theme-text-muted'}`}>
                      {r.statusLabel}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      {isTeacher && (
        <Section title={starter ? STARTER_NAME : `Tool use this month · ${livePlanLabel(profile)} plan`}>
          {usage.status === 'loading' && muted('Loading…')}
          {usage.status === 'error' && muted('Could not load usage right now.')}
          {usage.status === 'ready' && useRows.length === 0 && muted(starter ? 'Nothing made yet.' : 'Nothing made this month.')}
          {usage.status === 'ready' && useRows.length > 0 && (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
              {useRows.map((r) => (
                <li key={r.tool} className="flex justify-between gap-3">
                  <span className="theme-text capitalize">{r.label}</span>
                  <span className="font-bold theme-text">{r.used}{r.cap ? ` of ${r.cap >= 99999 ? '∞' : r.cap}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </Card>
  )
}
