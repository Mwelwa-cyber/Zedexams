/**
 * LearnerLoading: the one way a learner page waits. The grey shape of what is
 * coming, and words that say it is working.
 *
 *   <LearnerLoading shape="list" label="Loading papers…" onRetry={load} />
 *
 * shape    'cards' (default), 'list' (a picture and two lines, five rows) or
 *          'board' (a header and the places under it)
 * label    say what is loading, when the page knows
 * onRetry  only when the page really can load again. After six seconds the
 *          words change and a Try again button joins them
 *
 * Held back about 200ms, so a page that arrives quickly never flashes.
 */
import { useEffect, useState } from 'react'
import Skeleton from './Skeleton'
import useDelayedFlag from '../hooks/useDelayedFlag'
import '../styles/learnerTheme.css'

const SLOW_MS = 6000
const CARD = { borderRadius: 'var(--lhx-corner-card, 20px)' }

const Block = ({ height, index }) => <Skeleton className="lhx-skel" height={height} index={index} style={CARD} />

function Rows({ count, from = 0, round = false }) {
  return (
    <div className="lhx-loading-rows">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="lhx-loading-row">
          <Skeleton className="lhx-skel" width={44} height={44} index={from + i} style={{ borderRadius: round ? 999 : 14, flexShrink: 0 }} />
          <div className="lhx-loading-lines">
            <Skeleton className="lhx-skel" width="70%" height={14} index={from + i} />
            <Skeleton className="lhx-skel" width="42%" height={12} index={from + i} />
          </div>
        </div>
      ))}
    </div>
  )
}

const SHAPES = {
  cards: () => <><Block height={92} index={0} /><Block height={150} index={1} /><Block height={110} index={2} /></>,
  list: () => <Rows count={5} />,
  board: () => <><Block height={120} index={0} /><Rows count={5} from={1} round /></>,
}

export default function LearnerLoading({ shape = 'cards', label = 'Loading…', onRetry, className = '' }) {
  const show = useDelayedFlag(true)
  const [slow, setSlow] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    setSlow(false)
    const id = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(id)
  }, [tries])
  // Nothing to see on a quick load, but there from the first moment: the app's
  // opening screen waits for the page behind it (src/app/firstPageDrawn.js).
  if (!show) return <span hidden aria-busy="true" />
  const Shape = SHAPES[shape] || SHAPES.cards
  return (
    <div className={`lhx-stack lhx-loading ${className}`.trim()} aria-busy="true">
      <p className="lhx-loading-words" role="status">
        {slow ? 'Still loading. This can take longer when the internet is slow.' : label}
      </p>
      {slow && onRetry && (
        <button
          type="button" className="lhx-btn lhx-btn-second lhx-loading-retry"
          onClick={() => { setTries((n) => n + 1); onRetry() }}
        >
          Try again
        </button>
      )}
      <Shape />
    </div>
  )
}
