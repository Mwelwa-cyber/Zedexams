const Cloud = () => <svg viewBox="0 0 200 72" aria-hidden="true"><path d="M20 72a20 20 0 0 1-4-39.6A26 26 0 0 1 58 20a40 40 0 0 1 76 6 27 27 0 0 1 40 14 16.5 16.5 0 0 1 8 32z" fill="#fff" /></svg>
const Spark = ({ fill }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c1.4 7.6 4 10.6 12 12-8 1.4-10.6 4.4-12 12-1.4-7.6-4-10.6-12-12C8 10.6 10.6 7.6 12 0z" fill={fill} /></svg>
const FLAGS = [[8, 88, '#f58ca0'], [68, 86, '#7fb9e6'], [128, 74, '#ffce5c'], [186, 52, '#f58ca0'], [240, 22, '#7fb9e6']]
const Bunting = () => (
  <svg viewBox="0 0 300 150" aria-hidden="true">
    <path d="M0 86Q170 90 296 2" fill="none" stroke="#d9a877" strokeWidth="5" />
    {FLAGS.map(([x, y, fill]) => <path key={x} d={`M${x} ${y}l50 ${x > 100 ? -22 : 0}-18 60z`} fill={fill} strokeLinejoin="round" />)}
  </svg>
)

/**
 * What is behind a child's screen: a blue sky, or a peach one with bunting.
 * Only soft shapes, slow, and never under the letters, which keep a plain white
 * card. Nothing here can be touched, and it is all still for a phone with
 * movement turned off.
 */
export default function Scenery({ look }) {
  return (
    <div className="zph-scenery" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => <span key={n} className={`zph-fluff is-cloud-${n}`}><Cloud /></span>)}
      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={`zph-spark is-spark-${n}`}><Spark fill={look === 'sky' && n % 2 ? '#fff' : '#ffc94d'} /></span>)}
      {look === 'peach' && ['left', 'right'].map((side) => <span key={side} className={`zph-bunting is-${side}`}><Bunting /></span>)}
    </div>
  )
}
