import { useState } from 'react'
import { wideOf } from '../../lib/slideCore'

const TIMES = 5

/**
 * The child says the sound alone, five times, and taps a star for each. A tap
 * on any star fills the next one, so it always counts up.
 */
export default function SayStep({ letter, onNote, children }) {
  const [said, setSaid] = useState(0)
  const say = (times) => { setSaid(times); onNote(times === TIMES ? 'Five times!' : '') }
  const panel = (
    <div className="zph-say">
      <div className="zph-card zph-say-letter zph-reading" style={{ '--ems': wideOf(letter) }}>{letter}</div>
      <div className="zph-stars">
        {Array.from({ length: TIMES }, (_, i) => (
          <button
            key={i} type="button" aria-label={`Star ${i + 1}`} aria-pressed={i < said}
            onClick={() => say(Math.min(TIMES, said + 1))}
          >
            <svg viewBox="0 0 24 24" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  )
  return children({ panel, again: () => say(0), said })
}
