/**
 * LearnerSidebarAccount — Profile and Settings at the foot of the computer
 * sidebar (2026-12, the owner's ask). The same pages the header avatar and the
 * profile page's cog open; the sidebar has room to name them.
 *
 * Not tabs: LEARNER_TABS is the five destinations both bars draw, and a phone
 * has no room for more, so the CSS hides this below the sidebar width.
 */
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import LearnerNavIcon from './LearnerNavIcon'
import { previousPathFor, readHistoryIdx, stepBack, upAction } from '../../../shared/utils/navHistoryCore.js'
import { capture } from '../../../utils/analytics'
import scrollPageToTop from '../lib/scrollPageToTop'

const LINKS = [
  { id: 'profile', to: '/profile', labelKey: 'nav.profile', label: 'Profile' },
  { id: 'settings', to: '/settings', labelKey: 'nav.settings', label: 'Settings' },
]

/** Which of the two a page belongs to (`/settings/background` is Settings), or null. */
export function accountLinkFor(pathname) {
  return LINKS.find(({ to }) => pathname === to || pathname.startsWith(`${to}/`))?.id ?? null
}

export default function LearnerSidebarAccount({ pressedTo, onPress }) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const { pathname, search, hash } = location
  return (
    <div className="zs-side-account">
      {LINKS.map(({ id, to, labelKey, label }) => (
        <NavLink
          key={id}
          to={to}
          replace={pathname === to}
          className={({ isActive }) => `lhx-nav-item ${(pressedTo ? pressedTo === to : isActive) ? 'is-active' : ''}`}
          onClick={(event) => {
            // Leave modified clicks (new tab, etc.) to the browser.
            if (event.defaultPrevented || event.button !== 0
              || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            if (pathname === to && !search && !hash) {
              event.preventDefault()
              scrollPageToTop()
              return
            }
            onPress(to)
            if (id === 'profile') capture('profile_opened')
            // Profile → Settings → Profile steps back rather than piling up.
            const idx = readHistoryIdx()
            if (upAction({ idx, previousPath: previousPathFor(idx), parent: to }).type === 'pop') {
              event.preventDefault()
              stepBack(navigate)
            }
          }}
        >
          <LearnerNavIcon id={id} />
          <span>{t(labelKey, label)}</span>
        </NavLink>
      ))}
    </div>
  )
}
