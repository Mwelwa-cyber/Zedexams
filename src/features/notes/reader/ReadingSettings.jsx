/**
 * ReadingSettings — the "Aa" control at the top of a note: text size,
 * typeface, page style (plain, notebook lines, squared paper) and a dark
 * page. Size, font and page are kept on this device (useReadingPrefs);
 * the dark page is the app's own Night palette, so it is the same switch
 * as everywhere else and every card in the note is already styled for it.
 * Outside a ThemeProvider the dark switch is simply not shown.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { useOptionalTheme } from '../../../contexts/ThemeContext'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { READING_FONTS, READING_PAGES, READING_SIZES } from './readingPrefsCore'

function Choices({ label, options, value, onPick, render }) {
  return (
    <div className="lhx-rs-group">
      <div className="lhx-rs-label">{label}</div>
      <div className="lhx-rs-choices" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            aria-label={o.label}
            className={`lhx-rs-choice ${value === o.id ? 'is-on' : ''}`}
            onClick={() => onPick(o.id)}
          >
            {render ? render(o) : o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const SIZE_GLYPH = { s: 13, m: 16, l: 19, xl: 22 }

export default function ReadingSettings({ prefs, onChange }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const triggerRef = useRef(null)
  const panelId = useId()
  const themeCtx = useOptionalTheme()
  useBackClosesPopup(open)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const dark = themeCtx ? themeCtx.theme === 'midnight' : false
  const setDark = (on) => themeCtx?.setThemeMode?.(on ? 'dark' : 'light')

  return (
    <div className="lhx-rs" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="lhx-rs-trigger"
        aria-label="Reading settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">Aa</span>
      </button>
      {open && (
        <div className="lhx-rs-panel" id={panelId} role="dialog" aria-label="Reading settings">
          <Choices
            label="Text size"
            options={READING_SIZES}
            value={prefs.size}
            onPick={(size) => onChange({ size })}
            render={(o) => <span aria-hidden="true" style={{ fontSize: SIZE_GLYPH[o.id] }}>A</span>}
          />
          <Choices
            label="Font"
            options={READING_FONTS}
            value={prefs.font}
            onPick={(font) => onChange({ font })}
            render={(o) => <span className={`rp-font-${o.id}`}>{o.label}</span>}
          />
          <Choices
            label="Page"
            options={READING_PAGES}
            value={prefs.page}
            onPick={(page) => onChange({ page })}
            render={(o) => (
              <>
                <span className={`lhx-rs-swatch rp-swatch-${o.id}`} aria-hidden="true" />
                {o.label}
              </>
            )}
          />
          {themeCtx && (
            <div className="lhx-rs-group lhx-rs-dark">
              <span className="lhx-rs-label">Dark page</span>
              <button
                type="button"
                role="switch"
                aria-checked={dark}
                aria-label="Dark page"
                className="lhx-switch"
                onClick={() => setDark(!dark)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
