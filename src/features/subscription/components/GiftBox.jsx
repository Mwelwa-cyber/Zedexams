/**
 * GiftBox — the shaking box a gift comes in. One press opens it: the lid flies
 * off, a paper comes up out of the box, and then the pop-up shows what the gift
 * is. The whole drawing and the words under it are one button, so a press that
 * lands near the box counts too. The moving parts are in teacherGift.css.
 */
import '../teacherGift.css'

// Where each piece of paper lands, how far it turns, and its colour. Fixed, so
// the same burst is drawn every time.
const BITS = [
  [-132, -150, -200, 'a'], [-96, -210, 160, 'b'], [-58, -176, -120, 'c'], [-24, -236, 220, 'd'],
  [18, -196, -180, 'a'], [52, -238, 140, 'b'], [92, -182, -240, 'c'], [134, -146, 200, 'd'],
  [-154, -70, 120, 'c'], [-116, -106, -160, 'd'], [118, -98, 180, 'a'], [156, -62, -140, 'b'],
  [-74, -128, 90, 'b'], [76, -132, -90, 'd'],
]

export function GiftBurst() {
  return (
    <div className="zt-gift-burst" aria-hidden="true">
      {BITS.map(([x, y, turn, tone]) => (
        <i key={`${x}${y}`} className={`is-${tone}`} style={{ '--x': `${x}px`, '--y': `${y}px`, '--turn': `${turn}deg` }} />
      ))}
    </div>
  )
}

export default function GiftBox({ opening, onOpen, buttonRef }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onOpen}
      // Stays in place and keeps the focus while it opens.
      aria-disabled={opening || undefined}
      className={`zt-gift-box bg-transparent shadow-none${opening ? ' is-opening' : ''}`}
    >
      <svg viewBox="0 0 240 232" width="240" height="232" aria-hidden="true" focusable="false">
        <ellipse className="zt-gift-shadow" cx="120" cy="222" rx="92" ry="8" />
        <g className="zt-gift-whole">
          <path className="zt-gift-inside" d="M46 92h148l12 16H34z" />
          <g className="zt-gift-paper">
            <rect className="zt-gift-sheet" x="72" y="104" width="96" height="100" rx="6" />
            <rect className="zt-gift-head" x="84" y="117" width="48" height="8" rx="4" />
            <path className="zt-gift-lines" d="M84 138h72M84 152h72M84 166h50" />
          </g>
          <rect className="zt-gift-front" x="34" y="104" width="172" height="116" rx="9" />
          <path className="zt-gift-side" d="M164 104h33a9 9 0 0 1 9 9v98a9 9 0 0 1-9 9h-33z" />
          <rect className="zt-gift-ribbon" x="107" y="104" width="26" height="116" />
          <g className="zt-gift-lid">
            <path className="zt-gift-tail" d="M114 66 92 50l-7 15 24 9zM126 66l22-16 7 15-24 9z" />
            <path className="zt-gift-ribbon" d="M118 66C102 64 70 58 68 40c-1-14 14-19 25-11 12 8 21 24 25 37zM122 66c16-2 48-8 50-26 1-14-14-19-25-11-12 8-21 24-25 37z" />
            <path className="zt-gift-loop" d="M112 59c-8-2-27-8-28-17-1-6 5-8 10-4 8 5 14 14 18 21zM128 59c8-2 27-8 28-17 1-6-5-8-10-4-8 5-14 14-18 21z" />
            <rect className="zt-gift-top" x="22" y="74" width="196" height="38" rx="8" />
            <path className="zt-gift-side" d="M172 74h38a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8h-38z" />
            <rect className="zt-gift-ribbon" x="105" y="74" width="30" height="38" />
            <rect className="zt-gift-knot" x="108" y="55" width="24" height="21" rx="8" />
          </g>
        </g>
      </svg>
      <span className="zt-gift-hint">Press the box to open it</span>
    </button>
  )
}
