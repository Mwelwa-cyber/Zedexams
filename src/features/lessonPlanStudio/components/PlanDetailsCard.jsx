import { DURATION_OPTIONS } from '../lib/lessonLengths.js'

/**
 * PlanDetailsCard — the lines at the top of the printed plan (teacher, school,
 * class, date, time, length, boys and girls), edited where the plan is edited.
 *
 * They are the plan's own details, not the form's: changing them changes this
 * plan only and never what the next one starts from.
 *
 * @param {{ details: object, onChange: (patch: object) => void }} props
 */
const LABEL = 'mb-1 block text-[13px] font-bold text-[#7a6d5d]'
const INPUT =
  'h-11 w-full min-w-0 rounded-lg border border-[#d9cfc3] bg-[#fbf9f5] px-3 text-[14px] text-[#3d3530] ' +
  'focus:outline-none focus:ring-2 focus:ring-blue-400/60 focus:border-blue-400'

function Field({ id, label, wide = false, children }) {
  return (
    <div className={wide ? 'col-span-2' : 'col-span-1'}>
      <label htmlFor={id} className={LABEL}>{label}</label>
      {children}
    </div>
  )
}

export function PlanDetailsCard({ details = {}, onChange }) {
  const text = (id, key, value, patch = (v) => ({ [key]: v }), props = {}) => (
    <input
      id={id}
      type="text"
      value={value ?? ''}
      onChange={(e) => onChange(patch(e.target.value))}
      className={INPUT}
      {...props}
    />
  )
  const count = (id, key) => text(
    id, key, details[key], (v) => ({ [key]: v.replace(/\D/g, '').slice(0, 3) }), { inputMode: 'numeric' },
  )
  const duration = String(details.duration || '40')
  const lengths = DURATION_OPTIONS.map((o) => o.value)

  return (
    <section aria-label="Lesson details" className="mb-3 rounded-xl border border-[#e5ddd0] bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-[15px] font-extrabold text-[#3d3530]">Lesson details</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field id="pd-teacher" label="Teacher" wide>
          {text('pd-teacher', 'teacherName', details.teacherName || details.teacher, (v) => ({
            teacherName: v,
            // Older plans keep the name here; it must not come back when cleared.
            ...(details.teacher ? { teacher: '' } : {}),
          }))}
        </Field>
        <Field id="pd-school" label="School" wide>{text('pd-school', 'school', details.school)}</Field>
        <Field id="pd-class" label="Class">
          {text('pd-class', 'klass', details.klass ?? details.grade, undefined, { placeholder: details.grade || 'Grade 5A' })}
        </Field>
        <Field id="pd-date" label="Date">
          <input
            id="pd-date"
            type="date"
            value={/^\d{4}-\d{2}-\d{2}$/.test(details.date || '') ? details.date : ''}
            onChange={(e) => onChange({ date: e.target.value })}
            className={INPUT}
          />
        </Field>
        <Field id="pd-time" label="Time">
          <input
            id="pd-time"
            type="time"
            value={/^\d{2}:\d{2}$/.test(details.time || '') ? details.time : ''}
            onChange={(e) => onChange({ time: e.target.value })}
            className={INPUT}
          />
        </Field>
        <Field id="pd-length" label="Length">
          <select
            id="pd-length"
            value={duration}
            onChange={(e) => onChange({ duration: e.target.value })}
            className={INPUT}
          >
            {!lengths.includes(duration) && <option value={duration}>{duration} minutes</option>}
            {lengths.map((v) => <option key={v} value={v}>{v} minutes</option>)}
          </select>
        </Field>
        <Field id="pd-boys" label="Boys">{count('pd-boys', 'boys')}</Field>
        <Field id="pd-girls" label="Girls">{count('pd-girls', 'girls')}</Field>
      </div>
    </section>
  )
}
