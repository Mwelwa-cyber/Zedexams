/**
 * What AskAlertsSheet shows while it asks: Blop on the top edge, one card for
 * each reminder, and the two answers. Words and drawing only, so that
 * smoke:reminder-sheet can measure it in a real browser.
 */
import BlopPeek from '../../../shared/characters/BlopPeek'
import './askAlertsSheet.css'

const ICONS = {
  daily: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.2 2" /></>,
  weekly: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2.2 2.2 4.3-4.2" /></>,
  bee: <><path d="M8 13.5c0-3 1.8-5 4-5s4 2 4 5-1.8 6.5-4 6.5-4-3.5-4-6.5zM8.3 12h7.4M8.3 15.5h7.4M10.5 8.5 9 5.5M13.5 8.5l1.5-3" /><path d="M8 11.5c-3 0-5-2-4.5-4s4-.5 6 1.8M16 11.5c3 0 5-2 4.5-4s-4-.5-6 1.8" /></>,
  bell: <><path d="M18 11a6 6 0 0 0-12 0c0 3.5-1.1 5-2.1 6-.5.5-.2 1.5.6 1.5h15c.8 0 1.1-1 .6-1.5-1-1-2.1-2.5-2.1-6" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></>,
}
function Icon({ name, size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

/** Stands on the top edge of the sheet (BottomSheet's `topper`). */
export const BLOP_SAYS_HELLO = (
  <>
    <div className="zs-ask-blop"><BlopPeek /></div>
    <p className="zs-ask-hello">Hi, I’m Blop!</p>
  </>
)

/** @param {{lines: ReturnType<typeof import('../lib/askAlertsCore').alertLines>}} props */
export default function AskAlertsQuestion({ lines, asking = false, onTurnOn, onNotNow }) {
  return (
    <>
      <ul className="zs-ask-list">
        {lines.map(({ kind, title, text }) => (
          <li key={kind} className={`zs-ask-card is-${kind}`}>
            <Icon name={kind} size={28} />
            <span><strong>{title}</strong> {text}</span>
          </li>
        ))}
      </ul>
      <p className="zs-ask-p zs-ask-small">
        Now and then, other ZedExams news too. You can change this any time in Settings, under Notifications.
      </p>
      <div className="lhx-popup-actions zs-ask-actions">
        <button type="button" className="lhx-btn lhx-btn-primary" onClick={onTurnOn} disabled={asking}>
          {asking ? 'Turning on…' : <><Icon name="bell" size={20} />Turn on</>}
        </button>
        <button type="button" className="lhx-btn lhx-btn-quiet" onClick={onNotNow} disabled={asking}>Not now</button>
      </div>
    </>
  )
}
