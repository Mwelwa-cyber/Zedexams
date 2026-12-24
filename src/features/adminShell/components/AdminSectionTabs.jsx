import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import NavBadge from './NavBadge'
import { navCount, navUrgent } from '../lib/navBadge'
import '../adminShell.css'

/**
 * The pages of the current admin menu entry, as a row of links at the top of
 * the page.
 *
 * The sidebar lists one ENTRY per job ("Users", "Reports", "Learner
 * practice") and an entry that groups several pages carries them as `tabs` in
 * the registry (`lib/adminNav.js`). This row is how the grouped pages stay one
 * click apart: on /admin/teachers it reads All users · Learners · Teachers ·
 * Admins, with Teachers current.
 *
 * Every tab is a real route, so these are links and not an ARIA tablist: each
 * one navigates, the browser's Back button walks them, and a tab can be opened
 * in a new browser tab. The current one carries `aria-current="page"`.
 *
 * It renders nothing for an entry with fewer than two pages — a row holding
 * one tab is a heading that looks like a control.
 *
 * On a phone the row scrolls sideways, and the current tab is scrolled into
 * view on arrival: a tab at the end of a long row would otherwise
 * open off-screen. Only the row scrolls — never the page — so landing on a
 * tab cannot move the page the admin came to read.
 *
 * ## The row's height is declared, not measured
 *
 * A page that sizes itself to the window — CBC KB's two scrolling panes are
 * `calc(100vh - 160px)` — has to know how much room the row takes, or its
 * bottom edge drops below the fold the moment the row appears. So the row is a
 * FIXED height, the space it takes is exported as `SECTION_TABS_SPACE`, and
 * AdminLayout publishes it to the page as `--admin-section-tabs-space` (unset,
 * so `0px`, on a page with no row). The tabs are sized to fit inside it with
 * room for a pending-count badge, and the row never scrolls vertically.
 */

const ROW_HEIGHT = '3.5rem' // the bordered row, padding and border included
const ROW_GAP = '1.25rem' // between the row and the page beneath it

/** The vertical space the row takes, for pages that size to the window. */
export const SECTION_TABS_SPACE = `calc(${ROW_HEIGHT} + ${ROW_GAP})`

/** Does this entry get a tab row? (Two or more pages.) */
export function showsSectionTabs(entry) {
  return Array.isArray(entry?.tabs) && entry.tabs.length >= 2
}

export default function AdminSectionTabs({ entry, activeTab, badges = {} }) {
  const listRef = useRef(null)
  const activeRef = useRef(null)

  useEffect(() => {
    const list = listRef.current
    const el = activeRef.current
    if (!list || !el) return
    const start = el.offsetLeft
    const end = start + el.offsetWidth
    if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = Math.max(0, start - 8)
    }
  }, [activeTab])

  // Which edge the row is cut off at, for the fade in adminShell.css.
  useEffect(() => {
    const list = listRef.current
    if (!list) return undefined
    const mark = () => {
      list.toggleAttribute('data-more-left', list.scrollLeft > 4)
      list.toggleAttribute('data-more-right', list.scrollLeft + list.clientWidth < list.scrollWidth - 4)
    }
    mark()
    list.addEventListener('scroll', mark, { passive: true })
    window.addEventListener('resize', mark)
    return () => {
      list.removeEventListener('scroll', mark)
      window.removeEventListener('resize', mark)
    }
  }, [entry, badges, activeTab])

  if (!showsSectionTabs(entry)) return null

  return (
    <nav aria-label={`${entry.label} pages`} style={{ marginBottom: ROW_GAP }}>
      <ul ref={listRef} className="adm-tabs" style={{ height: ROW_HEIGHT }}>
        {entry.tabs.map((tab) => {
          const isActive = tab === activeTab
          return (
            <li key={tab.to} className="shrink-0">
              <Link
                ref={isActive ? activeRef : undefined}
                to={tab.to}
                aria-current={isActive ? 'page' : undefined}
                className={`adm-tab ${isActive ? 'is-active' : ''}`}
              >
                {tab.label}
                <NavBadge count={navCount(tab, badges)} urgent={navUrgent(tab, badges)} />
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
