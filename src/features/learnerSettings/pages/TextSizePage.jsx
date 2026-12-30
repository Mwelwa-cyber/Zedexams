// src/features/learnerSettings/pages/TextSizePage.jsx
//
// /settings/text-size — how big the words are on every learner page: Normal,
// Large or Largest. This page itself changes as soon as one is tapped, so the
// learner sees it at once. Saved on this device
// (shared/utils/learnerTextSize.js); nothing is sent to the server.

import '../../../shared/styles/learnerTheme.css'
import '../settingsGroup.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import useLearnerText from '../../../shared/hooks/useLearnerText.js'
import { LEARNER_TEXT_SIZES, learnerTextName } from '../../../shared/utils/learnerTextSize.js'

export default function TextSizePage() {
  const back = useBackTo('/settings')
  const [size, setSize] = useLearnerText()

  return (
    <>
      <SeoHelmet title="Text size" path="/settings/text-size" noIndex />

      <LearnerPageTop back={back} title="Text size" />

      <div className="lhx-av-card">
        <p className="lhx-del-intro" style={{ marginTop: 0 }}>
          Pick how big the words are in your notes, quizzes, papers and games.
        </p>
        <div className="lhx-tsize-list" role="radiogroup" aria-label="Text size">
          {LEARNER_TEXT_SIZES.map((s) => {
            const on = size === s.id
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`lhx-tsize-opt${on ? ' is-on' : ''}`}
                onClick={() => setSize(s.id)}
              >
                {/* Each A is that size, whichever size is on now. */}
                <span className="lhx-tsize-a" style={{ fontSize: `${Math.round(22 * s.scale)}px` }} aria-hidden="true">A</span>
                <span className="lhx-tsize-name">{s.name}</span>
                {on && <span className="lhx-tsize-tick" aria-hidden="true">✓</span>}
              </button>
            )
          })}
        </div>
        <p className="lhx-tsize-note" role="status">{learnerTextName(size)} is on.</p>
        <p className="lhx-tsize-note">
          You can still use the Aa button in a note, a quiz or a game to change just that one.
        </p>
      </div>
    </>
  )
}
