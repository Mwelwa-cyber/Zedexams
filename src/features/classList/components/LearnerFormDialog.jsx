/**
 * LearnerFormDialog — add one learner, edit one learner, or record that a
 * learner has left.
 *
 * Three modes because they are three different conversations, not three
 * variations of one form:
 *
 *   add    — the facts the school records when it admits a child (§18).
 *   edit   — correcting what is already recorded.
 *   leave  — transferring or withdrawing a learner. This is NOT a delete, and
 *            the dialog says so: past attendance is kept, dates after the
 *            leaving date show N/A, and the learner stays on every register
 *            they were on. There is no delete for a learner with history.
 *
 * Adding asks for three things up front — name, gender, admission date —
 * because those are what a teacher has in their head when a child walks in.
 * Admission number, date of birth, parent phone and previous school are one
 * tap away under "More details", and "Save and add another" keeps the form
 * open for the next child, so a new class can be typed in one sitting.
 *
 * A bottom sheet below 640px and a centred card above it, via ResponsiveModal.
 * On a phone the sheet sits above the site's bottom bar, which stays in view.
 */

import { useEffect, useRef, useState } from 'react'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import Button from '../../../shared/components/Button'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import { selectableLearnerStatuses, learnerStatusMeta } from '../../../utils/learnerStatus'
import { formatDateLong, isValidIsoDate, localTodayIso } from '../../../utils/attendanceCalendarResolver'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp } from '../../../shared/icons/classListIcons'

/**
 * Gender as three words a teacher says, plus "Not recorded" for when the page
 * in front of them does not say. Stored values are unchanged: 'F', 'M', 'other'
 * and null.
 */
const GENDER_CHOICES = [
  { value: 'F', label: 'Girl' },
  { value: 'M', label: 'Boy' },
  { value: 'other', label: 'Other' },
  { value: '', label: 'Not recorded' },
]

// A chosen chip is tinted, not filled: the one filled button in the pop-up is
// the one that saves.
const CHIP_ON = 'theme-accent-bg theme-accent-text border-current'
const CHIP_OFF = 'theme-card theme-border theme-text'

/** The fields tucked under "More details". */
const MORE_FIELDS = ['admissionNumber', 'dateOfBirth', 'parentPhone', 'previousSchool']

const LEAVING_REASONS = [
  'Transferred to another school',
  'Transferred to another class',
  'Withdrawn by parent or guardian',
  'Completed this level',
  'Other',
]

const EMPTY = {
  fullName: '',
  admissionNumber: '',
  gender: '',
  parentPhone: '',
  admissionDate: '',
  dateOfBirth: '',
  previousSchool: '',
  status: 'active',
  leftClassOn: '',
  leavingReason: '',
  destinationSchool: '',
  learnerNumber: '',
}

function toForm(learner) {
  if (!learner) return EMPTY
  return {
    ...EMPTY,
    fullName: learner.fullName || '',
    admissionNumber: learner.admissionNumber || '',
    gender: learner.gender || '',
    parentPhone: learner.parentPhone || '',
    admissionDate: learner.admissionDate || learner.joinedClassOn || '',
    dateOfBirth: learner.dateOfBirth || '',
    previousSchool: learner.previousSchool || '',
    status: learner.status || 'active',
    leftClassOn: learner.leftClassOn || '',
    leavingReason: learner.leavingReason || '',
    destinationSchool: learner.destinationSchool || '',
    learnerNumber: learner.learnerNumber || '',
  }
}

export default function LearnerFormDialog({
  mode = 'add',
  learner = null,
  className = '',
  isAdmin = false,
  saving = false,
  // First day of the class's current term (YYYY-MM-DD), when it is known.
  // Offered as a one-tap admission date; never filled in unasked.
  termStartDate = null,
  onSave,
  onClose,
}) {
  const isMobile = useIsMobile()
  const [form, setForm] = useState(() => toForm(learner))
  const [error, setError] = useState('')
  // Open straight away when there is already something in there to see.
  const [showMore, setShowMore] = useState(() => MORE_FIELDS.some((k) => toForm(learner)[k]))
  const [justAdded, setJustAdded] = useState([])
  const [busy, setBusy] = useState(null) // null | 'save' | 'another'
  const firstFieldRef = useRef(null)

  useEffect(() => {
    const next = toForm(learner)
    setForm(next)
    setShowMore(MORE_FIELDS.some((k) => next[k]))
  }, [learner])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const leaving = mode === 'leave'
  const adding = mode === 'add'
  const today = localTodayIso()
  const termStart = isValidIsoDate(termStartDate) ? termStartDate : null

  async function submit(e, { addAnother = false } = {}) {
    e?.preventDefault?.()
    if (!leaving && !form.fullName.trim()) {
      setError('Enter the learner’s full name.')
      return
    }
    if (leaving && !form.leftClassOn) {
      setError('Enter the date the learner left, so the register knows which days to mark as not applicable.')
      return
    }
    // An Active learner's old leaving date is cleared on save, so it cannot
    // stand in the way of the date they came back.
    const hasLeft = leaving || form.status !== 'active'
    if (hasLeft && form.admissionDate && form.leftClassOn && form.leftClassOn < form.admissionDate) {
      setError('The leaving date cannot be before the admission date.')
      return
    }
    setError('')
    const patch = leaving
      ? {
        status: form.status === 'active' ? 'transferred' : form.status,
        leftClassOn: form.leftClassOn,
        leavingReason: form.leavingReason || null,
        destinationSchool: form.destinationSchool.trim() || null,
      }
      : {
        fullName: form.fullName.trim(),
        admissionNumber: form.admissionNumber.trim().toUpperCase() || null,
        gender: form.gender || null,
        parentPhone: form.parentPhone.trim() || null,
        admissionDate: form.admissionDate || null,
        joinedClassOn: form.admissionDate || null,
        dateOfBirth: form.dateOfBirth || null,
        previousSchool: form.previousSchool.trim() || null,
        status: form.status,
        learnerNumber: form.learnerNumber.trim(),
        // A record a teacher has just typed or corrected by hand is, by
        // definition, confirmed.
        needsReview: false,
        reviewReasons: [],
      }
    setBusy(addAnother ? 'another' : 'save')
    let result
    try {
      result = await onSave(patch, { addAnother })
    } finally {
      setBusy(null)
    }
    // The caller keeps this dialog mounted only when the save worked and it
    // is staying open for the next learner. Clear the child-specific fields
    // and keep the admission date: a class typed in one sitting shares it.
    if (addAnother && result?.keepOpen) {
      setJustAdded((names) => [...names, patch.fullName])
      setForm((f) => ({ ...EMPTY, admissionDate: f.admissionDate }))
      setShowMore(false)
      firstFieldRef.current?.focus()
    }
  }

  const labelCls = 'block text-sm font-bold theme-text mb-1.5'
  const inputCls = 'w-full rounded-radius-md border theme-border theme-card theme-text px-3.5 py-2.5 text-base sm:text-sm min-h-[48px]'
  const hintCls = 'theme-text-muted text-xs mt-1.5'
  const title = leaving
    ? `Record that ${learner?.fullName || 'this learner'} has left`
    : mode === 'edit' ? 'Edit learner' : 'Add a learner'
  const primaryLabel = leaving ? 'Record departure' : mode === 'edit' ? 'Save changes' : 'Add learner'
  const subtitle = adding
    ? [className, 'They will show on the Class Register too.'].filter(Boolean).join(' · ')
    : className

  const primary = (
    <Button type="submit" form="learner-form" loading={saving && busy !== 'another'} disabled={saving}
      className={isMobile ? 'w-full justify-center min-h-[52px] text-base' : ''}>
      {primaryLabel}
    </Button>
  )
  const another = adding && (
    <Button type="button" variant="secondary" loading={saving && busy === 'another'} disabled={saving}
      onClick={(e) => submit(e, { addAnother: true })}
      className={isMobile ? 'w-full justify-center min-h-[48px]' : ''}>
      Save and add another
    </Button>
  )

  return (
    <ResponsiveModal onClose={onClose} labelledBy="learner-form-title" initialFocusRef={firstFieldRef} aboveDock wide
      footer={isMobile ? (
        <div className="flex flex-col gap-2">
          {primary}
          {another}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <span className="flex-1" />
          {another}
          {primary}
        </div>
      )}
    >
      <div className="px-5 pt-5 pb-5 sm:px-6 sm:pt-6">
      <h2 id="learner-form-title" className="theme-text font-display font-black text-xl pr-10">{title}</h2>
      {subtitle && <p className="theme-text-muted text-sm mt-1">{subtitle}</p>}

      {justAdded.length > 0 && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-radius-md border border-emerald-300 bg-emerald-50 text-emerald-800 text-sm font-bold px-3 py-2.5">
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {justAdded[justAdded.length - 1]} added.
            {justAdded.length > 1 ? ` ${justAdded.length} learners added so far.` : ''}
          </span>
        </p>
      )}

      <form id="learner-form" onSubmit={submit} className="space-y-5 mt-5">
        {error && (
          <p role="alert" className="rounded-radius-md border border-red-300 bg-red-50 text-red-800 text-sm font-bold px-3 py-2.5">
            {error}
          </p>
        )}

        {leaving ? (
          <>
            <div className="rounded-radius-md border border-amber-300 bg-amber-50 px-3 py-2.5 flex gap-2">
              <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-amber-900 text-xs">
                This learner stays on every register they were marked on. Days after the leaving
                date show <span className="font-black">Not applicable</span>, and no attendance
                already recorded is removed.
              </p>
            </div>
            <div>
              <label className={labelCls} htmlFor="leftClassOn">Leaving date</label>
              <input ref={firstFieldRef} id="leftClassOn" type="date" className={inputCls}
                value={form.leftClassOn} onChange={set('leftClassOn')} required />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" className={inputCls} value={form.status === 'active' ? 'transferred' : form.status}
                onChange={set('status')}>
                {selectableLearnerStatuses({ isAdmin })
                  .filter((s) => s.value !== 'active')
                  .map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <p className={hintCls}>
                {learnerStatusMeta(form.status === 'active' ? 'transferred' : form.status).description}
              </p>
            </div>
            <div>
              <label className={labelCls} htmlFor="leavingReason">Reason</label>
              <select id="leavingReason" className={inputCls} value={form.leavingReason} onChange={set('leavingReason')}>
                <option value="">Not recorded</option>
                {LEAVING_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="destinationSchool">Destination school (optional)</label>
              <input id="destinationSchool" className={inputCls} value={form.destinationSchool}
                onChange={set('destinationSchool')} maxLength={200} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className={labelCls} htmlFor="fullName">
                Full name <span className="theme-accent-text" aria-hidden="true">*</span>
              </label>
              <input ref={firstFieldRef} id="fullName" className={inputCls} value={form.fullName}
                onChange={set('fullName')} maxLength={120} required autoComplete="off"
                placeholder="e.g. Chanda Mulenga" />
            </div>

            <div>
              <span className={labelCls} id="gender-label">Gender</span>
              <div role="group" aria-labelledby="gender-label" className="flex flex-wrap gap-2">
                {GENDER_CHOICES.map((g) => {
                  const on = form.gender === g.value
                  return (
                    <button key={g.label} type="button" aria-pressed={on}
                      onClick={() => setForm((f) => ({ ...f, gender: g.value }))}
                      className={`min-h-[48px] px-4 rounded-radius-md border text-sm font-bold ${
                        on ? CHIP_ON : CHIP_OFF
                      }`}>
                      {g.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className={labelCls} htmlFor="admissionDate">Admission date</label>
              <input id="admissionDate" type="date" className={inputCls} value={form.admissionDate}
                onChange={set('admissionDate')} />
              {adding && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {termStart && (
                    <button type="button" aria-pressed={form.admissionDate === termStart}
                      onClick={() => setForm((f) => ({ ...f, admissionDate: termStart }))}
                      className={`min-h-[40px] px-3 rounded-radius-pill border text-xs font-bold ${
                        form.admissionDate === termStart ? CHIP_ON : CHIP_OFF
                      }`}>
                      First day of term · {formatDateLong(termStart)}
                    </button>
                  )}
                  <button type="button" aria-pressed={form.admissionDate === today}
                    onClick={() => setForm((f) => ({ ...f, admissionDate: today }))}
                    className={`min-h-[40px] px-3 rounded-radius-pill border text-xs font-bold ${
                      form.admissionDate === today ? CHIP_ON : CHIP_OFF
                    }`}>
                    Today
                  </button>
                </div>
              )}
              <p className={hintCls}>
                Days before this date show as N/A on the register. Leave it blank if they were
                here from the first day.
              </p>
            </div>

            {mode === 'edit' && (
              <div>
                <label className={labelCls} htmlFor="status">Status</label>
                <select id="status" className={inputCls} value={form.status} onChange={set('status')}>
                  {selectableLearnerStatuses({ isAdmin }).map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <p className={hintCls}>{learnerStatusMeta(form.status).description}</p>
              </div>
            )}

            <div className="border-t theme-border pt-1">
              <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}
                aria-controls="learner-more-details"
                className="w-full flex items-center gap-2 min-h-[48px] text-left">
                <span className="theme-text text-sm font-bold flex-1">More details (optional)</span>
                <span className="theme-text-muted text-xs">4 fields</span>
                {showMore
                  ? <ChevronUp size={18} className="theme-text-muted" aria-hidden="true" />
                  : <ChevronDown size={18} className="theme-text-muted" aria-hidden="true" />}
              </button>
              {showMore && (
                <div id="learner-more-details" className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5 pt-3 pb-1">
                  <div>
                    <label className={labelCls} htmlFor="admissionNumber">Admission number</label>
                    <input id="admissionNumber" className={inputCls} value={form.admissionNumber}
                      onChange={set('admissionNumber')} placeholder="ADM-001" maxLength={40} autoComplete="off" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="dateOfBirth">Date of birth</label>
                    <input id="dateOfBirth" type="date" className={inputCls} value={form.dateOfBirth}
                      onChange={set('dateOfBirth')} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="parentPhone">Parent or guardian phone</label>
                    <input id="parentPhone" type="tel" inputMode="tel" className={inputCls} value={form.parentPhone}
                      onChange={set('parentPhone')} placeholder="0977 123 456" maxLength={40} autoComplete="off" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="previousSchool">Previous school</label>
                    <input id="previousSchool" className={inputCls} value={form.previousSchool}
                      onChange={set('previousSchool')} placeholder="Leave blank if new" maxLength={200} autoComplete="off" />
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </form>
      </div>
    </ResponsiveModal>
  )
}
