/**
 * The "do this, then the next thing" steps of a live card (ColourLab and
 * MusicLab), the same flow as CircuitLab: the card waits at each instruction
 * until the learner has done it, and nothing they do can get them stuck.
 */
import { useMemo, useState } from 'react'

export default function useAskFlow(block) {
  const asks = useMemo(() => (Array.isArray(block?.asks) ? block.asks.filter((a) => a && a.q) : []), [block])
  const [at, setAt] = useState(0)
  // 'open' until the learner tries, then 'wrong' or 'right'. Once right it stays
  // right, so they can keep playing before they go on.
  const [state, setState] = useState('open')
  const ask = asks[at] || null
  return {
    asks,
    at,
    ask,
    right: !!ask && state === 'right',
    wrong: !!ask && state === 'wrong',
    done: at >= asks.length,
    /** Tell the flow what the learner just made or tapped. */
    answer: (got) => { if (ask) setState((was) => (was === 'right' || got === ask.want ? 'right' : 'wrong')) },
    next: () => { setAt((v) => v + 1); setState('open') },
    again: () => { setAt(0); setState('open') },
  }
}
