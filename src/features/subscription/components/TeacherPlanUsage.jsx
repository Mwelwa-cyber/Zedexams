import { useAuth } from '../../../contexts/AuthContext'
import { FEATURE_LABELS, TOOL_TO_FEATURE, useTeacherUsage } from '../../../hooks/useTeacherUsage'
import { openFeatureKeys } from '../../../services/entitlements/openTeacherTools'
import { capitalizeFirst } from '../../../engines/payment-engine/featureWords'
import { STARTER_NAME, STARTER_PAPERS } from '../../../engines/payment-engine/teacherPlans'
import { allGiftsLeft, giftListText } from '../../../engines/payment-engine/teacherGifts'
import { formatResetClock } from '../../../utils/usageReset'

// "1 January": the monthly counts are kept by UTC month, like the server's.
function nextMonthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

function usageText(data, feature) {
  const cap = Number(data.caps?.[feature] || 0)
  const used = Number(data.used?.[feature] || 0)
  if (cap <= 0) return used > 0 ? `${used} made` : 'Not on this plan'
  // Max shows no limit, like the line above each studio.
  if (data.plan === 'max') return `${used} made`
  // More than the limit is possible: made earlier this month on a bigger plan.
  return used > cap ? `${used} made, limit ${cap}` : `${used} of ${cap}`
}

/**
 * What the teacher has made with AI this month against the plan's limits, on
 * the subscription page. The same live counts as the line above each studio. On
 * the Free starter it is what they have made of its papers, with no month or day.
 */
export default function TeacherPlanUsage() {
  const { currentUser, userProfile } = useAuth()
  const { loading, data, error } = useTeacherUsage(currentUser?.uid)
  const starter = Boolean(data?.total)
  const gifts = allGiftsLeft(userProfile)
  const features = starter
    ? Object.keys(STARTER_PAPERS).map((tool) => TOOL_TO_FEATURE[tool])
    : openFeatureKeys(TOOL_TO_FEATURE)

  return (
    <section className="zx-card rounded-3xl border theme-border theme-card p-5 shadow-sm" aria-labelledby="plan-usage-title">
      <h2 id="plan-usage-title" className="text-base font-black theme-text">
        {starter ? `Made from your ${STARTER_NAME}` : 'Made with AI this month'}
      </h2>
      {loading && <p className="mt-2 text-sm font-bold theme-text-muted" role="status">Loading your counts…</p>}
      {!loading && (error || !data) && (
        <p className="mt-2 text-sm font-bold theme-text-muted" role="status">
          We could not load your counts. Check your connection and open this page again.
        </p>
      )}
      {!loading && data && (
        <>
          <dl className="mt-2">
            {features.map((feature) => (
              <div key={feature} className="flex items-baseline justify-between gap-3 border-t theme-border py-2 text-sm">
                <dt className="font-bold theme-text">
                  {capitalizeFirst(FEATURE_LABELS[feature])}
                </dt>
                <dd className="shrink-0 font-black theme-text">{usageText(data, feature)}</dd>
              </div>
            ))}
            {data.daily > 0 && (
              <div className="flex items-baseline justify-between gap-3 border-t theme-border py-2 text-sm">
                <dt className="font-bold theme-text">All studios, today</dt>
                <dd className="shrink-0 font-black theme-text">{data.today} of {data.daily}</dd>
              </div>
            )}
          </dl>
          <p className="mt-1 text-xs font-bold theme-text-muted">
            {starter
              ? 'These are counted once. After that, Teacher Pro gives you more every month.'
              : data.plan === 'free'
                ? 'Making something new with AI needs a plan. Everything you made stays yours.'
                : `Monthly counts start again on ${nextMonthStart()}. The next day starts at ${formatResetClock()}.`}
          </p>
          {gifts.length > 0 && (
            <p className="mt-1 text-xs font-bold theme-text">
              Your gift from ZedExams: {giftListText(gifts)}, used after your plan's own.
            </p>
          )}
          {data.credits > 0 && (
            <p className="mt-1 text-xs font-bold theme-text">
              You also have {data.credits} extra document{data.credits === 1 ? '' : 's'} ready.
            </p>
          )}
        </>
      )}
    </section>
  )
}
