/**
 * The start sheet before a level or stage, for any game.
 *
 * Spelling has had one since its stage map (StageIntroSheet, which also
 * carries Spelling's own business: saved word sounds, tricky words coming
 * back, a half-finished stage). The games mock-up draws the same sheet for
 * every game: what you are about to play, how to play it, how the stars
 * work and a tip from Z, then Start. This is that sheet without Spelling's
 * extras, drawn with the same classes so the two look alike. The frame, its
 * Close button, Escape, Back and focus are the shared BottomSheet's.
 *
 * It only SAYS things. Starting is the caller's `onStart`; nothing is
 * scored, saved or reported by opening or closing it.
 */
import './spelling.css'
import BottomSheet from '../../../shared/components/BottomSheet'
import { ZED_POSES } from './protoGameChrome'

const STAR_ROWS = [
  { stars: 3, label: '3 stars', filled: '★★★', empty: '' },
  { stars: 2, label: '2 stars', filled: '★★', empty: '★' },
  { stars: 1, label: '1 star', filled: '★', empty: '★★' },
]

export default function GameStartSheet({
  title,
  sub = '',
  facts = [],
  best = 0,
  steps = [],
  rules = {},
  tip = '',
  note = '',
  startLabel = 'Start',
  closeLabel = 'Back to the map',
  onStart,
  onClose,
}) {
  const shown = facts.filter(Boolean)
  const stars = Math.max(0, Math.min(3, Math.floor(Number(best) || 0)))
  const ruleRows = STAR_ROWS.filter((row) => rules[row.stars])

  return (
    <BottomSheet look="learner" open onClose={onClose} title={title}>
      <div className="lhx-sp-start">
        {sub && <p className="lhx-sp-sheet-sub">{sub}</p>}

        {(shown.length > 0 || stars > 0) && (
          <p className="lhx-sp-sheet-meta">
            {shown.join(' · ')}
            {stars > 0 && (
              <>
                {shown.length > 0 ? ' · ' : ''}Best so far: {stars} {stars === 1 ? 'star' : 'stars'}{' '}
                <span className="lhx-sp-sheet-meta-stars" aria-hidden="true">{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span>
              </>
            )}
          </p>
        )}

        {steps.length > 0 && (
          <div className="lhx-sp-sheet-how">
            <h3>How to play</h3>
            <ol>
              {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
        )}

        {ruleRows.length > 0 && (
          <ul className="lhx-sp-sheet-rules" aria-label="How the stars work">
            {ruleRows.map((row) => (
              <li key={row.stars}>
                <span className="lhx-sp-sheet-rule-stars" role="img" aria-label={row.label}>
                  {row.filled}{row.empty && <i>{row.empty}</i>}
                </span>
                {rules[row.stars]}
              </li>
            ))}
          </ul>
        )}

        {tip && (
          <div className="lhx-sp-sheet-tip">
            <img src={ZED_POSES.say} alt="" aria-hidden="true" width="40" height="52" />
            <p><b>Tip from Z</b>{tip}</p>
          </div>
        )}

        {note && <p className="lhx-sp-sheet-note">{note}</p>}

        <div className="lhx-sp-go">
          <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onStart}>{startLabel}</button>
        </div>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block lhx-sp-wide" onClick={onClose}>{closeLabel}</button>
      </div>
    </BottomSheet>
  )
}
