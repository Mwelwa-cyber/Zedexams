// src/features/learnerSettings/pages/BackgroundPage.jsx
//
// /settings/background — the Z-Study backgrounds (2026-12), from the owner's
// mockup ("BgPicker" on a computer, "BgPickerPhone" on a phone, light and
// Night). Four choices: Plain, School doodles, Maths, Zambia. The one picked
// shows behind every learner page: full on Home and this screen, softer on
// the others so questions, notes and games stay easy to read.
//
// The choice is saved on this device (shared/utils/learnerBackground.js);
// nothing is sent to the server.

import '../../../shared/styles/learnerTheme.css'
import '../../../shared/styles/zStudyBackgrounds.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import useLearnerBackground from '../../../shared/hooks/useLearnerBackground.js'
import { BACKGROUNDS, backgroundName } from '../../../shared/utils/learnerBackground.js'

export default function BackgroundPage() {
  const back = useBackTo('/settings')
  const [background, setBackground] = useLearnerBackground()

  return (
    <>
      <SeoHelmet title="Background" path="/settings/background" noIndex />

      <LearnerPageTop back={back} title="Background" />

      <div className="lhx-av-card zs-bgp">
        <p className="lhx-del-intro" style={{ marginTop: 0 }}>
          Pick a picture for behind your pages. It is softer behind questions, notes and games, so they stay easy to read.
        </p>
        <div className="zs-bgp-grid" role="radiogroup" aria-label="Background">
          {BACKGROUNDS.map((b) => {
            const on = background === b.id
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`zs-bgp-opt${on ? ' is-on' : ''}`}
                onClick={() => setBackground(b.id)}
              >
                <span className={`zs-bgp-swatch zs-bg zs-bg-${b.id}`} aria-hidden="true" />
                <span className="zs-bgp-name">{b.name}</span>
                <span className="zs-bgp-desc">{b.desc}</span>
                {on && <span className="zs-bgp-tick" aria-hidden="true">✓</span>}
              </button>
            )
          })}
        </div>
        <p className="zs-bgp-note" role="status">
          {background === 'plain'
            ? 'Plain is on. Your pages have no picture behind them.'
            : `${backgroundName(background)} is on. You can see it behind this page.`}
        </p>
        <p className="zs-bgp-note">In Night mode the lines are fainter, so they don’t glare.</p>
      </div>
    </>
  )
}
