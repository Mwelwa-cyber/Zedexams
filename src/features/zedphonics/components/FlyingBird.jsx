/** Our own birds: a round body, a light belly, and two wings that beat by themselves. */
const COLOURS = [
  { body: '#5aa9f0', wing: '#2f7fcb', far: '#2a6fb1', belly: '#e6f3ff' },
  { body: '#ffc53d', wing: '#ee9b1b', far: '#d98a12', belly: '#fff6d8' },
  { body: '#f47c74', wing: '#d9534f', far: '#bf4743', belly: '#ffe9e2' },
  { body: '#7ccb62', wing: '#4ba23a', far: '#408c32', belly: '#effadf' },
  { body: '#a08af0', wing: '#7560d2', far: '#6552b8', belly: '#f0ecff' },
]

const Art = ({ className, children }) => <svg className={className} viewBox="0 0 64 50" aria-hidden="true">{children}</svg>

// Raised, with the feather tips behind; it turns about the shoulder at 32, 26.
const Wing = ({ className, fill, tips }) => (
  <Art className={`zph-wing ${className}`}>
    <path d="M38 27C39 16 33 3 19-7c-2-1.4-4 .4-3 2.4l2.5 4.6c-2.5-1.3-5-1.9-7.5-2-2-.1-2.9 1.9-1.7 3.4l4 4.8c-2-.4-4-.4-6 0-1.8.4-2.2 2.3-1 3.6C12.5 15.5 18.5 24 27 28c5 2.3 10.5 2.3 11-1z" fill={fill} />
    <path d="M31 21C28 14 24 8 18.5 3M28 24C23.5 19 18 14 12.5 11" fill="none" stroke={tips} strokeWidth="1.6" strokeLinecap="round" />
  </Art>
)

/**
 * One bird in flight, looking to the right: the far wing, the body, the near
 * wing, each a layer of its own so that a phone only moves them and never
 * draws them again. The beat is in zedphonics.css (zph-beat).
 */
export default function FlyingBird({ tint = 0 }) {
  const { body, wing, far, belly } = COLOURS[tint % COLOURS.length]
  return (
    <>
      <Wing className="is-far" fill={far} tips={far} />
      <Art className="zph-bird-round">
        <path d="M15 27C10 22 6 20.5 1.8 21c-1.4.2-1.7 1.7-.7 2.6l2.6 2.4-2.6 1.8c-1.2.8-.8 2.6.6 2.9C6 31.5 11 31.5 16 31z" fill={wing} />
        <path d="M26 40v6M35 41.5v6" stroke="#f08a2c" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M38 9.5c-3-3.5-2-7 1.5-8.5.3 2 1 3 2.5 3.8C43 3.5 44.5 3 46.5 3.2 45.5 5 45.5 7 46 9.5z" fill={body} />
        <path d="M12 28C14 16 26 7.5 39 7.5c11 0 19 7 19 16.5 0 12-11.5 19.5-24 19.5S11 38 12 28z" fill={body} />
        <path d="M26 41.5c-3-8 5-14.5 15-13.5 7 .7 12.5.5 16.2-1.5C55.5 37 45 43.5 34 43.5c-3 0-5.7-.7-8-2z" fill={belly} />
        <path d="M56.5 18.5c4 .2 6.5 2 7.3 4.3.2.7-.2 1.2-.9 1.3-2.5.5-4.8.6-7 .1z" fill="#ff9a3d" />
        <path d="M56.2 22c2.5.6 5 .7 7.5.5" fill="none" stroke="#d9731c" strokeWidth="1" strokeLinecap="round" />
        <ellipse cx="44" cy="27" rx="3.6" ry="2.3" fill="#ff8f9c" opacity=".7" />
        <g className="zph-bird-eye"><circle cx="48" cy="18.5" r="4.3" fill="#1f2347" /><circle cx="49.5" cy="16.9" r="1.6" fill="#fff" /><circle cx="46.6" cy="20.3" r=".8" fill="#fff" /></g>
      </Art>
      <Wing className="is-near-side" fill={wing} tips={body} />
    </>
  )
}
