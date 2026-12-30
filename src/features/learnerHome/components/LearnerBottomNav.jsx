/**
 * LearnerBottomNav — the persistent learner navigation: Home · Papers ·
 * Notes · Games · Progress. Since the Z-Study menus (2026-12) it is, on
 * phones, a floating rounded bar whose active tab is an orange pill with its
 * label; from 1000px it is the fixed left sidebar with the brand row and,
 * under the tabs, the learner's grade and its Terms list
 * (LearnerSidebarTerms), then Profile and Settings at its foot
 * (LearnerSidebarAccount). Styles: shared/styles/learnerTheme.css, then
 * shared/styles/zStudyChrome.css on top.
 *
 * Learn and Practice are deliberately absent (locked scope) — their
 * routes stay reachable until step 5 retires them, via Home's cards and
 * the profile sheet. Profile is not a TAB: on a phone it opens from the
 * avatar, and only the computer sidebar has the room to name it.
 *
 * The destinations themselves are NOT declared here: they come from
 * `shared/constants/learnerTabs.js`, which is the one place the learner
 * IA is written down. This file owns how they LOOK in the `.lhx` system
 * and nothing else — including WHO the bar is for, which arrives as
 * `homePath` / `learnerRoutesOpen` / `papersOnly` from `LearnerShell`. Two of the routes
 * that mount the shell (`/papers`, `/games`) are public, so this bar is
 * drawn for teachers and guardians too; `resolveLearnerTabs` is what stops
 * it offering them a tab the app would then refuse.
 */
import { useEffect, useLayoutEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import LearnerNavIcon from './LearnerNavIcon'
import LearnerSidebarAccount, { accountLinkFor } from './LearnerSidebarAccount'
import LearnerSidebarTerms from './LearnerSidebarTerms'
import { VisitorSideButtons } from './VisitorSignIn'
import useHideOnScroll from '../../../hooks/useHideOnScroll'
import { owningLearnerTab, resolveLearnerTabs } from '../../../shared/constants/learnerTabs.js'
import {
  tabNavAction, previousPathFor, readHistoryIdx, stepBack, TAB_FROM_HOME, declarePageParent,
} from '../../../shared/utils/navHistoryCore.js'
import scrollPageToTop from '../lib/scrollPageToTop'

/** A tapped tab stays lit this long if its page never comes. */
const PRESSED_MS = 8000

export default function LearnerBottomNav({ homePath, learnerRoutesOpen, visitor = false, papersOnly = false, grade = null, pickedSubjects, accountLinks = false }) {
  // LinkedIn-style auto-hide, in step with the topbar: the bar folds down
  // while the learner scrolls into the page and returns on the first
  // scroll up, and at the end of the page. Desktop's sidebar ignores the
  // hidden class in CSS.
  const hidden = useHideOnScroll({ showAtEnd: true })
  // Labels resolve through i18n like the other bar's do. They used to be
  // hardcoded English here, so a Nyanja learner met a translated bar on
  // the legacy-chrome pages and an English one everywhere else.
  const { t } = useTranslation()
  const tabs = resolveLearnerTabs({ homePath, learnerRoutesOpen, visitor, papersOnly })
  // Tabs do not pile up in history (navHistoryCore.tabNavAction): Home → tab
  // adds one entry, tab → tab replaces it, tab → Home pops back. So from any
  // tab, back goes Home and then out, however many tabs were visited.
  const location = useLocation()
  const navigate = useNavigate()
  const tabPaths = tabs.map((tab) => tab.to)
  const homeTo = tabs.find((tab) => tab.id === 'home')?.to ?? homePath
  // A tap lights its tab at once, before the page has arrived. It is tied to
  // the entry it was made on, so the page's arrival puts the light back on
  // whatever is really open.
  const [pressed, setPressed] = useState(null)
  const pressedTo = pressed?.key === location.key ? pressed.to : null
  useEffect(() => {
    if (!pressed) return undefined
    const id = setTimeout(() => setPressed(null), PRESSED_MS)
    return () => clearTimeout(id)
  }, [pressed])
  // An inner page (a subject, Take a quiz) lights the tab it belongs to, more
  // quietly: the learner is inside it, and tapping it still goes to its page.
  // A visitor's bar has no such claim on a Home that is not the learner's.
  // A teacher's or visitor's bar still lights Papers or Games.
  const owned = owningLearnerTab(location.pathname)
  const owner = tabs.some((tab) => tab.id === owned) && (learnerRoutesOpen !== false || owned !== 'home') ? owned : null
  // Where the sidebar names the page itself (Profile, Settings), its tab stays
  // lit on the phone bar only: the CSS drops `is-owner-phone` from 1000px.
  const inSidebar = accountLinks && accountLinkFor(location.pathname) !== null
  // A tab opened with nothing behind it (a notification, a cold start) still
  // goes Home on Android back, then out — the same rule as when there is
  // history. Only where a Home tab is offered, and only on a tab's own root:
  // an inner page declares its own parent through its arrow.
  const hasHomeTab = tabs.some((tab) => tab.id === 'home')
  const onOtherTabRoot = hasHomeTab && location.pathname !== homeTo
    && tabPaths.includes(location.pathname)
  useEffect(() => (onOtherTabRoot ? declarePageParent(homeTo) : undefined), [onOtherTabRoot, homeTo])
  // The room the bar takes at the foot of a phone, for fixed things outside
  // this tree (the toasts, `.zx-toaster` in index.css). `--lhx-nav-h` cannot
  // say it: that one is set on every page, with or without a bar.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--lhx-bar-h', hidden ? '0px' : '76px')
    return () => { root.style.removeProperty('--lhx-bar-h') }
  }, [hidden])
  const actionFor = (to) => {
    const idx = readHistoryIdx()
    // A visitor's Home and sign-in pages are outside this menu, so they are a
    // step forward like any link: Back returns to the page they were on.
    if (visitor && (to === homeTo || to.startsWith('/login'))) {
      const homeBehind = to === homeTo && previousPathFor(idx)?.split('?')[0] === homeTo
      return { type: homeBehind ? 'pop' : 'push' }
    }
    return tabNavAction({
      from: location.pathname,
      to,
      tabPaths,
      homePath: homeTo,
      fromHome: Boolean(location.state?.[TAB_FROM_HOME]),
      idx,
      previousPath: previousPathFor(idx),
    })
  }
  return (
    <nav className={`lhx-nav ${hidden ? 'lhx-nav-hidden' : ''}`} aria-label="Learner navigation">
      <div className="lhx-nav-brand" aria-hidden="true">
        <img src="/zedexams-logo.webp?v=2" alt="" height="30" />
      </div>
      <div className="lhx-nav-inner">
        {tabs.map((tab) => {
          const label = t(tab.labelKey, tab.label)
          // Phone bar only (CSS): the short word where the full name will
          // not fit a five-tab bar. The sidebar and aria-label say `label`.
          const shortLabel = tab.shortLabelKey ? t(tab.shortLabelKey, tab.shortLabel) : null
          // Decided at render for the link's own replace/state, and again at
          // click for the pop — the history index is only current at click.
          const planned = actionFor(tab.to)
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              data-tab={tab.id}
              end={tab.end}
              // 'none' is the tab already showing: if the link runs at all (a
              // filtered list going back to its plain screen) it must not add
              // a second entry for the same tab.
              replace={planned.type === 'replace' || planned.type === 'pop' || planned.type === 'none'}
              state={planned.state}
              onClick={(event) => {
                // Leave modified clicks (new tab, etc.) to the browser.
                if (event.defaultPrevented || event.button !== 0
                  || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                const action = actionFor(tab.to)
                if (action.type !== 'none') setPressed({ to: tab.to, key: location.key })
                if (action.type === 'pop') {
                  event.preventDefault()
                  stepBack(navigate)
                  return
                }
                // Tapping the tab you are already on goes to the top of it
                // and leaves history alone. With a query or hash on the URL
                // (a filtered list) the link is left to run instead: it
                // replaces the entry with the tab's plain first screen.
                if (action.type === 'none' && !location.search && !location.hash) {
                  event.preventDefault()
                  scrollPageToTop()
                }
              }}
              aria-label={label}
              className={({ isActive }) => {
                const lit = pressedTo ? pressedTo === tab.to : isActive
                const owns = !lit && !pressedTo && owner === tab.id
                return `lhx-nav-item ${lit ? 'is-active' : ''}${owns ? `is-owner${inSidebar ? ' is-owner-phone' : ''}` : ''}`
              }}
            >
              {/* react-router sets aria-current="page" on the active link */}
              <LearnerNavIcon id={tab.id} />
              {shortLabel ? (
                <>
                  <span className="lhx-nav-label-long">{label}</span>
                  <span className="lhx-nav-label-short" aria-hidden="true">{shortLabel}</span>
                </>
              ) : <span>{label}</span>}
            </NavLink>
          )
        })}
      </div>
      {/* Computer sidebar only (CSS): the grade and its three terms. Only for
          an account the learner routes are open to — the subject pages they
          link to are learner-only. */}
      {visitor && <VisitorSideButtons />}
      {learnerRoutesOpen && grade && <LearnerSidebarTerms grade={grade} picked={pickedSubjects} />}
      {accountLinks && (
        <LearnerSidebarAccount pressedTo={pressedTo} onPress={(to) => setPressed({ to, key: location.key })} />
      )}
    </nav>
  )
}
