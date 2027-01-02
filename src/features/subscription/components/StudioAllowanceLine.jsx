import { useAuth } from '../../../contexts/AuthContext'
import { useTeacherUsage, TOOL_TO_FEATURE, FEATURE_LABELS } from '../../../hooks/useTeacherUsage'
import { formatResetClock } from '../../../utils/usageReset'
import { describeStudioAllowance } from '../lib/studioAllowance'

// StudioAllowanceLine — a slim, always-visible line above a generator studio:
// "Pro plan · Today: 3 of 10 generations (starts again at 02:00) · Schemes
// of work this month: 4 of 6". It updates live (useTeacherUsage listens to
// the meter doc), so the count moves right after each generation.
//
// Mounted by StudioGate for every metered studio. Renders nothing while the
// meter loads, for admins, and for studios outside the plan catalogue. The Free
// starter has no daily part; a Free teacher reads that making one needs a plan.

export default function StudioAllowanceLine({ tool, className = '' }) {
  const { currentUser } = useAuth()
  const { data } = useTeacherUsage(currentUser?.uid)
  const feature = tool ? TOOL_TO_FEATURE[tool] : null
  const line = describeStudioAllowance(data, {
    feature,
    label: FEATURE_LABELS[feature],
    resetClock: formatResetClock(),
  })
  if (!line) return null

  const full = line.dailyFull || line.monthFull
  return (
    <p
      data-testid="studio-allowance"
      className={`mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${
        full ? 'text-amber-800' : 'text-gray-600'
      } ${className}`}
    >
      <span className="font-bold text-slate-800">{line.planLabel}</span>
      {line.dailyText && (
        <>
          <span aria-hidden="true">·</span>
          <span className={line.dailyFull ? 'font-bold' : ''}>{line.dailyText}</span>
        </>
      )}
      <span aria-hidden="true">·</span>
      <span className={line.monthFull ? 'font-bold' : ''}>{line.monthText}</span>
      {line.giftText && (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-emerald-700">{line.giftText}</span>
        </>
      )}
      {line.creditText && (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-emerald-700">{line.creditText}</span>
        </>
      )}
    </p>
  )
}
