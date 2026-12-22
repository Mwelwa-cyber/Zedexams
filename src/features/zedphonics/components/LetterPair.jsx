/**
 * A capital and its small letter. Capital M is drawn: in the reading font its
 * middle stops halfway, and children are taught to bring it down to the line.
 */
const BIG_M = 'M917 275 1260 1460H1517L1397 1170L1065 0H770L436 1170L315 1460H575ZM220 1460H485L449 1205L420 0H150Q156 42 162.0 141.5Q168 241 175.0 375.0Q182 509 188.5 657.5Q195 806 200.5 948.0Q206 1090 210.5 1206.0Q215 1322 217.5 1391.0Q220 1460 220 1460ZM1680 0H1410L1385 1205L1340 1460H1610Q1615 1297 1622.0 1115.0Q1629 933 1636.5 754.0Q1644 575 1651.5 420.0Q1659 265 1666.5 154.5Q1674 44 1680 0Z'

export default function LetterPair({ letter }) {
  if (letter !== 'm') return <>{letter.toUpperCase()}{letter}</>
  return (
    <span className="zph-pair" role="img" aria-label="Capital M and small m">
      <svg viewBox="150 0 1555 1460" fill="currentColor" aria-hidden="true">
        <path transform="matrix(1 0 0 -1 0 1460)" d={BIG_M} />
      </svg>
      m
    </span>
  )
}
