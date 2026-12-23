import { BARS } from '../lib/birdsCore'

/** The bars a child has left: green while there are many, then yellow, then red. The one just lost shakes and goes, and one just `won` back pops up. */
export default function BarsLeft({ left, won }) {
  return (
    <div className={`zph-lives ${left < 2 ? 'is-last' : left < 4 ? 'is-low' : ''}`} role="img" aria-label={`${left} of ${BARS} bars left`}>
      {Array.from({ length: BARS }, (_, i) => <span key={i} className={i === left - 1 && won ? 'is-won' : i < left ? '' : i === left && !won ? 'is-gone is-new' : 'is-gone'} />)}
    </div>
  )
}
