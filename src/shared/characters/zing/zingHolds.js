/** What Zing holds, drawn as SVG markup about the point where it is held. */
import { ZING_COLOURS } from './zingMovesCore.js'

const { a, d, ink } = ZING_COLOURS

export const ZING_HOLDS = {
  // A card with a round "again" arrow.
  card: `<rect x="-84" y="-104" width="168" height="176" rx="18" fill="#fffdf6" stroke="${ink}" stroke-width="13" stroke-linejoin="round"/><g fill="none" stroke="#0b7285" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="M-38 -18A40 40 0 1 1 -22 16"/><path d="M-60 -34L-37 -12L-14 -34"/></g><path d="M-44 48H44" stroke="#b9c6d6" stroke-width="11" stroke-linecap="round"/>`,
  // Its own hand, drawn again in front of the card.
  fist: `<ellipse rx="56" ry="58" fill="${a}" stroke="${ink}" stroke-width="13"/><path d="M-39.2 22Q0 59.2 39.2 22Q22.4 52.2 0 53.4T-39.2 22Z" fill="${d}"/><path d="M17.9 -12.8H44.8M19 9.3H44.8" stroke="${ink}" stroke-width="9" stroke-linecap="round"/>`,
  watch: '<g transform="scale(.98)"><path d="M-9 -90H9V-64H-9ZM-17 -100H17V-86H-17Z" fill="#8a93a5"/><path d="M40 -64L54 -50" stroke="#8a93a5" stroke-width="13" stroke-linecap="round"/><circle r="66" fill="#2b3346"/><circle r="53" fill="#fff"/><path d="M0 -46V-37M46 0H37M0 46V37M-46 0H-37" stroke="#2b3346" stroke-width="6" stroke-linecap="round"/><path d="M0 8V-33" stroke="#e5484d" stroke-width="8" stroke-linecap="round"/><circle r="7" fill="#2b3346"/></g>',
}
