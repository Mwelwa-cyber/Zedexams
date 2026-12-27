/** The parts ColourLab and MusicLab share: the heading, the instruction, and what follows an answer. */
import { InlineText } from './ReaderBlock'

export function LabHead({ tag, block, flow, onWord }) {
  return (
    <>
      <div className="lhx-gs-tag">{tag}</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
      {flow?.ask && (
        <>
          <div className="lhx-gs-num">{flow.at + 1} OF {flow.asks.length}</div>
          <div className="lhx-gs-ask"><InlineText text={flow.ask.q} onWord={onWord} /></div>
        </>
      )}
    </>
  )
}

/** Praise or a hint, then Next, Finish or Start again, then the closing words. `onAgain` also resets the card. */
export function LabFoot({ block, flow, hint, onNext, onAgain, onWord }) {
  const { asks, at, ask, right, wrong, done } = flow
  const next = () => { flow.next(); onNext?.() }
  const again = () => { flow.again(); onAgain?.() }
  return (
    <>
      {right && <p className="lhx-try-fb is-ok" role="status"><InlineText text={ask.yes || '✓ Correct!'} onWord={onWord} /></p>}
      {wrong && hint ? <p className="lhx-try-fb lhx-lab-hint" role="status">{hint}</p> : null}
      {(right || (done && asks.length > 0)) && (
        <div className="lhx-fb-row">
          {right && <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={next}>{at < asks.length - 1 ? 'Next →' : 'Finish'}</button>}
          {done && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={again}>↺ Start again</button>}
        </div>
      )}
      {done && block.end ? <p className="lhx-fb-say"><InlineText text={block.end} onWord={onWord} /></p> : null}
    </>
  )
}
