import { pictureUrl } from '../../lib/zedphonicsContent'

/**
 * The owner's animals and friends, cut into parts that move at their joints.
 * Every part lies on the whole canvas, one under the other in one picture, back
 * to front. A part is [name, joint x %, joint y %, how far it swings in degrees].
 */
const PUPPETS = {
  tortoise: {
    ratio: 1.5, beat: 1.1,
    parts: [['far-front', 72.2, 65.6, -9], ['tail', 13.9, 70.8, 7], ['far-back', 30.6, 74, 9], ['head', 62.5, 58.3, 3], ['belly'], ['near-back', 19.8, 67.7, -9], ['near-front', 57.6, 63.5, 9], ['shell']],
  },
  hare: {
    ratio: 1.2, beat: 0.9,
    parts: [['whoosh'], ['far-ear', 77.1, 27.5, -5], ['tail', 34, 62.5, 6], ['far-hind', 38.2, 80.8, -16], ['far-front', 77.1, 71.7, 12], ['near-hind', 33, 74.2, -13], ['body'], ['near-front', 68.4, 75.4, 12], ['near-ear', 68.1, 33.3, -6]],
  },
  robot: { ratio: 0.9185, beat: 1.3, parts: [['arm', 75.3, 52.9, 13], ['body']] },
  friends: { ratio: 1.25, beat: 1.7, parts: [['body'], ['ponytail', 82.7, 20.8, 6]] },
}

export default function Puppet({ name }) {
  const { ratio, beat, parts } = PUPPETS[name]
  const src = pictureUrl(`${name}-parts`)
  return (
    <span className="zph-puppet" style={{ '--ratio': ratio }}>
      {parts.map(([part, x = 50, y = 50, swing = 0], i) => (
        <span
          key={part} className={`zph-limb ${swing ? 'zph-go is-swinging' : part === 'whoosh' ? 'zph-go is-whoosh' : ''}`} data-moves={`${name}-${part}`}
          style={{ transformOrigin: `${x}% ${y}%`, '--swing': `${swing}deg`, animationDuration: `${beat}s` }}
        >
          <img src={src} alt="" draggable="false" style={{ height: `${parts.length * 100}%`, top: `${-i * 100}%` }} />
        </span>
      ))}
    </span>
  )
}
