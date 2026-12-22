const COLOURS = ['#6cb2ff', '#ffc542', '#ef5a5f', '#8fcf4a']

/** One small bird. In the game its letters hang under its feet. */
export default function Bird({ tint = 0 }) {
  const fill = COLOURS[tint % COLOURS.length]
  return (
    <svg className="zph-bird-body" viewBox="0 0 60 44" fill="none" stroke="#2b2d51" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true">
      <path d="M24 34v10M36 34v10" strokeLinecap="round" />
      <path d="M14 24 4 17l3 11z" fill={fill} />
      <ellipse cx="30" cy="26" rx="16" ry="11" fill={fill} />
      <path className="zph-flap" d="M20 24q6-20 18-3z" fill="#fff" />
      <circle cx="44" cy="17" r="8" fill={fill} />
      <path d="M51 15l7 2.5-7 3z" fill="#ff9a3d" strokeWidth="2" />
      <circle cx="46" cy="15" r="1.8" fill="#2b2d51" stroke="none" />
    </svg>
  )
}
