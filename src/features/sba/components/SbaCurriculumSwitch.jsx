/**
 * Switch between the two SBA instruments. The curricula are deliberately kept
 * apart — different grades, task schedules and mark rules — so the teacher
 * picks one explicitly and everything below it follows.
 */

import { SBA_CURRICULA } from '../../../config/sbaCurriculum'

export default function SbaCurriculumSwitch({ curriculum, onChange, autoOld = false, disabled = false }) {
  const current = SBA_CURRICULA.find((c) => c.value === curriculum) || SBA_CURRICULA[0]
  return (
    <section aria-label="SBA curriculum" className="studio-card p-3 sm:p-4 mb-4">
      <div role="radiogroup" aria-label="Curriculum" className="flex flex-wrap gap-2">
        {SBA_CURRICULA.map((c) => {
          const active = c.value === curriculum
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(c.value)}
              className="min-h-[44px] rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-60 disabled:cursor-not-allowed"
              style={{
                background: active ? 'var(--zt-banner-bg)' : 'var(--zt-card)',
                borderColor: active ? 'var(--zt-accent)' : 'var(--zt-line)',
                color: 'var(--zt-text)',
              }}
            >
              {c.label}
            </button>
          )
        })}
      </div>
      <p className="text-xs mt-2" style={{ color: 'var(--zt-text-muted)' }}>{current.blurb}</p>
      {disabled && (
        <p className="text-xs mt-1 font-bold" style={{ color: 'var(--zt-text-muted)' }} role="status">
          Saving to your library — you can switch in a moment.
        </p>
      )}
      {autoOld && (
        <p className="text-xs mt-1 font-bold text-amber-800" role="status">
          Showing the old curriculum because you have earlier SBA work here. Choose “New curriculum” above to work in the 2026 Grades 4–5 SBA.
        </p>
      )}
    </section>
  )
}
