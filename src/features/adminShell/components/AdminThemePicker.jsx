import { useRef } from 'react'
import { TEACHER_THEMES } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue, writeTeacherTheme } from '../../../contexts/teacherThemeStore'

/**
 * The workspace-theme picker for the admin shell: Terracotta, Miombo Green,
 * Copperbelt and Night — the SAME four themes, the same store and the same
 * saved choice as the teacher side. Picking one here changes it there too,
 * because there is one value (`contexts/teacherThemeStore`), not an admin copy.
 *
 * Each swatch carries its own `data-theme`, so it is painted from that theme's
 * real tokens (see `.adm-theme-swatch` in adminShell.css) — no colours are
 * repeated in this file.
 *
 * A radiogroup with a roving tabindex, like the teacher settings picker: one
 * tab stop, arrows move AND select, and the choice applies at once.
 */
export default function AdminThemePicker({ onDark = false, showLabel = false, named = false }) {
  const theme = useTeacherThemeValue()
  const refs = useRef([])
  const checkedIdx = Math.max(0, TEACHER_THEMES.findIndex((t) => t.id === theme))

  const onKeyDown = (e, idx) => {
    let next = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % TEACHER_THEMES.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + TEACHER_THEMES.length) % TEACHER_THEMES.length
    if (next == null) return
    e.preventDefault()
    writeTeacherTheme(TEACHER_THEMES[next].id)
    refs.current[next]?.focus()
  }

  const swatches = TEACHER_THEMES.map((t, i) => (
    <button
      key={t.id}
      ref={(el) => { refs.current[i] = el }}
      type="button"
      role="radio"
      aria-checked={t.id === theme}
      aria-label={t.label}
      title={t.label}
      tabIndex={i === checkedIdx ? 0 : -1}
      data-theme={t.id}
      className="adm-theme-swatch"
      onClick={() => writeTeacherTheme(t.id)}
      onKeyDown={(e) => onKeyDown(e, i)}
    />
  ))

  // My account: big enough to tap, with each theme's name beside its colours.
  if (named) {
    return (
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Theme">
        {TEACHER_THEMES.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={t.id === theme}
            tabIndex={i === checkedIdx ? 0 : -1}
            className="adm-theme-choice"
            onClick={() => writeTeacherTheme(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <span className="adm-theme-swatch" data-theme={t.id} aria-hidden="true" />
            {t.label}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className={`adm-themes ${onDark ? 'is-on-dark' : ''}`} role="radiogroup" aria-label="Theme">
      {showLabel ? <span className="adm-themes-label" aria-hidden="true">Theme</span> : null}
      {showLabel ? <span className="adm-themes-row">{swatches}</span> : swatches}
    </div>
  )
}
