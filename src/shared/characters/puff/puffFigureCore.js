/**
 * Draws Puff, the purple friend, from its parts: the outline of every part at
 * a moment of an act (puffActsCore.js), and the order they are painted in.
 * Numbers only, no DOM, so the node tests can read it. Coordinates are those
 * of a 940 by 940 picture with Puff's feet at about 450, 880.
 */
import { placeAt } from './puffActsCore.js'

export const PUFF_COLOURS = {
  ink: '#26103f', main: '#9a55dc', deep: '#7a35bf', belly: '#cd9df6', light: '#ead2fd',
  brow: '#3a1763', mouth: '#5a1038', tongue: '#ff6f9c', white: '#ffffff', pupil: '#050805', shade: '#2b2f55',
}
const C = PUFF_COLOURS
/** The proportions its parts are drawn in. Blop walks in the same parts, in its own (blop/blopWalkCore.js). */
const PUFF_BUILD = { eyes: 1, tips: 1, arms: [262, 682], stalkR: 562, belly: [474, 712, 132, 74], bellyFollows: 0, trunk: (x, y) => [x, y] }

export const puffBox = (act) => (act.shiftX ? '-62 -100 1030 1030' : '-10 -10 940 940')

const round = (v) => Math.round(v * 10) / 10
const mix = (a, b, u) => a + (b - a) * u
const between = (u) => Math.max(0, Math.min(1, u))
const point = ([x, y]) => `${round(x)} ${round(y)}`
const line = (points) => `M${points.map(point).join('L')}`

function oval(x, y, a, b, turn = 0) {
  const from = `${round(x - a * Math.cos(turn))} ${round(y - a * Math.sin(turn))}`
  const to = `${round(x + a * Math.cos(turn))} ${round(y + a * Math.sin(turn))}`
  const arc = `A${round(a)} ${round(b)} ${round(turn * 57.3)} 1 0`
  return `M${from}${arc} ${to}${arc} ${from}Z`
}
/** The sliver of a circle between two angles: a highlight or a shadow. */
function sliver(x, y, r, from, to, curve = 1.22) {
  const p = (a) => `${round(x + r * Math.cos(a))} ${round(y + r * Math.sin(a))}`
  return `M${p(from)}A${r} ${r} 0 0 1 ${p(to)}A${round(r * curve)} ${round(r * curve)} 0 0 0 ${p(from)}Z`
}
const bend = (path, move) => path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => point(move(+x, +y)))
/** A pupil never leaves its eye. */
function insideEye(px, py, ex, ey, a, b) {
  const dx = (px - ex) / a
  const dy = (py - ey) / b
  const far = Math.hypot(dx, dy)
  return far > 1 ? [ex + (dx / far) * a, ey + (dy / far) * b] : [px, py]
}

const BODY = 'M470 213C325 206 210 325 202 478C198 575 206 662 246 728C286 786 366 812 452 812C586 812 696 758 727 640C741 580 743 520 737 462C722 318 612 220 470 213Z'
const BODY_LIT = 'M470 190C300 180 180 325 180 478C178 560 190 640 262 706C330 762 400 780 470 780C600 776 690 730 716 640C745 580 760 520 760 462C745 300 612 200 470 190Z'
const LEGS = {
  legL: 'M253 740L258 826Q266 882 340 884Q424 882 426 826V740Z',
  legLShade: 'M262 776Q330 812 420 812V838Q340 830 262 800Z',
  legR: 'M462 780V826Q470 884 546 884Q626 882 632 822V760Z',
  legRShade: 'M470 818H626V842Q540 846 470 838Z',
}

/** Its far hand, drawn on the front of the book and the card it holds. */
const HAND = `<g transform="rotate(-31 735 757)"><ellipse cx="735" cy="757" rx="74" ry="52" fill="${C.main}" stroke="${C.ink}" stroke-width="15"/><path d="M669 764Q700 800 740 802T800 770Q774 786 735 784T669 764Z" fill="${C.deep}"/><path d="M748 714Q790 722 799 752Q776 732 748 714Z" fill="${C.light}"/></g>`
export const PROPS = {
  pencil: `<g stroke="${C.ink}" stroke-width="13" stroke-linejoin="round"><path d="M0 0L-52 -29V29Z" fill="#ffe2b3"/><path d="M-52 -29H-222V29H-52Z" fill="#ffc21a"/><path d="M-222 -29H-246V29H-222Z" fill="#dfe5ec"/><path d="M-246 -29H-262Q-282 -29 -282 0T-262 29H-246Z" fill="#ef7f95"/></g><path d="M-58 23H-216V9H-58Z" fill="#f0a010"/><path d="M-2 0L-22 -10V10Z" fill="${C.ink}"/>`,
  book: `<g stroke="${C.ink}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"><path d="M497 690L518 652Q592 622 656 652Q684 668 690 690Q716 606 800 573L850 603L800 706L646 824L605 826L446 820Z" fill="#fff"/><path d="M690 690Q762 660 850 603L797 710L648 825L607 827Z" fill="#1766c4"/><path d="M497 690Q580 684 660 690H692L646 826L446 820Z" fill="#1f7bd8"/><path d="M657 692L606 824" fill="none"/></g><g fill="none" stroke="#c9d3e2" stroke-width="6" stroke-linecap="round"><path d="M530 668Q596 646 658 672M704 664Q742 612 806 590"/></g>${HAND}`,
  card: `<g stroke="${C.ink}" stroke-width="14" stroke-linejoin="round"><path d="M486 602H716Q732 602 732 618V788Q732 804 716 804H486Q470 804 470 788V618Q470 602 486 602Z" fill="#ffe27a"/><path d="M486 602H716Q732 602 732 618V648H470V618Q470 602 486 602Z" fill="#ff9f43"/></g><g stroke="#8a6a12" stroke-width="12" stroke-linecap="round"><path d="M510 688H684M510 724H684M510 760H620"/></g>${HAND}`,
  bulb: `<g stroke="${C.ink}" stroke-width="12" stroke-linejoin="round"><path d="M-26 34H26V58Q26 70 12 70H-12Q-26 70 -26 58Z" fill="#b9c1cf"/><path d="M-30 38Q-30 18 -46 0A58 58 0 1 1 46 0Q30 18 30 38Z" fill="#ffd34d"/></g><path d="M-26 -34Q-14 -52 8 -52" fill="none" stroke="#fff6d1" stroke-width="12" stroke-linecap="round"/><g stroke="#ffb400" stroke-width="13" stroke-linecap="round"><path d="M0 -112V-138M80 -78L99 -95M-80 -78L-99 -95"/></g>`,
}

/** What to paint for an act, back to front. `prop` is one of PROPS. */
export function puffLayers(act, colours = PUFF_COLOURS) {
  const fill = (shape, colour, inside) => ({ shape, fill: colours[colour], ...(inside && { inside }) })
  const edged = (shape, colour, width = 15) => ({ shape, fill: colours[colour], stroke: colours.ink, width })
  const stroke = (shape, colour, width = 15) => ({ shape, fill: 'none', stroke: colours[colour], width })
  /** A limb: a wide dark line with a narrower one in the friend's colour on top. */
  const limb = (shape, outer, inner) => [stroke(shape, 'ink', outer), stroke(shape, 'main', inner)]
  const has = (part) => act.has.includes(part)
  const holds = has('book') || has('card')
  const reaches = holds || Boolean(act.chin)
  // With a pencil in it the front hand is bigger, and stays behind the book.
  const small = !has('pencil')
  const wrist = [stroke('wrist', 'main', small ? 120 : 144), fill('wristShade', 'deep'), fill('wristLight', 'light'), stroke('armLine', 'ink')]
  return [
    edged('legL', 'main'), fill('legLShade', 'deep'), edged('legR', 'main'), fill('legRShade', 'deep'),
    { ...stroke('stalkL', 'ink', 58), cap: 'butt' }, stroke('stalkL', 'main', 29), stroke('stalkLShade', 'deep', 11),
    { ...stroke('stalkR', 'ink', 58), cap: 'butt' }, stroke('stalkR', 'main', 29), stroke('stalkRShade', 'deep', 11),
    edged('tipL', 'deep'), fill('tipLLit', 'main', 'tipL'), fill('tipLLight', 'light', 'tipL'),
    edged('tipR', 'deep'), fill('tipRLit', 'main', 'tipR'), fill('tipRLight', 'light', 'tipR'),
    ...(has('pointer') ? limb('finger', 66, 36) : []),
    ...(has('arms') ? [...limb('armL', 110, 80), ...limb('armR', 110, 80)] : []),
    ...(has('pointer') ? [...limb('thumb', 52, 24), edged('palm', 'ink', 30), fill('palm', 'main')] : []),
    ...(holds ? limb('farArm', 100, 70) : []),
    edged('body', 'main'), { ...fill('bodyShade', 'deep', 'body'), evenodd: true }, stroke('rim', 'light', 11), fill('belly', 'belly', 'body'),
    ...(reaches ? [...limb('frontArm', small ? 147 : 171, small ? 117 : 141), fill('shoulder', 'main', 'body'), stroke('bodyEdge', 'ink')] : []),
    edged('eyeL', 'white', 13), fill('pupilL', 'pupil', 'eyeL'), fill('glintL', 'white'),
    edged('eyeR', 'white', 13), fill('pupilR', 'pupil', 'eyeR'), fill('glintR', 'white'),
    stroke('browL', 'brow', 23), stroke('browR', 'brow', 23), edged('mouth', 'mouth', 12), fill('tongue', 'tongue', 'mouth'),
    ...(has('pencil') ? [{ prop: 'pencil' }] : []),
    ...(reaches && !small ? wrist : []),
    ...(has('book') ? [{ prop: 'book' }] : []),
    ...(has('card') ? [{ prop: 'card' }, ...limb('tap', 62, 33)] : []),
    ...(reaches && small ? wrist : []),
    ...(has('bulb') ? [{ prop: 'bulb' }] : []),
    ...(small ? [stroke('knuckles', 'ink', 9)] : []),
  ]
}

/** The arm that reaches across its front: to the page, the card or its chin. */
function reachingArm(out, p, body, { small, chin, card, handY }) {
  const u = between(p.U0)
  const r = small ? 66 : 78
  const tucked = chin || card ? u * u : u
  const sink = (p.top - 205) * 0.4
  const S = [mix(p.hx, 262, tucked), mix(handY, 610 + sink, tucked)]
  const E = [mix(p.hx, 222, tucked), mix(handY, 716, tucked)]
  const H = [p.hx, handY]
  const wristAt = [mix(H[0], 250, u), mix(H[1], H[1] + 30, u)]
  const middle = []
  for (let i = 0; i <= 14; i++) {
    const s = i / 14
    const w = [(1 - s) ** 3, 3 * s * (1 - s) ** 2, 3 * s * s * (1 - s), s ** 3]
    middle.push([0, 1].map((k) => w[0] * S[k] + w[1] * E[k] + w[2] * wristAt[k] + w[3] * H[k]))
  }
  out.frontArm = line(middle)
  if (u > 0.02) {
    const grown = Math.min(1, u * (chin ? 2.6 : 1.4))
    out.shoulder = oval(S[0] + 26 * u, S[1] - 20 * u, (r + (chin ? 44 : 26)) * grown, (r + 14) * grown)
    if (u > 0.3) out.shoulder += oval((S[0] + H[0]) / 2 - 6, Math.min(S[1], H[1]) - r + 36, Math.max(10, (H[0] - S[0]) / 2 + 8), 46)
    out.bodyEdge = body('M330 252C250 310 206 392 202 478C200 502 200 524 201 540')
  }
  out.wrist = line(middle.slice(u > 0.5 ? 8 : 12))

  const outline = []
  if (u > 0.4) {
    for (let i = 1; i < 14; i++) {
      const dx = middle[i + 1][0] - middle[i - 1][0]
      const dy = middle[i + 1][1] - middle[i - 1][1]
      const long = Math.hypot(dx, dy) || 1
      outline.push([middle[i][0] - (dy / long) * r, middle[i][1] + (dx / long) * r])
    }
  }
  const around = (a) => [H[0] + r * Math.cos(a), H[1] + r * Math.sin(a)]
  for (let a = Math.PI / 2; a >= -Math.PI / 2 - 0.001; a -= Math.PI / 14) outline.push(around(a))
  // Resting, the hand is a whole ball; reaching, its top runs into the arm.
  const eased = between(u * 1.6)
  const open = eased * eased * (3 - 2 * eased)
  for (let i = 1; i <= 12; i++) {
    const s = i / 12
    const ball = around(-Math.PI / 2 - Math.PI * s)
    const arm = [H[0] - r * 1.05 * s, H[1] - r + 26 * s * s]
    outline.push([mix(ball[0], arm[0], open), mix(ball[1], arm[1], open)])
  }
  out.armLine = line(outline)
  out.wristShade = sliver(H[0], H[1], r - 7, 0.15, u > 0.5 ? 1.6 : 2.9, 1.25)
  out.wristLight = sliver(H[0], H[1], r - 8, -1.75, -0.1)
  if (small) {
    out.knuckles = `M${round(H[0] + r * 0.2)} ${round(H[1] - 14)}H${round(H[0] + r * 0.72)}M${round(H[0] + r * 0.22)} ${round(H[1] + 14)}H${round(H[0] + r * 0.68)}`
  }
}

/** The hand at its side with one finger out, to the side or straight up. */
function pointingHand(out, p, up) {
  const { ax: x, ay: y, fin } = p
  const angle = (p.fa * Math.PI) / 180
  const long = 118 * Math.max(0, fin)
  const shown = fin > 0.42
  if (fin > 0.12) out.palm = oval(x, y, mix(40, 55, Math.min(1, fin)), mix(40, 52, Math.min(1, fin)))
  if (!shown) return
  out.finger = line([[x, y - 8], [x + long * Math.cos(angle), y - 8 + long * Math.sin(angle)]])
  out.thumb = up ? line([[x + 16, y - 8], [x + 58, y - 34]]) : line([[x + 4, y - 22], [x - 24, y - 58]])
  out.knuckles = `M${round(x - 20)} ${round(y + 12)}q26 -4 34 8M${round(x - 14)} ${round(y + 34)}q22 -6 30 4`
}

/** The same place with the mouth that is speaking (guidedLessons/player/talk.js), and a body that goes along with it. */
function speaking(p, said) {
  if (!said) return p
  const { share, wide, open } = said
  const round = between((0.86 - wide) / 0.3)
  const to = (from, value) => mix(from, value, share)
  return {
    ...p,
    mw: to(p.mw, 62 * wide),
    mu: to(p.mu, mix(mix(40, 14, open), mix(34, -84, open), round)),
    ml: to(p.ml, mix(40, 40 + (88 - 26 * round) * open, between(open * 4))),
    op: to(p.op, between(open * 1.7)),
    top: p.top - 11 * said.nod,
    lean: p.lean + 7 * said.lean,
    br: p.br + 9 * said.brow,
    lx: p.lx + 9 * said.feeler, rx: p.rx + 8 * said.feeler,
  }
}

/** Every outline of an act at time t. A part that is out of sight is ''. */
export function puffShapes(act, t, said = null) {
  const has = (part) => act.has.includes(part)
  const p = speaking(act.placeAt?.(t) ?? placeAt(act, t), said)
  const build = act.build ?? PUFF_BUILD
  const { top, lean, elx, ely, erx, ery } = p
  const atChin = Boolean(act.chin) && t >= act.chin[0] && t < act.chin[1]
  const out = { ...LEGS }
  for (const { shape } of puffLayers(act)) if (shape) out[shape] ??= ''

  const [w0, w1] = act.write ?? [0, 0]
  const writing = t > w0 && t < w1 ? Math.sin(((t - w0) / (w1 - w0)) * Math.PI) : 0
  const pencilY = p.ty0 + Math.sin(t * 34) * 5 * writing
  const handY = p.hy + Math.sin(t * 34) * 3 * writing

  // The body stretches and leans from the feet up.
  const move = (px, py) => {
    const [x, y] = build.trunk(px, py)
    const h = Math.max(0, (820 - py) / 607)
    return [x + lean * h, y + (top - 205) * Math.min(1, h)]
  }
  const body = (path) => bend(path, move)

  const stalk = (from, to, bow) => `M${round(from[0])} ${round(from[1] + 10)}Q${round(from[0] - bow * 2)} ${round((from[1] + to[1]) / 2 - 4)} ${point(to)}`
  const stalkL = move(405, 226)
  const stalkR = move(build.stalkR, 228)
  out.stalkL = stalk(stalkL, [p.lx + 14, p.ly + 24], -8)
  out.stalkR = stalk(stalkR, [p.rx - 18, p.ry + 22], 8)
  out.stalkLShade = stalk([stalkL[0] - 9, stalkL[1]], [p.lx + 5, p.ly + 24], -8)
  out.stalkRShade = stalk([stalkR[0] + 9, stalkR[1]], [p.rx - 9, p.ry + 22], 8)
  for (const [name, x, y] of [['tipL', p.lx, p.ly], ['tipR', p.rx, p.ry]]) {
    const big = build.tips
    out[name] = oval(x, y, 60 * big, 60 * big)
    out[`${name}Lit`] = oval(x, y - 13 * big, 60 * big, 58 * big)
    out[`${name}Light`] = sliver(x, y, round(51 * big), -2.75, -0.25)
  }

  out.body = body(BODY)
  out.bodyShade = out.body + body(BODY_LIT)
  out.rim = body('M222 452C234 330 316 238 442 229') + body('M500 229C612 236 690 318 714 436')
  const [bellyX, bellyY, ...bellySize] = build.belly
  out.belly = oval(bellyX + lean * 0.2 + (elx - 360) * build.bellyFollows, bellyY + (top - 205) * 0.15, ...bellySize)

  const holds = has('book') || has('card')
  if (holds || atChin) reachingArm(out, p, body, { small: !has('pencil'), chin: atChin, card: has('card'), handY })
  if (holds) {
    out.farArm = `M714 ${round(604 + (top - 205) * 0.4)}C790 ${round(622 + p.by * 0.6)} ${round(838 + p.bx)} ${round(690 + p.by)} ${round(764 + p.bx)} ${round(748 + p.by)}`
  }
  const sideArm = (from, x, y) => `M${round(from + lean * 0.4)} ${round(606 + (top - 205) * 0.4)}Q${round((from + x) / 2)} ${round((606 + y) / 2 - 6)} ${round(x)} ${round(y)}`
  if (has('arms')) {
    if (!atChin) out.armL = sideArm(build.arms[0], p.ax, p.ay)
    out.armR = sideArm(build.arms[1], p.bxx, p.byy)
  }
  if (has('pointer') && !atChin) pointingHand(out, p, has('up'))

  const sinceBlink = t - act.blink
  const lids = said?.blink ? 0.2 : sinceBlink > 0 && sinceBlink < 0.18 ? 1 - 0.95 * Math.sin((sinceBlink / 0.18) * Math.PI) : 1
  const eye = (side, x, y, a, b, turn, pupilAt, pupil, glint) => {
    if (lids < 0.42) {
      const half = (side === 'L' ? 66 : 62) * build.eyes
      const lid = `Q${round(x)} ${round(y - 14)}`
      out[`eye${side}`] = `M${round(x - half)} ${round(y + 34)}${lid} ${round(x + half)} ${round(y + 34)}${lid} ${round(x - half)} ${round(y + 34)}Z`
      return
    }
    out[`eye${side}`] = oval(x, y + (1 - lids) * 26, a, b * lids, turn)
    out[`pupil${side}`] = oval(...pupilAt, ...pupil)
    if (lids > 0.55) out[`glint${side}`] = oval(pupilAt[0] - glint[0], pupilAt[1] - 31, glint[1], glint[2])
  }
  const e = build.eyes
  eye('L', elx, ely, 82 * e, 98 * e, -0.06, insideEye(p.plx, p.ply, elx, ely, 36 * e, 46 * e), [55 * e, 63 * e], [25, 16, 17])
  eye('R', erx, ery, 77 * e, 97 * e, 0.06, insideEye(p.prx, p.pry, erx, ery, 35 * e, 44 * e), [50 * e, 60 * e], [20, 15, 16])

  const { br, nar, mx, my, mw, mu, ml, op } = p
  const brow = (x, y, [a, b, c]) => `M${point([x + a[0] * e, y + a[1] * e])}Q${point([x + b[0] * e, y + b[1] * e])} ${point([x + c[0] * e, y + c[1] * e])}`
  out.browL = brow(elx, ely - br, [[-34, -124], [2 + 4 * nar, -158 + 6 * nar], [36 + 8 * nar, -140 + 22 * nar]])
  out.browR = brow(erx, ery - br, [[-36 - 8 * nar, -142 + 22 * nar], [2 - 4 * nar, -152 + 6 * nar], [30, -121]])
  const lipY = round(my + ml * mix(0.67, 0.95, op))
  out.mouth = `M${round(mx - mw)} ${round(my)}Q${round(mx)} ${round(my + mu)} ${round(mx + mw)} ${round(my - 2 * op)}C${round(mx + mw * mix(0.4, 0.95, op))} ${lipY} ${round(mx - mw * mix(0.4, 0.8, op))} ${lipY} ${round(mx - mw)} ${round(my)}Z`
  if (op > 0.05) out.tongue = oval(mx + 2, my + ml * 0.86, mw * 0.75, ml * 0.42)

  if (has('card') && p.fin > 0.3) {
    const angle = (p.fa * Math.PI) / 180
    const from = [p.hx + 14, handY - 16]
    out.tap = line([from, [from[0] + 128 * p.fin * Math.cos(angle), from[1] + 128 * p.fin * Math.sin(angle)]])
  }

  const held = `translate(${round(p.bx)} ${round(p.by)})`
  out.props = {
    pencil: `translate(${round(p.tx)} ${round(pencilY)}) rotate(${round(p.an)})`,
    book: held,
    card: `${held} rotate(${round(p.cr)} 735 757)`,
    bulb: `translate(${round(p.ax + 26)} ${round(p.ay - 262)}) rotate(6) scale(${bulbSize(t - act.lit)})`,
  }
  out.whole = `translate(${act.shiftX ?? 0} ${round(-p.hop)}) rotate(${round(p.rot)} 450 880)`
  return out
}

/** Pops up a little too big, settles, and glows for a moment. */
function bulbSize(since) {
  const u = since / 0.2
  let size = 1 + 0.035 * Math.sin(since * 9) * Math.max(0, 1 - since)
  if (!(u > 0)) size = 0
  else if (u < 0.6) size = (u / 0.6) * 1.16
  else if (u < 1) size = 1.16 - ((u - 0.6) / 0.4) * 0.16
  return Math.round(size * 100) / 100
}
