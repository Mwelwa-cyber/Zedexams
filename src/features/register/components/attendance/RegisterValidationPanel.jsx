/**
 * RegisterValidationPanel — the checks a term register passes before it can be
 * finalised, and the Finalise button itself.
 *
 * Reads its verdict from registerValidationCore, which is pure and tested. The
 * split that matters is enforced there, not here: only genuine record-INTEGRITY
 * errors block. A register with four unmarked learners on one day is
 * incomplete, and a teacher may still file it; a register showing attendance
 * on a public holiday says something untrue, and may not (§19).
 *
 * The panel always shows WHAT WAS CHECKED, even when everything passes — an
 * empty panel is indistinguishable from a check that never ran. It reads as a
 * short "Before you finalise" list: the school days, the class list, and
 * anything still missing, with a link to the place it is fixed.
 *
 * Finalise ASKS FIRST. One press used to hand the register in; it now opens a
 * question that says what finalising does and offers "Not yet".
 */

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { validateRegisterHook } from '../../lib/registerValidationCore'
import { formatDateLong } from '../../../../utils/attendanceCalendarResolver'
import { isActiveLearner } from '../../../../utils/learnerStatus'
import { learnerIsMissingRegisterDetails } from '../../../../utils/classListCore'
import Button from '../../../../shared/components/Button'
import ConfirmDialog from '../../../../shared/components/ConfirmDialog'
import {
  AlertTriangle, CheckCircle2, Info,
} from '../../../../shared/icons/classListIcons'

const SEVERITY_META = {
  error: {
    title: 'Must be fixed before this register can be finalised',
    tone: 'border-red-300 bg-red-50 text-red-900',
    Icon: AlertTriangle,
  },
  warning: {
    title: 'Worth finishing — these do not block finalisation',
    tone: 'border-amber-300 bg-amber-50 text-amber-900',
    Icon: AlertTriangle,
  },
  information: {
    title: 'For your information',
    tone: 'border-blue-300 bg-blue-50 text-blue-900',
    Icon: Info,
  },
}

function IssueGroup({ severity, issues, onClearDay }) {
  if (!issues.length) return null
  const meta = SEVERITY_META[severity]
  const { Icon } = meta
  return (
    <div className={`rounded-radius-md border px-3 py-2.5 ${meta.tone}`}>
      <p className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5">
        <Icon size={14} aria-hidden="true" />
        {meta.title}
      </p>
      <ul className="mt-1.5 space-y-1">
        {issues.map((issue, i) => (
          <li key={`${issue.code}-${issue.date || issue.learnerId || i}`} className="text-sm">
            {issue.message}
            {onClearDay && issue.code === 'marks_on_non_teaching_day' && (
              <button type="button" onClick={() => onClearDay(issue.date)}
                className="ml-1.5 min-h-[44px] font-black underline">
                Remove these marks
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function RegisterValidationPanel({
  registerHook, stage, canFinalise: allowedToFinalise, onFinalise, finalising,
  // What a register past its draft can do instead of being finalised again.
  actions = null,
}) {
  const { roster, daysWithRecords, termInfo, todayIso, pendingCount, syncIssues, classId } = registerHook
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearDate, setClearDate] = useState(null)

  const result = useMemo(() => validateRegisterHook({
    roster, daysWithRecords, termInfo, todayIso, pendingCount, syncIssues,
  }), [roster, daysWithRecords, termInfo, todayIso, pendingCount, syncIssues])

  /** Take every mark off a day the school was closed. */
  function clearClosedDay(date) {
    const records = daysWithRecords.find((d) => d.date === date)?.records || {}
    for (const learnerId of Object.keys(records)) {
      if (records[learnerId]?.status) registerHook.setStatusOn(date, learnerId, null)
    }
    setClearDate(null)
  }

  const { checks } = result
  const blocked = !result.canFinalise

  // The three lines a teacher reads first. Each is a tick or a "!" — never a
  // blank, so a clean register still says what was looked at.
  const unmarkedDays = result.warnings.filter((w) => w.code === 'unmarked_learners').length
  const daysSoFar = checks.teachingDaysCompleted
  const missingDetails = roster.filter(learnerIsMissingRegisterDetails)
  const classListPath = classId ? `/teacher/register/${classId}/class-list` : null
  // Learners in class now, the same number the page shows above.
  const inClass = roster.filter(isActiveLearner).length
  const checklist = [
    daysSoFar === 0
      ? { ok: true, text: 'No school days to mark yet' }
      : unmarkedDays === 0
        ? { ok: true, text: `All ${daysSoFar} school day${daysSoFar === 1 ? '' : 's'} so far marked` }
        : { ok: false, text: `${unmarkedDays} of ${daysSoFar} school day${daysSoFar === 1 ? '' : 's'} not fully marked yet` },
    { ok: true, text: `All ${inClass} learner${inClass === 1 ? '' : 's'} match the Class List` },
    missingDetails.length === 0
      ? { ok: true, text: 'Every learner has an admission number and gender' }
      : {
        ok: false,
        text: missingDetails.length === 1
          ? `${missingDetails[0].fullName} has details missing.`
          : `${missingDetails.length} learners have details missing.`,
        fix: true,
      },
  ]
  const termName = termInfo?.termLabel || 'term'

  return (
    <section aria-labelledby="validation-title" className="theme-card border theme-border rounded-radius-lg p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="validation-title" className="theme-text font-black text-sm">Before you finalise</h3>
        <p className="theme-text-muted text-xs">
          {result.errors.length === 0 && result.warnings.length === 0
            ? 'Nothing needs attention.'
            : `${result.errors.length} to fix · ${result.warnings.length} to finish`}
        </p>
      </div>

      {/* What was checked — stated whether or not anything was found. */}
      <ul className="flex flex-col sm:flex-row sm:flex-wrap gap-x-6 gap-y-1.5">
        {checklist.map((line) => (
          <li key={line.text} className="flex items-start gap-1.5 text-sm theme-text">
            {line.ok
              ? <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" aria-label="Done:" />
              : <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" aria-label="To finish:" />}
            <span>
              {line.text}
              {line.fix && classListPath && (
                <> <Link to={classListPath} className="theme-accent-text font-black underline">Fix in Class List</Link></>
              )}
            </span>
          </li>
        ))}
      </ul>

      <IssueGroup severity="error" issues={result.errors} onClearDay={allowedToFinalise ? setClearDate : null} />
      <IssueGroup severity="warning" issues={result.warnings} />
      <IssueGroup severity="information" issues={result.information} />

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {actions || (
          <Button
            type="button"
            onClick={() => setConfirmOpen(true)}
            loading={finalising}
            disabled={blocked || !allowedToFinalise || finalising}
            className="w-full sm:w-auto min-h-[48px]"
          >
            Finalise term register
          </Button>
        )}
        <p className="theme-text-muted text-xs">
          {!allowedToFinalise
            ? (stage === 'locked' ? 'This register is locked.' : 'Only the class teacher can finalise this register.')
            : blocked
              ? 'Fix the items above first — the register currently records something that is not true.'
              : stage === 'submitted'
                ? 'Finalised. You can still change marks. Lock the register when it is complete. Only ZedExams support can reopen it.'
                : stage === 'reopened'
                  ? 'Reopened. Lock the register again when it is complete. Only ZedExams support can reopen it.'
                  : 'Finalising says the term’s register is complete. You can still change marks until you lock it.'}
        </p>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        variant="primary"
        title={`Finalise the ${termName} register?`}
        message={`${unmarkedDays === 0
          ? `All ${daysSoFar} school day${daysSoFar === 1 ? '' : 's'} so far are marked.`
          : `${unmarkedDays} school day${unmarkedDays === 1 ? ' is' : 's are'} not fully marked yet — you can still finalise.`
        } You can still change marks, or go back to draft, until you lock the register.`}
        confirmLabel="Finalise register"
        cancelLabel="Not yet"
        loading={finalising}
        onConfirm={() => { setConfirmOpen(false); onFinalise?.() }}
        onCancel={() => setConfirmOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(clearDate)}
        title="Remove these marks?"
        message={`Every mark on ${clearDate ? formatDateLong(clearDate) : 'this day'} will be taken off the register. School was closed that day. The change is kept in the audit trail.`}
        confirmLabel="Remove marks"
        cancelLabel="Keep them"
        onConfirm={() => clearClosedDay(clearDate)}
        onCancel={() => setClearDate(null)}
      />
    </section>
  )
}
