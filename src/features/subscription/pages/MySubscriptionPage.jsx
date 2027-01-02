import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscriptionReminder } from '../../../hooks/useSubscriptionReminder'
import { renewsByItself, upgradePortal, SUB_STATUS } from '../../../engines/payment-engine/subscriptionStatus'
import { isNativePlatform } from '../../../utils/runtime'
import NativePlanTools from '../components/NativePlanTools'
import UpgradeModal from '../components/UpgradeModal'
import TeacherTrialOfferCard from '../components/TeacherTrialOfferCard'
import TeacherPlanUsage from '../components/TeacherPlanUsage'
import {
  DAILY_LIMITS,
  PLAN_LIMITS,
  STARTER_DOWNLOAD_DAYS,
  STARTER_KIND,
  STARTER_NAME,
  isOnStarter,
  normalizeTeacherPlan,
  starterPapersText,
} from '../../../engines/payment-engine/teacherPlans'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import { ArrowLeft, CheckCircleIcon, Lock, Sparkles, ShieldCheck, TrendingUp } from '../../../shared/components/icons'

const STATUS_META = {
  [SUB_STATUS.PRO]:     { label: 'Pro',     tone: 'bg-green-100 text-green-700',  emoji: '⭐', teacherEmoji: '🎓' },
  [SUB_STATUS.TRIAL]:   { label: 'Trial',   tone: 'bg-blue-100 text-blue-700',    emoji: '🎁' },
  [SUB_STATUS.EXPIRED]: { label: 'Expired', tone: 'bg-red-100 text-red-700',      emoji: '⏳' },
  [SUB_STATUS.FREE]:    { label: 'Free',    tone: 'bg-amber-100 text-amber-800',  emoji: '✨', teacherEmoji: '📄' },
}

function formatDate(value) {
  if (!value) return null
  const d = typeof value?.toDate === 'function' ? value.toDate() : new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
}

// What Max adds on top of teacher Pro, from the plan limits.
const MAX_UPGRADE_PERKS = [
  `Up to ${PLAN_LIMITS.max.scheme_of_work} schemes of work a month (Pro: ${PLAN_LIMITS.pro.scheme_of_work})`,
  `Up to ${PLAN_LIMITS.max.assessment} assessment papers a month (Pro: ${PLAN_LIMITS.pro.assessment})`,
  `Up to ${DAILY_LIMITS.max} made with AI a day (Pro: ${DAILY_LIMITS.pro})`,
  'Email support, 24h reply',
]

function daysLeftText(daysLeft) {
  return daysLeft != null ? ` · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : ''
}

/**
 * The facts on a teacher's plan card: only what the account itself says.
 * A teacher plan is one payment, so nothing here may read as a plan that
 * renews by itself unless Google Play really does renew it.
 */
function teacherPlanFacts({ status, isPro, isTrial, expiry, daysLeft, profile }) {
  const date = formatDate(expiry)
  if (isTrial && isOnStarter(profile)) {
    return [
      { label: 'What you can make', value: `${starterPapersText()}, in total.` },
      date
        ? { label: 'Downloads stay open until', value: `${date}${daysLeftText(daysLeft)}` }
        : { label: 'Downloads', value: `Open until ${STARTER_DOWNLOAD_DAYS} days after your last free paper.` },
      { label: 'After that', value: 'Your work stays in My Library. To make more, pick a plan.' },
    ]
  }
  if (isTrial) {
    return [
      { label: 'Free trial ends on', value: date ? `${date}${daysLeftText(daysLeft)}` : 'Not known' },
      { label: 'After that', value: 'You go back to the Free plan. Nothing is charged.' },
    ]
  }
  if (isPro) {
    const facts = [{ label: 'Ends on', value: date ? `${date}${daysLeftText(daysLeft)}` : 'No end date' }]
    if (date) {
      facts.push(renewsByItself(profile)
        ? { label: 'Renewal', value: 'Google Play renews it for you.' }
        : { label: 'Renewal', value: 'One payment. It does not renew by itself.' })
    }
    return facts
  }
  if (status === SUB_STATUS.EXPIRED) {
    return [
      { label: `Your ${endedPlanName(profile)} plan ended on`, value: date || 'Not known' },
      { label: 'Your saved work', value: 'It is safe in My Library.' },
    ]
  }
  const trialEnd = normalizeTeacherPlan(profile?.teacherPlan) === 'trial' ? formatDate(profile?.teacherTrialEndsAt) : null
  if (!trialEnd) return []
  return [{
    label: profile?.teacherTrialKind === STARTER_KIND ? `Your ${STARTER_NAME} ended on` : 'Your free trial ended on',
    value: trialEnd,
  }]
}

function endedPlanName(profile) {
  return normalizeTeacherPlan(profile?.teacherPlan) === 'max' ? 'Max' : 'Pro'
}

const TIER_PLAN_IDS = {
  pro: ['pro_monthly', 'pro_yearly'],
  max: ['max_monthly', 'max_yearly'],
}

const PlayButton = (props) => <div className="mt-4"><Button variant="secondary" size="lg" {...props} /></div>

/**
 * My Subscription — every user's home for their plan, benefits, payment status,
 * and the upgrade/renew button. Audience-aware: learners and teachers see their
 * own Pro benefits and check out against the right plan portal.
 *
 * Rendered two ways. Teachers reach it at /teacher/subscription INSIDE
 * TeacherLayout (`inShell`), where the sidebar is the way back and the page
 * owns only its content — so it drops the "Back" link and the full-height
 * page background the shell already provides, and takes the same header
 * treatment as the Settings pages. Learners and admins keep the standalone
 * /my-subscription page, which has no surrounding chrome and therefore still
 * needs its own way back.
 */
export default function MySubscriptionPage({ inShell = false }) {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  const {
    status, audience, isPro, isTrial, planType, planLabel, benefits, expiry, daysLeft,
  } = useSubscriptionReminder()
  // A plan chosen on /pricing travels in the navigation state and opens the
  // checkout on that plan, rather than on the default one.
  const routeState = useLocation().state
  const [showUpgrade, setShowUpgrade] = useState(Boolean(routeState?.planId))
  const [showMaxUpgrade, setShowMaxUpgrade] = useState(false)
  const [showRenew, setShowRenew] = useState(false)

  const meta = STATUS_META[status] || STATUS_META[SUB_STATUS.FREE]
  const hasAccess = isPro || isTrial
  // Show the REAL tier the user pays for — "Max" must not display as "Pro"
  // just because both resolve to an active (PRO) status. planLabel already
  // resolves to 'Max'/'Pro'/'Trial'/'Expired'/'Free'; STATUS_META only drives
  // the colour + icon. Max gets its own badge emoji.
  // A teacher whose plan ended is on Free now; the badge says what ended.
  const endedTeacher = audience === 'teacher' && status === SUB_STATUS.EXPIRED
  const displayLabel = endedTeacher ? 'Free' : planLabel || meta.label
  const badgeLabel = endedTeacher ? `${endedPlanName(userProfile)} ended` : displayLabel
  const displayEmoji = isPro && planType === 'max' ? '🦅' : (audience === 'teacher' && meta.teacherEmoji) || meta.emoji
  const expiryLabel = formatDate(expiry)
  const portal = upgradePortal(audience)
  const chosenPlanId = portal.planIds?.includes(routeState?.planId) ? routeState.planId : null

  // A teacher on Pro can step up to Max for bigger monthly and daily allowances.
  // (Max users and learners — whose tiers don't ladder this way — never see it.)
  // Not in the Android app: Google Play would charge Max on top of Pro.
  const canUpgradeToMax = audience === 'teacher' && isPro && planType === 'pro' && !isNativePlatform()

  const isTeacherView = audience === 'teacher'
  // A paid teacher plan is one payment, so it can be paid again before it ends;
  // the server adds the new days after the old ones. A Google Play plan is
  // managed in the Play Store instead.
  const renewIds = isTeacherView && isPro && expiry &&
    !isNativePlatform() && userProfile?.subscriptionProvider !== 'google_play' &&
    !renewsByItself(userProfile)
    ? TIER_PLAN_IDS[planType] || null
    : null
  const facts = isTeacherView
    ? teacherPlanFacts({ status, isPro, isTrial, expiry, daysLeft, profile: userProfile })
    : null

  // Payment status line, derived from the same fields the backend writes.
  const paymentStatus = hasAccess
    ? 'Active'
    : status === SUB_STATUS.EXPIRED
      ? 'Your subscription has expired. Renew to continue enjoying premium learning.'
      : 'No active subscription'

  // Both Pro and Max are offered in the modal, so keep the button tier-neutral.
  const ctaLabel = status === SUB_STATUS.EXPIRED ? 'Renew' : 'Upgrade'

  return (
    <div className={inShell ? '' : 'min-h-screen theme-bg'}>
      <SeoHelmet
        title="My Subscription"
        path={inShell ? '/teacher/subscription' : '/my-subscription'}
        noIndex
      />
      <div className={`mx-auto max-w-2xl space-y-5 ${inShell ? '' : 'px-4 py-5'}`}>
        {/* Standalone page only: with no sidebar there is nothing else to
            navigate with. Inside the shell the sidebar IS the way back. */}
        {!inShell && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 bg-transparent px-0 text-sm font-black theme-text-muted shadow-none min-h-0 hover:theme-text"
          >
            <Icon as={ArrowLeft} size="sm" /> Back
          </button>
        )}

        <header className={inShell ? 'space-y-1 mb-1' : 'space-y-1'}>
          {/* Inside the teacher shell the sidebar item says "Subscription",
              so the page it opens says the same. The standalone learner page
              has no sidebar to agree with and keeps its own title. */}
          <h1 className={inShell ? 'studio-display text-3xl font-black theme-text' : 'text-2xl font-black theme-text'}>
            {inShell ? 'Subscription' : 'My Subscription'}
          </h1>
          <p className="text-sm font-bold theme-text-muted">
            {audience === 'teacher'
              ? 'Your plan and what you have made.'
              : 'Your plan and what it opens.'}
          </p>
        </header>

        {/* The Free starter's offer — only while it can be started, and never
            a duplicate of the "Current plan" card below once it is. Always visible
            here regardless of a "Maybe Later" on the dashboard. */}
        {audience === 'teacher' && (
          <TeacherTrialOfferCard dismissible={false} hideActive />
        )}

        {/* Current plan card */}
        <section className="zx-card rounded-3xl border theme-border theme-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-widest theme-text-muted">Current plan</p>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-black theme-text">{displayLabel}</span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-black uppercase ${meta.tone}`}>
                  <span aria-hidden="true">{displayEmoji}</span> {badgeLabel}
                </span>
              </div>
            </div>
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white ${
                hasAccess ? 'bg-green-500' : status === SUB_STATUS.EXPIRED ? 'bg-red-500' : 'bg-amber-500'
              }`}
            >
              <Icon as={hasAccess ? ShieldCheck : Lock} size="lg" strokeWidth={2.1} />
            </div>
          </div>

          {facts ? (
            facts.length > 0 && (
              <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {facts.map((fact) => (
                  <div key={fact.label} className="rounded-2xl theme-bg-subtle px-3 py-2.5">
                    <dt className="text-xs font-black theme-text-muted">{fact.label}</dt>
                    <dd className="mt-0.5 text-sm font-black theme-text">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )
          ) : (
          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl theme-bg-subtle px-3 py-2.5">
              <dt className="text-[11px] font-black uppercase tracking-wide theme-text-muted">Payment status</dt>
              <dd className="mt-0.5 text-sm font-black theme-text">{paymentStatus}</dd>
            </div>
            <div className="rounded-2xl theme-bg-subtle px-3 py-2.5">
              <dt className="text-[11px] font-black uppercase tracking-wide theme-text-muted">
                {hasAccess && expiryLabel ? 'Renews / expires' : 'Access'}
              </dt>
              <dd className="mt-0.5 text-sm font-black theme-text">
                {hasAccess && expiryLabel
                  ? `${expiryLabel}${daysLeft != null ? ` · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : ''}`
                  : hasAccess
                    ? 'Lifetime'
                    : 'Demo / free content only'}
              </dd>
            </div>
          </dl>
          )}

          {!hasAccess && (
            <div className="mt-4">
              <Button variant="primary" size="lg" onClick={() => setShowUpgrade(true)}>
                {ctaLabel}
              </Button>
            </div>
          )}
          {renewIds && (
            <div className="mt-4">
              <Button variant="primary" size="lg" onClick={() => setShowRenew(true)}>
                Renew {displayLabel}
              </Button>
              <p className="mt-2 text-xs font-bold theme-text-muted">
                Pay early if you like. The new days are added after {expiryLabel}.
              </p>
            </div>
          )}
          {hasAccess && status === SUB_STATUS.TRIAL && (
            <div className="mt-4">
              <Button variant="primary" size="lg" onClick={() => setShowUpgrade(true)}>
                Upgrade
              </Button>
            </div>
          )}
          <NativePlanTools profile={userProfile} isPro={isPro} until={expiryLabel} Btn={PlayButton} textClass="mt-3 text-sm font-bold theme-text-muted empty:hidden" />
        </section>

        {isTeacherView && <TeacherPlanUsage />}

        {/* Benefits */}
        <section className="zx-card rounded-3xl border theme-border theme-card p-5 shadow-sm">
          <h2 className="flex items-center gap-1.5 text-base font-black theme-text">
            <Icon as={isTeacherView ? CheckCircleIcon : Sparkles} size="sm" strokeWidth={2.1} className="theme-accent-text" />
            {hasAccess
              ? "What's included in your plan"
              : audience === 'teacher'
                ? 'What Pro and Max add'
                : 'What Premium adds'}
          </h2>
          <ul className="mt-3 space-y-2">
            {benefits.map((b) => (
              <li key={b} className="flex items-start gap-2 text-sm font-bold theme-text">
                <Icon
                  as={hasAccess ? CheckCircleIcon : Lock}
                  size="sm"
                  strokeWidth={2.1}
                  className={`mt-0.5 flex-shrink-0 ${hasAccess ? 'text-green-500' : 'theme-text-muted'}`}
                />
                <span className={hasAccess ? '' : 'theme-text-muted'}>{b}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Pro → Max upsell (teachers on Pro only) */}
        {canUpgradeToMax && (
          <section className="zx-card rounded-3xl border-2 border-blue-300 soft-tint-blue p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-blue-700">Get more from ZedExams</p>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-black theme-text">
                  <span aria-hidden="true">🦅</span> Upgrade to Max
                </h2>
                <p className="mt-1 text-sm font-bold theme-text-muted">
                  You are on Pro. Max lets you make more each month.
                </p>
              </div>
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-blue-500 text-white">
                <Icon as={TrendingUp} size="lg" strokeWidth={2.1} />
              </div>
            </div>
            <ul className="mt-3 space-y-2">
              {MAX_UPGRADE_PERKS.map((perk) => (
                <li key={perk} className="flex items-start gap-2 text-sm font-bold theme-text">
                  <Icon as={CheckCircleIcon} size="sm" strokeWidth={2.1} className="mt-0.5 flex-shrink-0 text-blue-500" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <Button variant="primary" size="lg" onClick={() => setShowMaxUpgrade(true)}>
                Upgrade to Max
              </Button>
            </div>
          </section>
        )}
      </div>

      {showUpgrade && (
        <UpgradeModal
          portal={portal.portal}
          planIds={portal.planIds}
          defaultPlanId={chosenPlanId
            || (userProfile?.subscriptionPlan && userProfile.subscriptionPlan !== 'free'
              ? userProfile.subscriptionPlan
              : portal.defaultPlanId)}
          onClose={() => setShowUpgrade(false)}
        />
      )}

      {showRenew && renewIds && (
        <UpgradeModal
          portal={portal.portal}
          planIds={renewIds}
          defaultPlanId={renewIds.includes(userProfile?.subscriptionPlan) ? userProfile.subscriptionPlan : renewIds[0]}
          onClose={() => setShowRenew(false)}
        />
      )}

      {showMaxUpgrade && (
        <UpgradeModal
          portal="maxUpgrade"
          planIds={['max_monthly', 'max_yearly']}
          defaultPlanId="max_monthly"
          onClose={() => setShowMaxUpgrade(false)}
        />
      )}
    </div>
  )
}
