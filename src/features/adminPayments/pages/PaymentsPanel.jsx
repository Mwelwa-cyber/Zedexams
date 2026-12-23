import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { PLANS, hasPremiumAccess, daysUntilExpiry } from '../../../engines/payment-engine/subscriptionConfig'
import { resolveTermEnd } from '../../../engines/payment-engine/subscriptionUpgrade'
import { resendInvoiceEmail } from '../../../utils/invoices'
import { sendActivationConfirmation, sendExpiryReminders } from '../lib/whatsapp'
import { customerWhatsAppUrl } from '../lib/whatsappLink'
import { adminSetUserRole } from '../../../utils/adminUsersService'
import {
  adminConfirmPayment,
  adminRejectPayment,
  adminGrantPremium,
  adminRevokePremium,
} from '../lib/adminPaymentsService'
import Button from '../../../shared/components/Button'
import Skeleton from '../../../shared/components/Skeleton'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import RevenueTrendCard from '../components/RevenueTrendCard'
import { csvCell } from '../../../utils/csvCell'

// Products surfaced in the admin grant dropdown. Ordered by what we
// actually sell most. Each entry resolves to a plan id in PLANS.
const GRANT_PLAN_IDS = [
  'grade7_monthly',
  'grade7_termly',
  'grade12_monthly',
  'full_platform_termly',
  'single_subject_monthly',
]

// Only these open the teacher studios. A learner plan on a teacher account sets
// the premium flags but no teacherPlan, so the teacher would stay on Free.
const TEACHER_PLAN_IDS = ['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly']
const TEACHER_PLAN_MESSAGE = 'This is a teacher account. Choose a Teacher Pro or Max plan first.'

function needsTeacherPlan(user, planId) {
  return user?.role === 'teacher' && !PLANS[planId]?.tier
}

// The reads on this page say so when they fail, rather than returning "none".
const STRICT_READ = { throwOnError: true }
const PAGE_LIMIT = 200

const statusColors = {
  pending: 'bg-yellow-100 text-yellow-800',
  successful: 'bg-green-100 text-green-800',
  confirmed: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
  timeout: 'bg-orange-100 text-orange-800',
  rejected: 'bg-red-100 text-red-800',
}
const statusIcons  = {
  pending: '⏳',
  successful: '✅',
  confirmed: '✅',
  failed: '❌',
  timeout: '⌛',
  rejected: '❌',
}

function fmtDate(ts) {
  if (!ts) return '—'
  const d = ts?.toDate?.() ?? new Date(ts)
  return d.toLocaleDateString('en-ZM', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function PaymentsPanel() {
  const { currentUser } = useAuth()
  const {
    getPendingPayments, getAllPayments, confirmPayment, rejectPayment,
    grantPremium, revokePremium, getAllUsers,
    grantAccessByEmail, getTodayPaymentStats, getActivePremiumCount,
    getRecentConfirmedPayments, getTodayConfirmedPayments, findUserByEmail, getMyPayments,
  } = useFirestore()

  const [tab, setTab] = useState('grant')
  const [payments, setPayments] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  // The tab on screen and the newest request, so a slow answer for a tab the
  // admin has left cannot replace the list they are looking at.
  const tabRef = useRef(tab)
  const loadRef = useRef(0)
  const latestLoadRef = useRef(null)
  const [actionId, setActionId] = useState(null)
  const [toast, setToast] = useState(null)
  // One shared ConfirmDialog serves every confirm flow on this panel —
  // { title, message, confirmLabel, variant, action }.
  const [pendingConfirm, setPendingConfirm] = useState(null)
  const [confirmBusy, setConfirmBusy] = useState(false)

  const [grantUid, setGrantUid] = useState('')
  const [grantPlan, setGrantPlan] = useState('monthly')
  const [grantDays, setGrantDays] = useState(30)
  const [granting, setGranting] = useState(false)
  const [rowActionUid, setRowActionUid] = useState(null)

  // Grant-tab state
  const [grantEmail, setGrantEmail] = useState('')
  const [grantPhone, setGrantPhone] = useState('')
  const [grantProductId, setGrantProductId] = useState(GRANT_PLAN_IDS[0])
  const [grantProductDays, setGrantProductDays] = useState(PLANS[GRANT_PLAN_IDS[0]]?.durationDays ?? 30)
  const [grantPaymentRef, setGrantPaymentRef] = useState('')
  const [grantSubmitting, setGrantSubmitting] = useState(false)
  const [grantStats, setGrantStats] = useState(null) // null until read
  const [recentActivations, setRecentActivations] = useState([])
  const [lastGrant, setLastGrant] = useState(null)
  const [remindersRunning, setRemindersRunning] = useState(false)
  // Email-driven customer preview. Populated after a 400ms debounce
  // when the admin pauses typing in the email field, so each keystroke
  // doesn't fire a Firestore query.
  const [lookupResult, setLookupResult] = useState(null) // { user, lastPayment } | { notFound: true } | null
  const [lookupLoading, setLookupLoading] = useState(false)
  // The number the lookup filled in, so changing the email can take it back
  // out. A number the admin typed is never touched.
  const autoPhoneRef = useRef('')
  const [exporting, setExporting] = useState(false)

  function show(msg) { setToast(msg); setTimeout(() => setToast(null), 3500) }

  const loadGrantTab = useCallback(async () => {
    const [stats, activeUsers, recent] = await Promise.all([
      getTodayPaymentStats(STRICT_READ),
      getActivePremiumCount(STRICT_READ),
      getRecentConfirmedPayments(10, STRICT_READ),
    ])
    return () => {
      setGrantStats({ ...stats, activeUsers })
      setRecentActivations(recent)
    }
  }, [getTodayPaymentStats, getActivePremiumCount, getRecentConfirmedPayments])

  const load = useCallback(async () => {
    // An action started on another tab finished after the admin left it: refresh
    // the tab on screen, whose list may still show the row as it was.
    if (tabRef.current !== tab) return latestLoadRef.current?.()
    const request = ++loadRef.current
    setLoading(true)
    setLoadFailed(false)
    let apply = () => {}
    let failed = false
    try {
      if (tab === 'grant') {
        apply = await loadGrantTab()
      } else if (tab === 'pending' || tab === 'all') {
        const p = await (tab === 'pending' ? getPendingPayments : getAllPayments)(PAGE_LIMIT, STRICT_READ)
        apply = () => setPayments(p)
      } else if (tab === 'users') {
        const u = await getAllUsers(PAGE_LIMIT, STRICT_READ)
        apply = () => setUsers(u)
      }
    } catch { failed = true }
    if (loadRef.current !== request) return
    if (failed) setLoadFailed(true)
    else apply()
    setLoading(false)
  }, [tab, loadGrantTab, getAllPayments, getAllUsers, getPendingPayments])

  useEffect(() => {
    tabRef.current = tab
    latestLoadRef.current = load
    load()
    return () => { loadRef.current += 1 }
  }, [tab, load])

  // Debounced email → user lookup. Pre-fills phone + shows current
  // subscription state inline. Falls through silently if the field is
  // empty or doesn't look like an email yet.
  useEffect(() => {
    const value = grantEmail.trim().toLowerCase()
    if (!value || !value.includes('@') || !value.includes('.')) {
      setLookupResult(null)
      setLookupLoading(false)
      return undefined
    }
    let cancelled = false
    setLookupLoading(true)
    const handle = setTimeout(async () => {
      const user = await findUserByEmail(value)
      if (cancelled) return
      if (!user) {
        setLookupResult({ notFound: true })
        setLookupLoading(false)
        return
      }
      // Pull most recent payment so the admin can verify this isn't
      // a double-grant (customer already paid + activated today).
      const payments = await getMyPayments(user.id, { limit: 1 })
      if (cancelled) return
      setLookupResult({ user, lastPayment: payments[0] || null })
      setLookupLoading(false)
      // Pre-fill the phone field if the customer has one on file and
      // the admin hasn't already typed one. Saves the WhatsApp-number
      // lookup step entirely for repeat customers.
      const onFile = user.subscriptionPhoneNumber || ''
      if (onFile) {
        autoPhoneRef.current = onFile
        setGrantPhone((typed) => (typed.trim() ? typed : onFile))
      }
    }, 400)
    return () => { cancelled = true; clearTimeout(handle) }
  }, [grantEmail, findUserByEmail, getMyPayments])

  function handleGrantEmailChange(value) {
    setGrantEmail(value)
    // A filled-in number belongs to the previous customer.
    const filled = autoPhoneRef.current
    autoPhoneRef.current = ''
    if (filled) setGrantPhone((phone) => (phone === filled ? '' : phone))
  }

  async function handleGrantAccess(e) {
    e.preventDefault()
    if (!grantEmail.trim()) return
    setGrantSubmitting(true)
    try {
      // Number inputs surface `e.target.value` as a string; an emptied
      // field coerces to 0, which would grant a premium that expires the
      // same instant. Fall back to the plan default (or 30) on 0/NaN.
      const days = (+grantProductDays) || PLANS[grantProductId]?.durationDays || 30
      const result = await grantAccessByEmail({
        email: grantEmail,
        planId: grantProductId,
        durationDays: days,
        paymentReference: grantPaymentRef,
        phoneNumber: grantPhone,
        adminId: currentUser.uid,
      })
      const plan = PLANS[grantProductId]
      const expiryStr = result.expiry.toLocaleDateString('en-ZM', {
        day: '2-digit', month: 'short', year: 'numeric',
      })
      const confirmText =
        `Hi ${result.displayName.split(' ')[0] || 'there'}! ` +
        `Your ${plan.name} (K${plan.priceZMW}) is now active until ${expiryStr}. ` +
        `Login at zedexams.com with ${grantEmail.trim().toLowerCase()}. Welcome!`
      // Try auto-sending via the Meta WhatsApp API when a phone was
      // entered. Soft-fails: if the API isn't configured or the send
      // bounces, the admin still gets the copy/wa.me fallback below.
      let sendStatus = null
      const trimmedPhone = grantPhone.trim()
      if (trimmedPhone) {
        try {
          const res = await sendActivationConfirmation({
            phone: trimmedPhone,
            body: confirmText,
          })
          sendStatus = res
        } catch (err) {
          sendStatus = { status: 'failed', error: err.message }
        }
      }

      setLastGrant({
        name: result.displayName,
        email: grantEmail.trim().toLowerCase(),
        phone: trimmedPhone,
        plan: plan.name,
        expiryStr,
        confirmText,
        sendStatus,
      })
      if (sendStatus?.status === 'sent') {
        show(`✅ Activated & WhatsApp sent to ${result.displayName}`)
      } else if (sendStatus?.status === 'failed') {
        show(`✅ Activated · ⚠ WhatsApp failed — use the copy button below`)
      } else {
        show(`✅ Activated ${plan.name} for ${result.displayName}`)
      }
      setGrantEmail('')
      setGrantPhone('')
      setGrantPaymentRef('')
      load()
    } catch (err) {
      show('❌ ' + err.message)
    }
    setGrantSubmitting(false)
  }

  function handleCopyConfirmation() {
    if (!lastGrant) return
    navigator.clipboard?.writeText(lastGrant.confirmText)
      .then(() => show('📋 Confirmation copied — paste into WhatsApp'))
      .catch(() => show('❌ Could not copy.'))
  }

  function handleOpenWhatsApp() {
    if (!lastGrant) return
    window.open(customerWhatsAppUrl(lastGrant.phone, lastGrant.confirmText), '_blank', 'noopener,noreferrer')
  }

  function handleSendReminders() {
    if (remindersRunning) return
    setPendingConfirm({
      title: 'Send renewal reminders?',
      message: 'WhatsApp renewal reminders go to learners expiring in the next 3 days or lapsed in the last 14. Each user receives at most one reminder per 20 hours.',
      confirmLabel: 'Send reminders',
      variant: 'danger',
      action: doSendReminders,
    })
  }

  async function doSendReminders() {
    setRemindersRunning(true)
    try {
      const res = await sendExpiryReminders()
      if (res.status === 'skipped' && res.reason === 'meta-not-configured') {
        show('⚠ Meta WhatsApp secrets not set on the server.')
      } else {
        show(`📨 Reminders: ${res.sent} sent · ${res.skipped} skipped · ${res.failed} failed (of ${res.candidates} candidates)`)
      }
    } catch (err) {
      show('❌ ' + (err.message || 'Could not send reminders.'))
    }
    setRemindersRunning(false)
  }

  async function handleExportTodayCsv() {
    if (exporting) return
    setExporting(true)
    let todaysRows
    try {
      todaysRows = await getTodayConfirmedPayments()
    } catch {
      show("❌ Could not load today's sales. Nothing was exported.")
      return
    } finally {
      setExporting(false)
    }
    if (!todaysRows.length) {
      show('No activations today yet.')
      return
    }
    const lines = [
      ['confirmedAt', 'email', 'displayName', 'plan', 'amountZMW', 'paymentReference', 'paymentId'].join(','),
      ...todaysRows.map((p) => [
        (p.confirmedAt?.toDate?.() ?? new Date(p.confirmedAt)).toISOString(),
        p.email || '',
        p.displayName || '',
        p.planName || PLANS[p.planId]?.name || p.planId || '',
        p.amountZMW || 0,
        p.paymentReference || '',
        p.id,
      ].map(csvCell).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `zedexams-sales-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a); a.click(); a.remove()
    URL.revokeObjectURL(url)
  }

  async function handleConfirm(p) {
    setActionId(p.id)
    try {
      const planId = p.planId ?? p.plan
      const plan = PLANS[planId]
      // Audited server callable; falls back to the direct client write
      // only if the function isn't deployed yet (functions/not-found).
      const res = await adminConfirmPayment(
        { paymentId: p.id },
        () => confirmPayment(p.id, p.userId, planId, plan?.durationDays ?? 30, currentUser.uid),
      )
      // The server refuses to activate a payment twice (double-click, or a
      // payment Lenco already settled) and says so rather than re-running it.
      if (res?.data?.alreadyConfirmed) show(`Already confirmed — ${p.displayName} was not charged or activated again.`)
      else show(`✅ Activated ${plan?.name || p.planName || planId} for ${p.displayName}`)
      load()
    } catch (e) { show('❌ ' + e.message) }
    setActionId(null)
  }

  function handleReject(p) {
    setPendingConfirm({
      title: 'Reject this payment?',
      message: <>You're about to reject the payment from <strong className="theme-text">{p.displayName}</strong>.</>,
      confirmLabel: 'Reject payment',
      variant: 'danger',
      action: () => doReject(p),
    })
  }

  async function doReject(p) {
    setActionId(p.id)
    try {
      const res = await adminRejectPayment({ paymentId: p.id }, () => rejectPayment(p.id, currentUser.uid))
      show(res?.data?.alreadyRejected ? 'Already rejected.' : 'Rejected.'); load()
    } catch (e) { show('❌ ' + e.message) }
    setActionId(null)
  }

  function handleRoleChange(uid, role) {
    // You cannot change your OWN role from here. AdminUserProfile blocks this
    // deliberately (its `isSelf`); this panel grew a role editor later and
    // never got the same guard, so the two admin surfaces disagreed about a
    // rule only one of them enforced. adminSetUserRole revokes the caller's
    // refresh tokens, so a self-demotion signs you out INTO the role you just
    // demoted yourself to — and `platformAdmin`, the break-glass claim both
    // rules files name, has no minter, so there is nothing to climb back with.
    // The server does not stop this either: functions/adminUsers.js never
    // compares actor.uid to the target uid.
    if (currentUser?.uid && uid === currentUser.uid) {
      show("❌ You can't change your own role. Ask another admin.")
      return
    }
    // Promotion to / demotion from admin is one-click and irreversible
    // without a second admin available — confirm before applying.
    const current = users.find(u => u.id === uid)?.role
    const touchesAdmin = role === 'admin' || current === 'admin'
    if (touchesAdmin) {
      const name = users.find(u => u.id === uid)?.displayName || uid
      const verb = role === 'admin' ? `promote ${name} to admin` : `change ${name} from admin to ${role}`
      setPendingConfirm({
        title: role === 'admin' ? 'Promote to admin?' : 'Remove admin access?',
        message: `Are you sure you want to ${verb}?`,
        confirmLabel: 'Change role',
        variant: 'danger',
        action: () => applyRoleChange(uid, role),
      })
      return
    }
    applyRoleChange(uid, role)
  }

  async function applyRoleChange(uid, role) {
    // Route through the audited callable so the role change lands in the
    // activity log (adminSetUserRole falls back to a direct write when the
    // function isn't deployed).
    try { await adminSetUserRole({ uid, role }); setUsers(u => u.map(x => x.id === uid ? { ...x, role } : x)); show('Role updated.') }
    catch (e) { show('❌ ' + e.message) }
  }

  async function handleResendInvoice(p) {
    // Audit D3 follow-up — invoice doc is keyed by paymentId, so the
    // resend callable takes the same id directly.
    setActionId(p.id)
    try {
      const result = await resendInvoiceEmail(p.id)
      show(result?.emailedTo
        ? `📧 Receipt resent to ${result.emailedTo}`
        : '📧 Receipt resent.')
    } catch (e) {
      show('❌ ' + (e?.message || 'Could not resend the receipt.'))
    }
    setActionId(null)
  }

  async function handleGrant(e) {
    e.preventDefault()
    if (!grantUid.trim()) return
    setGranting(true)
    try {
      const days = (+grantDays) || PLANS[grantPlan]?.durationDays || 30
      const uid = grantUid.trim()
      if (needsTeacherPlan(users.find((u) => u.id === uid), grantPlan)) throw new Error(TEACHER_PLAN_MESSAGE)
      await adminGrantPremium(
        { uid, planId: grantPlan, durationDays: days },
        () => grantPremium(uid, grantPlan, days, currentUser.uid),
      )
      show('Premium granted!')
      setGrantUid('')
    }
    catch (e) { show('❌ ' + e.message) }
    setGranting(false)
  }

  // Per-row grant: uses the currently selected plan + days from the form
  // so admins don't have to copy a 28-char Firestore UID into the input.
  async function handleRowGrant(u) {
    if (needsTeacherPlan(u, grantPlan)) { show(`❌ ${TEACHER_PLAN_MESSAGE}`); return }
    setRowActionUid(u.id)
    try {
      const days = (+grantDays) || PLANS[grantPlan]?.durationDays || 30
      await adminGrantPremium(
        { uid: u.id, planId: grantPlan, durationDays: days },
        () => grantPremium(u.id, grantPlan, days, currentUser.uid),
      )
      const planName = PLANS[grantPlan]?.name ?? grantPlan
      // The same end date the grant itself writes: days already held are kept,
      // and a lifetime account stays without one.
      const lifetime = u.subscriptionLifetime === true && !u.subscriptionExpiry
      const expiry = lifetime ? null : resolveTermEnd({ user: u, planId: grantPlan, days })
      const tier = PLANS[grantPlan]?.tier
      setUsers(list => list.map(x => x.id === u.id
        ? { ...x, premium: true, isPremium: true, paymentStatus: 'active', subscriptionStatus: 'active', subscriptionPlan: grantPlan, subscriptionExpiry: expiry, ...(tier ? { teacherPlan: tier, teacherPlanExpiresAt: expiry } : {}) }
        : x))
      show(`⭐ Granted ${planName} to ${u.displayName || u.id.slice(0, 10)}`)
    } catch (e) { show('❌ ' + e.message) }
    setRowActionUid(null)
  }

  function handleRowRevoke(u) {
    setPendingConfirm({
      title: 'Revoke premium?',
      message: <><strong className="theme-text">{u.displayName || u.id}</strong> drops back to the free plan immediately.</>,
      confirmLabel: 'Revoke',
      variant: 'danger',
      action: () => doRowRevoke(u),
    })
  }

  async function doRowRevoke(u) {
    setRowActionUid(u.id)
    try {
      await adminRevokePremium({ uid: u.id }, () => revokePremium(u.id))
      setUsers(list => list.map(x => x.id === u.id
        ? { ...x, premium: false, isPremium: false, paymentStatus: 'inactive', subscriptionStatus: 'inactive', subscriptionPlan: 'free', subscriptionExpiry: null, subscriptionLifetime: false, teacherPlan: null, teacherPlanExpiresAt: null }
        : x))
      show('Premium revoked.')
    } catch (e) { show('❌ ' + e.message) }
    setRowActionUid(null)
  }

  async function handleCopyUid(uid) {
    try { await navigator.clipboard.writeText(uid); show('User ID copied.') }
    catch { show('❌ Could not copy.') }
  }

  return (
    <div className="space-y-4">
      <SeoHelmet title="Payments" noIndex />
      {toast && <div className="fixed top-4 right-4 z-50 bg-green-700 text-white font-bold px-5 py-3 rounded-2xl shadow-lg animate-slide-up text-sm">{toast}</div>}

      <div>
        <p className="text-eyebrow">Admin overview</p>
        <h1 className="text-display-xl text-gray-800 mt-1">💳 Payments</h1>
        <p className="text-body-sm text-gray-500 mt-1">
          Confirm Mobile Money payments after WhatsApp verification, grant premium manually, and manage roles.
        </p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {[
          { id: 'grant', label: '🎯 Grant access' },
          { id: 'pending', label: '⏳ Pending' },
          { id: 'all', label: '📋 All Payments' },
          { id: 'users', label: '👥 Users & Roles' },
        ].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-full text-sm font-bold min-h-0 ${tab === t.id ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {loadFailed && !loading && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap" role="alert">
          <p className="text-sm font-bold text-red-800">
            {tab === 'users' ? 'Could not load users.' : 'Could not load payments.'} Check your connection and try again.
          </p>
          <Button variant="secondary" size="sm" onClick={load}>Try again</Button>
        </div>
      )}

      {tab === 'grant' && (
        <div className="space-y-4">
          {/* 7-day revenue trend — visual cue when daily volume is
              up/down so the admin notices a slow day before they're
              halfway through the next launch post. */}
          <RevenueTrendCard />

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl shadow-sm border theme-border p-4 text-center">
              <div className="text-2xl font-black text-[#B8860B]">{grantStats ? `K${grantStats.revenue.toLocaleString()}` : '—'}</div>
              <div className="text-xs uppercase tracking-wider text-gray-500 mt-1 font-bold">Today</div>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border theme-border p-4 text-center">
              <div className="text-2xl font-black text-gray-800">{grantStats ? grantStats.activations : '—'}</div>
              <div className="text-xs uppercase tracking-wider text-gray-500 mt-1 font-bold">Activations</div>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border theme-border p-4 text-center">
              <div className="text-2xl font-black text-gray-800">{grantStats ? grantStats.activeUsers : '—'}</div>
              <div className="text-xs uppercase tracking-wider text-gray-500 mt-1 font-bold">Active users</div>
            </div>
          </div>

          {/* Grant form */}
          <div className="bg-white rounded-2xl shadow-sm border theme-border p-5">
            <h3 className="text-base font-black text-gray-800 mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#B8860B]" />
              Grant access
            </h3>
            <form onSubmit={handleGrantAccess} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                    Customer email
                  </label>
                  <input
                    type="email"
                    value={grantEmail}
                    onChange={(e) => handleGrantEmailChange(e.target.value)}
                    required
                    placeholder="parent.mwape@gmail.com"
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                    WhatsApp number <span className="text-gray-400 normal-case font-normal">(auto-send)</span>
                  </label>
                  <input
                    type="tel"
                    value={grantPhone}
                    onChange={(e) => setGrantPhone(e.target.value)}
                    placeholder="0977 740 465"
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Email-driven customer preview. Reflects what the
                  admin will write when they submit (current plan vs.
                  fresh activation, phone already on file, last payment
                  date). */}
              {lookupLoading && (
                <div className="text-xs text-gray-500 px-2">Looking up customer…</div>
              )}
              {lookupResult?.notFound && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm">
                  <p className="font-bold text-amber-900">No account for this email yet</p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Ask the customer to sign up at zedexams.com first — granting will fail until then.
                  </p>
                </div>
              )}
              {lookupResult?.user && (() => {
                const u = lookupResult.user
                const last = lookupResult.lastPayment
                const isPrem = hasPremiumAccess(u)
                const daysLeft = daysUntilExpiry(u)
                const planName = PLANS[u.subscriptionPlan]?.name || u.subscriptionPlan || 'No plan'
                const lastDate = last?.createdAt?.toDate?.()
                  ? last.createdAt.toDate().toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
                  : null
                return (
                  <div className={`rounded-xl p-3 text-sm border ${isPrem ? 'bg-emerald-50 border-emerald-200' : 'bg-gray-50 border-gray-200'}`}>
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-800 break-words">
                          {u.displayName || u.email}
                          {u.role && u.role !== 'learner' && (
                            <span className="ml-2 text-[10px] font-black uppercase tracking-wider bg-gray-200 text-gray-700 px-1.5 py-0.5 rounded">{u.role}</span>
                          )}
                        </p>
                        <p className="text-xs text-gray-600 mt-0.5">
                          {isPrem
                            ? `⭐ ${planName} · ${daysLeft != null ? `${daysLeft} days left` : 'active'}`
                            : 'Free tier — no active subscription'}
                        </p>
                        {u.subscriptionPhoneNumber && (
                          <p className="text-xs text-gray-500 mt-0.5">📱 {u.subscriptionPhoneNumber}</p>
                        )}
                      </div>
                      {last && (
                        <div className="text-right text-xs text-gray-500 flex-shrink-0">
                          <p>Last: K{last.amountZMW || 0}</p>
                          {lastDate && <p>{lastDate}</p>}
                        </div>
                      )}
                    </div>
                    {isPrem && daysLeft != null && daysLeft > 0 && (() => {
                      const planForGrant = PLANS[grantProductId]
                      const addDays = +grantProductDays || planForGrant?.durationDays || 30
                      // The rule the grant itself uses. A different teacher tier
                      // carries the unused days over at their value, so the total
                      // can be less (or more) than the two numbers added.
                      const end = resolveTermEnd({ user: u, planId: grantProductId, days: addDays })
                      const totalDays = Math.ceil((end - new Date()) / 86400000)
                      const straightAdd = Math.abs(totalDays - (daysLeft + addDays)) <= 1
                      return (
                        <p className="text-xs text-blue-700 mt-2 leading-snug">
                          ℹ Customer has {daysLeft} day{daysLeft === 1 ? '' : 's'} left.
                          {straightAdd
                            ? `Granting adds ${addDays} day${addDays === 1 ? '' : 's'} on top`
                            : `This is a different plan level: they get ${addDays} new day${addDays === 1 ? '' : 's'}, and the days left carry over by price`}
                          {' '}— new expiry in <strong>{totalDays} days</strong>.
                        </p>
                      )
                    })()}
                  </div>
                )
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                    Plan
                  </label>
                  <select
                    value={grantProductId}
                    onChange={(e) => {
                      const pid = e.target.value
                      setGrantProductId(pid)
                      setGrantProductDays(PLANS[pid]?.durationDays ?? 30)
                    }}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                  >
                    {[['Learner plans', GRANT_PLAN_IDS], ['Teacher plans', TEACHER_PLAN_IDS]].map(([label, ids]) => (
                      <optgroup key={label} label={label}>
                        {ids.map((pid) => (
                          <option key={pid} value={pid}>
                            {PLANS[pid].name} · K{PLANS[pid].priceZMW}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                    Duration (days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={grantProductDays}
                    onChange={(e) => setGrantProductDays(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider text-gray-500 font-bold mb-1">
                  Payment reference (optional)
                </label>
                <input
                  type="text"
                  value={grantPaymentRef}
                  onChange={(e) => setGrantPaymentRef(e.target.value)}
                  placeholder="MP260524.1422.A12345"
                  className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              {needsTeacherPlan(lookupResult?.user, grantProductId) && (
                <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{TEACHER_PLAN_MESSAGE}</p>
              )}
              <Button type="submit" variant="primary" size="lg" fullWidth loading={grantSubmitting}>
                {grantSubmitting ? 'Granting…' : 'Grant access'}
              </Button>
              <p className="text-xs text-gray-500 bg-yellow-50 border-l-4 border-[#B8860B] rounded-r p-3">
                <strong className="text-gray-800">What happens:</strong> the user is activated immediately
                with an expiry date. A payment record is written for the dashboard & CSV export.
                After saving, you'll get a copy-pasteable WhatsApp confirmation.
              </p>
            </form>
          </div>

          {/* Post-grant confirmation snippet */}
          {lastGrant && (
            <div className="bg-green-50 border-2 border-green-300 rounded-2xl p-4">
              <p className="text-sm font-bold text-green-800 mb-1">
                ✅ Activated {lastGrant.plan} for {lastGrant.name} ({lastGrant.email})
              </p>
              {lastGrant.sendStatus?.status === 'sent' && (
                <p className="text-xs text-green-700 mb-2">
                  📨 WhatsApp message sent to {lastGrant.phone}
                  {lastGrant.sendStatus.messageId ? ` · id ${lastGrant.sendStatus.messageId.slice(-8)}` : ''}
                </p>
              )}
              {lastGrant.sendStatus?.status === 'skipped' && (
                <p className="text-xs text-yellow-700 mb-2">
                  ⚠ WhatsApp API not configured — use Copy / Open WhatsApp below.
                </p>
              )}
              {lastGrant.sendStatus?.status === 'failed' && (
                <p className="text-xs text-red-600 mb-2">
                  ⚠ Auto-send failed: {lastGrant.sendStatus.error || 'unknown error'} — use the buttons below.
                </p>
              )}
              {!lastGrant.sendStatus && lastGrant.phone === '' && (
                <p className="text-xs text-gray-600 mb-2">
                  No WhatsApp number entered — copy/paste the message below.
                </p>
              )}
              <textarea
                readOnly
                value={lastGrant.confirmText}
                className="w-full text-sm bg-white border border-green-200 rounded-lg p-3 mb-3 font-mono"
                rows={3}
              />
              <div className="flex gap-2 flex-wrap">
                <Button variant="primary" size="sm" onClick={handleCopyConfirmation}>
                  📋 Copy message
                </Button>
                <Button variant="secondary" size="sm" onClick={handleOpenWhatsApp}>
                  💬 Open WhatsApp
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setLastGrant(null)}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}

          {/* Recent activations */}
          <div className="bg-white rounded-2xl shadow-sm border theme-border p-5">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <h3 className="text-base font-black text-gray-800 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#B8860B]" />
                Recent activations
              </h3>
              <div className="flex gap-2 flex-wrap">
                <Button variant="secondary" size="sm" loading={exporting} onClick={handleExportTodayCsv}>
                  ⬇ Export today's sales
                </Button>
                <Button variant="secondary" size="sm" loading={remindersRunning} onClick={handleSendReminders}>
                  {remindersRunning ? 'Sending…' : '📨 Send expiry reminders'}
                </Button>
              </div>
            </div>
            {loading ? (
              <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}</div>
            ) : loadFailed && recentActivations.length === 0 ? null : recentActivations.length === 0 ? (
              <p className="text-center text-gray-400 py-8 text-sm">No activations yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>{['Email', 'Plan', 'Activated', 'Status'].map((h) => (
                      <th key={h} className="text-left px-3 py-2 font-bold text-gray-600 text-xs uppercase tracking-wider">{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {recentActivations.map((p) => (
                      <tr key={p.id} className="border-b theme-border">
                        <td className="px-3 py-2 text-gray-800">{p.email || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">
                          {p.planName || PLANS[p.planId]?.name || p.planId || '—'}
                          {p.amountZMW ? ` · K${p.amountZMW}` : ''}
                        </td>
                        <td className="px-3 py-2 text-gray-500 text-xs">{fmtDate(p.confirmedAt)}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${statusColors[p.status] || statusColors.confirmed}`}>
                            {statusIcons[p.status] || '✅'} {p.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {(tab === 'pending' || tab === 'all') && (
        loading ? <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} height={96} className="!rounded-2xl" />)}</div>
        : loadFailed ? null
        : payments.length === 0 ? <div className="text-center py-12 text-gray-400"><div className="text-5xl mb-3">🎉</div><p className="font-bold">No payments</p></div>
        : <div className="space-y-3">
          {payments.map(p => (
            <div key={p.id} className="bg-white rounded-2xl shadow-sm border theme-border p-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-black text-gray-800 break-words min-w-0">{p.displayName || '—'}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${statusColors[p.status] || statusColors.pending}`}>{statusIcons[p.status] || '⏳'} {p.status === 'amount_mismatch' ? 'wrong amount' : p.status}</span>
                    <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded-full text-xs font-bold">{PLANS[p.planId ?? p.plan]?.name ?? p.planId ?? p.plan} K{p.amountZMW}</span>
                  </div>
                  <p className="text-sm text-gray-500">{p.email}</p>
                  {p.phoneNumber && (
                    <p className="text-sm text-gray-600 mt-1">Mobile Money: <span className="font-bold">{p.phoneNumber}</span></p>
                  )}
                  <p className="text-xs text-gray-400 mt-1">Submitted: {fmtDate(p.createdAt)}</p>
                  {p.reason && <p className="text-xs text-red-500 mt-1">{p.reason}</p>}
                  {p.status === 'amount_mismatch' && (
                    <p className="text-xs font-bold text-red-600 mt-1">
                      The amount or currency Lenco collected does not match the price (collected {p.collectedAmount ?? 'unknown'}, price K{p.amountZMW}). Access is off. Check it in Lenco before you confirm.
                    </p>
                  )}
                </div>
                {(p.status === 'pending' || p.status === 'amount_mismatch') && (
                  <div className="flex gap-2 flex-shrink-0">
                    <Button variant="primary" size="sm" disabled={actionId === p.id} onClick={() => handleConfirm(p)}>✅ Confirm</Button>
                    <Button variant="danger" size="sm" disabled={actionId === p.id} onClick={() => handleReject(p)}>❌ Reject</Button>
                  </div>
                )}
                {(p.status === 'successful' || p.status === 'confirmed') && (
                  <div className="flex gap-2 flex-shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={actionId === p.id}
                      onClick={() => handleResendInvoice(p)}
                    >
                      {actionId === p.id ? 'Sending…' : '📧 Resend invoice'}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border-2 border-yellow-200 rounded-2xl p-4">
            <h3 className="font-black text-gray-800 mb-3">⭐ Grant Premium Manually</h3>
            <form onSubmit={handleGrant} className="flex flex-wrap gap-3 items-end">
              <input value={grantUid} onChange={e => setGrantUid(e.target.value)} placeholder="User ID"
                className="flex-1 min-w-[140px] border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
              <select aria-label="Plan to grant" value={grantPlan} onChange={e => { setGrantPlan(e.target.value); setGrantDays(PLANS[e.target.value]?.durationDays ?? 30) }}
                className="border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none">
                <optgroup label="Learner plans">
                  {['weekly', 'monthly'].map(p => <option key={p} value={p}>{PLANS[p].name}</option>)}
                </optgroup>
                <optgroup label="Teacher plans">
                  {TEACHER_PLAN_IDS.map(p => <option key={p} value={p}>{PLANS[p].name}</option>)}
                </optgroup>
              </select>
              <input type="number" value={grantDays} onChange={e => setGrantDays(e.target.value)}
                className="w-20 border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none" />
              <Button type="submit" variant="primary" size="sm" loading={granting}>
                {granting ? 'Granting…' : 'Grant'}
              </Button>
            </form>
          </div>

          {loading ? <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} height={56} />)}</div>
          : loadFailed ? null
          : <div className="overflow-x-auto rounded-2xl border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>{['Name', 'Role', 'Premium', 'Grade', 'Actions'].map(h => <th key={h} className="text-left px-4 py-3 font-black text-gray-600 text-xs">{h}</th>)}</tr>
              </thead>
              <tbody>
                {users.map(u => {
                  const isPremium = hasPremiumAccess(u)
                  const busy = rowActionUid === u.id
                  const isSelf = !!currentUser?.uid && currentUser.uid === u.id
                  // This picker offers learner/teacher/admin only. A superAdmin
                  // row has no matching <option>, so every change to it is a
                  // silent DEMOTION — show the role instead of a control that
                  // can only take it away.
                  const roleLocked = u.role === 'superAdmin'
                  return (
                  <tr key={u.id} className="border-b theme-border hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-gray-800 break-words max-w-[16rem]">{u.displayName || '—'}</div>
                      <button
                        type="button"
                        onClick={() => handleCopyUid(u.id)}
                        title="Copy full User ID"
                        className="text-xs text-gray-400 hover:text-green-600 hover:underline cursor-pointer"
                      >
                        {u.id?.slice(0, 10) || '—'}… 📋
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      {roleLocked ? (
                        <span className="text-xs font-black text-gray-700" title="Change a superAdmin's role from the user's admin profile page.">
                          superAdmin
                        </span>
                      ) : (
                        <select value={u.role || ''} disabled={isSelf}
                          title={isSelf ? "You can't change your own role here — ask another admin." : undefined}
                          onChange={e => handleRoleChange(u.id, e.target.value)}
                          className="border border-gray-200 rounded-lg px-2 py-1 text-xs font-bold focus:border-green-500 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed">
                          <option value="" disabled>— no role —</option>
                          <option value="learner">learner</option>
                          <option value="teacher">teacher</option>
                          <option value="admin">admin</option>
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isPremium ? <span className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full text-xs font-black">⭐ {u.subscriptionPlan}</span>
                        : <span className="text-gray-400 text-xs">Free</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-500">{u.grade ? `G${u.grade}` : '—'}</td>
                    <td className="px-4 py-3">
                      {isPremium ? (
                        <Button variant="danger" size="sm" disabled={busy} onClick={() => handleRowRevoke(u)}>
                          {busy ? '…' : 'Revoke'}
                        </Button>
                      ) : (
                        <Button variant="primary" size="sm" disabled={busy} onClick={() => handleRowGrant(u)}>
                          {busy ? '…' : '⭐ Grant'}
                        </Button>
                      )}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title}
        message={pendingConfirm?.message}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        variant={pendingConfirm?.variant || 'danger'}
        loading={confirmBusy}
        onConfirm={async () => {
          // finally: a misbehaving action must never strand the dialog open
          // with a re-enabled Confirm that did nothing.
          setConfirmBusy(true)
          try {
            await pendingConfirm?.action()
          } finally {
            setConfirmBusy(false)
            setPendingConfirm(null)
          }
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  )
}
