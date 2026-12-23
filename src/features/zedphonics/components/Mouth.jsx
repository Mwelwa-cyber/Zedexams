/** A mouth that opens and shuts: it is the child's turn to say it. Our own drawing. */
export default function Mouth() {
  return (
    <svg className="zph-mouth" viewBox="0 0 100 84" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 26Q4 42 8 58M92 26q4 16 0 32" stroke="#ff5c39" strokeWidth="6" className="zph-mouth-says" />
      <g className="zph-mouth-moves">
        <path d="M50 20C42 8 28 10 18 40c10 30 54 30 64 0C72 10 58 8 50 20Z" fill="#f0556f" stroke="#a52f47" strokeWidth="3" />
        <path d="M27 40q23-13 46 0-6 21-23 21T27 40Z" fill="#6b1a2b" />
        <path d="M31 38q19-9 38 0l-4 6H35z" fill="#fff" />
        <path d="M37 55q13-10 26 0-5 6-13 6t-13-6Z" fill="#ff9aa9" />
      </g>
    </svg>
  )
}
