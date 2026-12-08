/**
 * A question answered ON the printed page.
 *
 * The page is shown as scanned and one ring sits over each printed option
 * letter; tapping a ring is choosing that option. Everything after the tap is
 * the ordinary multiple-choice path — `onChoose(index)` is the same callback
 * the A/B/C/D buttons use, `chosen` / `correctIndex` / `revealed` mean what
 * they mean everywhere else — so marking, the exam strip and the review all
 * behave identically. See src/utils/tickPageCore.js.
 *
 * Rings are positioned in percentages of the image box, so they stay on their
 * letters at any width, including when the learner enlarges the page.
 */

import { useState } from 'react'
import { normalizeTickPage, tickLetter } from '../../../../utils/tickPageCore'
import { IconCheck, IconX } from './QuizIcons'

/** Smallest a ring may render, whatever the page width — a finger needs ~44px. */
export const TICK_MIN_PX = 40

export default function TickPageQuestion({
  question,
  chosen = null,
  revealed = false,
  correctIndex = null,
  onChoose,
  shakingIndex = null,
}) {
  const tick = normalizeTickPage(question?.tickPage)
  const [enlarged, setEnlarged] = useState(false)
  if (!tick) return null
  const interactive = typeof onChoose === 'function' && !revealed
  const diameter = `${(tick.zoneSize * 100).toFixed(2)}%`

  return (
    <div className="pq-tick">
      <div className="pq-tick-bar">
        <span>Tap the circle on your answer</span>
        <button
          type="button"
          className="pq-tick-zoom"
          aria-pressed={enlarged}
          onClick={() => setEnlarged((v) => !v)}
        >
          {enlarged ? 'Fit to screen' : 'Enlarge page'}
        </button>
      </div>
      <div className={`pq-tick-scroll ${enlarged ? 'is-enlarged' : ''}`}>
        <div className="pq-tick-page">
          <img
            src={tick.imageUrl}
            alt={tick.imageAlt || 'The question as printed in the paper'}
            draggable={false}
          />
          {tick.zones.map((z, i) => {
            const isCorrect = revealed && correctIndex === i
            const isWrong = revealed && chosen === i && correctIndex !== i
            let cls = 'pq-tick-zone'
            if (isCorrect) cls += ' is-correct'
            else if (isWrong) cls += ' is-wrong'
            else if (revealed) cls += ' is-dim'
            else if (chosen === i) cls += ' is-chosen'
            if (shakingIndex === i) cls += ' is-shake'
            const letter = tickLetter(i)
            return (
              <button
                key={i}
                type="button"
                className={cls}
                style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: diameter }}
                disabled={!interactive}
                aria-pressed={chosen === i}
                aria-label={revealed
                  ? `Option ${letter}${isCorrect ? ', correct answer' : isWrong ? ', your answer, wrong' : ''}`
                  : `Option ${letter}`}
                onClick={() => onChoose(i)}
              >
                {isCorrect ? <IconCheck size={20} /> : isWrong ? <IconX size={20} /> : (chosen === i ? <IconCheck size={20} /> : null)}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
