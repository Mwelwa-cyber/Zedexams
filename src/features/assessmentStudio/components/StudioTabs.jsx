import { useEffect, useRef } from 'react'
import Icon from './studioIcons'

/**
 * The studio's one view switch: Build · Preview · Marking key · Spec table · Bank.
 *
 * It replaces three controls that each named the views differently — the
 * builder's segmented row ("Builder / Preview / Key / Spec"), the chip row the
 * preview and the spec table each drew for themselves, and the floating bottom
 * dock. Rendered ONCE by the page, above whichever view is showing, so a view
 * cannot be missing its way back and the labels cannot drift again.
 *
 * It sits in the pinned stack under the document bar, which is what lets the
 * website's own bottom bar (Home · Register · Library · Assessments · Calendar)
 * stay on a phone: the studio no longer owns the bottom edge.
 */
export const STUDIO_TABS = Object.freeze([
  { view: 'builder', icon: 'builder', label: 'Build' },
  { view: 'preview', icon: 'preview', label: 'Preview' },
  { view: 'marking-key', icon: 'key', label: 'Marking key' },
  { view: 'tos', icon: 'target', label: 'Spec table', title: 'Table of Specifications — the copy for your teacher’s file' },
  { view: 'bank', icon: 'bank', label: 'Bank', title: 'Question bank' },
])

export function StudioTabs({ view, onChange }) {
  return (
    <nav className="sv-tabs" aria-label="Paper views">
      {STUDIO_TABS.map(tab => {
        const active = tab.view === view
        return (
          <button
            key={tab.view}
            type="button"
            className={`sv-tab${active ? ' active' : ''}`}
            aria-current={active ? 'page' : undefined}
            title={tab.title}
            onClick={() => onChange(tab.view)}
          >
            <span className="sv-tab-ic"><Icon name={tab.icon} size={14} /></span>
            <span>{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

/**
 * The pinned stack: the document bar and the tab row, as ONE sticky box.
 *
 * One box rather than two sticky bars, because on a phone the document bar's
 * height is not a constant — a long title wraps to a second line — and a tab
 * row pinned at a fixed 56px would slide under it. The stack's measured height
 * is published as `--sv-top-stack-h` on the studio root, which is what the
 * builder's own toolbar pins itself below.
 */
export function StudioTopStack({ children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    const root = el?.closest('.studio-v2')
    if (!el || !root) return undefined
    const apply = () => {
      root.style.setProperty('--sv-top-stack-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    }
    apply()
    // Without ResizeObserver the first measurement stands; the toolbar's CSS
    // falls back to the document bar's nominal height if the property is unset.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply)
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      root.style.removeProperty('--sv-top-stack-h')
    }
  }, [])
  return <div className="sv-top-stack" ref={ref}>{children}</div>
}

export default StudioTabs
