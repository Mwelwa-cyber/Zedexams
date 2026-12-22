import { marksOf } from '../lib/everydayWords'

/** A word with a mark under each of its sounds: a dot for one letter, a dash for letters that share one. */
export default function WordMarks({ word }) {
  return (
    <span className="zph-marks">
      {marksOf(word).map(({ split, bits }, i) => (
        <span key={i} className={split ? 'is-split' : ''}>
          {bits.map(({ t, mark }, j) => <span key={j}>{t}<i className={mark && `is-${mark}`} aria-hidden="true" /></span>)}
        </span>
      ))}
    </span>
  )
}
