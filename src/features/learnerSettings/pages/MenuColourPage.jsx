// src/features/learnerSettings/pages/MenuColourPage.jsx
//
// /settings/menu-colour — the colour of the side menu on a computer (Z-Study,
// 2026-12). The owner picked two choices from the side menu mockup, Light
// navy (the default) and Soft orange; White keeps the plain menu. The menu
// changes as soon as one is tapped, so the learner sees it beside this page.
//
// Saved on this device (shared/utils/learnerMenuColour.js); nothing is sent
// to the server. On a phone the menu is the bottom bar and does not change.

import '../../../shared/styles/learnerTheme.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import useLearnerMenuColour from '../../../shared/hooks/useLearnerMenuColour.js'
import { MENU_COLOURS, menuColourName } from '../../../shared/utils/learnerMenuColour.js'

export default function MenuColourPage() {
  const goUp = useGoUp('/settings')
  const [colour, setColour] = useLearnerMenuColour()

  return (
    <>
      <SeoHelmet title="Menu colour" path="/settings/menu-colour" noIndex />

      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Settings" onClick={goUp} />
        <div className="lhx-back-title">Menu colour</div>
      </div>

      <div className="lhx-av-card zs-menup">
        <p className="lhx-del-intro" style={{ marginTop: 0 }}>
          Pick a colour for the menu on the left when you use ZedExams on a computer.
        </p>
        <div className="zs-menup-grid" role="radiogroup" aria-label="Menu colour">
          {MENU_COLOURS.map((m) => {
            const on = colour === m.id
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`zs-menup-opt${on ? ' is-on' : ''}`}
                onClick={() => setColour(m.id)}
              >
                <span className={`zs-menup-swatch is-${m.id}`} aria-hidden="true">
                  <span className="zs-menup-bar" />
                  <span className="zs-menup-pill" />
                  <span className="zs-menup-bar" />
                  <span className="zs-menup-bar" />
                </span>
                <span className="zs-menup-name">{m.name}</span>
                <span className="zs-menup-desc">{m.desc}</span>
                {on && <span className="zs-menup-tick" aria-hidden="true">✓</span>}
              </button>
            )
          })}
        </div>
        <p className="zs-menup-note" role="status">{menuColourName(colour)} is on.</p>
        <p className="zs-menup-note">On a phone, the menu at the bottom stays the same. In Night mode each colour turns darker.</p>
      </div>
    </>
  )
}
