/**
 * Blop, the green friend, popping up from behind the top edge of a card: two
 * hands on the edge, up it comes, a look at the card, a wave, and then it leans
 * there, still. The card gives it its place (BottomSheet's `topper`).
 *
 * One small drawing moved by CSS (blopPeek.css), with nothing to fetch, because
 * the card is on screen before anything loaded later could arrive. The outlines
 * are those of the Blop in the other places (BlopFriend.jsx), above the edge only.
 */
import './blopPeek.css'

const INK = '#23381a'
const SKIN = '#a5d43c'
const SHADE = '#74b52b'
const LIGHT = '#eff9c6'
// The card's top edge, in the drawing. Below it only the hands are painted.
const EDGE = 628
const BODY = 'M469 213C336 206 231 325 224 478C220 575 227 653 264 709C301 758 374 780 452 780C575 780 676 734 704 634C717 580 719 520 713 462C699 318 599 220 469 213Z'
const BODY_LIT = 'M469 190C313 180 204 325 204 478C202 560 213 634 279 690C341 738 405 753 469 753C588 750 670 711 694 634C720 580 734 520 734 462C720 300 599 200 469 190Z'
const MOUTH = 'M408 522Q470 538 532 520C526 601 423 601 408 522Z'
const LEFT_EYE = { cx: 356, cy: 412, rx: 74, ry: 88, transform: 'rotate(-3 356 412)' }
const RIGHT_EYE = { cx: 578, cy: 414, rx: 69, ry: 87, transform: 'rotate(3 578 414)' }

function Hand() {
  return (
    <>
      <ellipse rx="58" ry="48" fill={SKIN} stroke={INK} strokeWidth="15" />
      <path d="M-20 6V34M12 6V34" stroke={INK} strokeWidth="9" />
    </>
  )
}

function Feeler({ stalk, shade, x, y }) {
  return (
    <>
      <path d={stalk} stroke={INK} strokeWidth="48" strokeLinecap="butt" />
      <path d={stalk} stroke={SKIN} strokeWidth="24" />
      <path d={shade} stroke={SHADE} strokeWidth="9" />
      <circle cx={x} cy={y} r="48" fill={SKIN} stroke={INK} strokeWidth="15" />
      <path d={`M${x - 38} ${y - 16}A41 41 0 0 1 ${x + 39} ${y - 10}A50 50 0 0 0 ${x - 38} ${y - 16}Z`} fill={LIGHT} />
    </>
  )
}

export default function BlopPeek() {
  return (
    <svg className="blop-peek" viewBox="0 0 940 690" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <clipPath id="blop-peek-edge"><path d={`M-200 -300H1140V${EDGE}H-200Z`} /></clipPath>
      <clipPath id="blop-peek-body"><path d={BODY} /></clipPath>
      <clipPath id="blop-peek-mouth"><path d={MOUTH} /></clipPath>
      <clipPath id="blop-peek-eye-l"><ellipse {...LEFT_EYE} /></clipPath>
      <clipPath id="blop-peek-eye-r"><ellipse {...RIGHT_EYE} /></clipPath>
      <g clipPath="url(#blop-peek-edge)">
        <g className="blop-peek-all">
          <g className="blop-peek-feelers">
            <Feeler stalk="M409 236Q425 201 366 184" shade="M400 236Q416 201 357 184" x={352} y={160} />
            <Feeler stalk="M544 238Q528 204 570 188" shade="M553 238Q537 204 579 188" x={588} y={166} />
          </g>
          <g className="blop-peek-arm">
            <path d="M640 606Q726 499 812 404" stroke={INK} strokeWidth="128" />
            <path d="M640 606Q726 499 812 404" stroke={SKIN} strokeWidth="93" />
          </g>
          <path d={BODY} fill={SKIN} stroke={INK} strokeWidth="15" />
          <path d={BODY + BODY_LIT} fill={SHADE} fillRule="evenodd" clipPath="url(#blop-peek-body)" />
          <path d="M242 452C253 330 328 238 443 229M496 229C599 236 670 318 692 436" stroke={LIGHT} strokeWidth="11" />
          <g className="blop-peek-eyes">
            <ellipse {...LEFT_EYE} fill="#fff" stroke={INK} strokeWidth="13" />
            <ellipse {...RIGHT_EYE} fill="#fff" stroke={INK} strokeWidth="13" />
            <g clipPath="url(#blop-peek-eye-l)">
              <g className="blop-peek-look"><ellipse cx="384" cy="418" rx="49" ry="56" fill="#050805" /><circle cx="359" cy="387" r="16" fill="#fff" /></g>
            </g>
            <g clipPath="url(#blop-peek-eye-r)">
              <g className="blop-peek-look"><ellipse cx="548" cy="418" rx="45" ry="54" fill="#050805" /><circle cx="528" cy="387" r="15" fill="#fff" /></g>
            </g>
          </g>
          <path d="M325 292Q358 262 388 278M546 278Q580 269 605 297" stroke="#3a5a1e" strokeWidth="23" />
          <path d={MOUTH} fill="#5a1038" stroke={INK} strokeWidth="12" />
          <ellipse cx="472" cy="596" rx="46" ry="36" fill="#ff6f9c" clipPath="url(#blop-peek-mouth)" />
        </g>
      </g>
      <g transform={`translate(238 ${EDGE})`}><g className="blop-peek-hand"><Hand /></g></g>
      <g transform={`translate(694 ${EDGE})`}><g className="blop-peek-hand is-waving"><Hand /></g></g>
    </svg>
  )
}
