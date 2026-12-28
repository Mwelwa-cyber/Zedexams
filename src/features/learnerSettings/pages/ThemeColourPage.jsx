// src/features/learnerSettings/pages/ThemeColourPage.jsx
//
// /settings/theme — the learner's theme colour (2026-12): Teal, the main
// colour, or Royal blue, Purple or Green. It colours the buttons, links and
// picked things on every learner page, and the side menu on a computer. The
// page changes as soon as one is tapped, so the learner sees it at once.
//
// It took the place of "Menu colour", which coloured the side menu alone;
// /settings/menu-colour comes here. Saved on this device
// (shared/utils/learnerThemeColour.js); nothing is sent to the server.

import '../../../shared/styles/learnerTheme.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import useLearnerTheme from '../../../shared/hooks/useLearnerTheme.js'
import { LEARNER_THEMES, learnerThemeName } from '../../../shared/utils/learnerThemeColour.js'

export default function ThemeColourPage() {
  const back = useBackTo('/settings')
  const [theme, setTheme] = useLearnerTheme()

  return (
    <>
      <SeoHelmet title="Theme colour" path="/settings/theme" noIndex />

      <LearnerPageTop back={back} title="Theme colour" />

      <div className="lhx-av-card">
        <p className="lhx-del-intro" style={{ marginTop: 0 }}>
          Pick a colour for ZedExams. It changes the buttons and links, and the menu on the left when you use a computer.
        </p>
        <div className="zs-themep-grid" role="radiogroup" aria-label="Theme colour">
          {LEARNER_THEMES.map((t) => {
            const on = theme === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`zs-themep-opt${on ? ' is-on' : ''}`}
                onClick={() => setTheme(t.id)}
              >
                <span className="zs-themep-swatch" data-learner-theme={t.id} aria-hidden="true">
                  <span className="zs-themep-menu"><i /><i /><i /><i /></span>
                  <span className="zs-themep-page"><i /><i /><i /></span>
                </span>
                <span className="zs-themep-name">{t.name}</span>
                <span className="zs-themep-desc">{t.desc}</span>
                {on && <span className="zs-themep-tick" aria-hidden="true">✓</span>}
              </button>
            )
          })}
        </div>
        <p className="zs-themep-note" role="status">{learnerThemeName(theme)} is on.</p>
        <p className="zs-themep-note">Green still means done or correct, whichever colour you pick.</p>
      </div>
    </>
  )
}
