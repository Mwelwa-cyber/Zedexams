/**
 * What Puff, the purple friend, does in the notes: a list of places its parts
 * pass through, for each act. puffFigureCore.js draws the parts.
 *
 * `example` follows the owner's own clip of Puff writing in its notebook, one
 * place per picture; the other acts move the same parts the same way.
 *
 * A place:
 *   top lean        head height (smaller is taller), lean from the feet up
 *   lx ly rx ry     the two feelers
 *   elx … ery       eyes         plx … pry   pupils
 *   br nar          brows: lifted, drawn in
 *   mx my mw mu ml  mouth: centre, half width, upper and lower lip
 *   op              mouth open, 0 to 1
 *   bx by cr        what it holds: moved right, down, turned
 *   tx ty0 an       pencil tip and angle
 *   hx hy U0        front hand, and how far that arm reaches across, 0 to 1
 *   ax ay           hand at its side
 *   bxx byy         its other hand
 *   hop             height off the ground
 *   fin fa          finger out, 0 to 1, and its angle
 *   rot             the whole figure, turned about the feet
 */
export const PLACES = [
  'top', 'lean', 'lx', 'ly', 'rx', 'ry', 'elx', 'ely', 'erx', 'ery', 'plx', 'ply', 'prx', 'pry', 'br', 'nar',
  'mx', 'my', 'mw', 'mu', 'ml', 'op', 'bx', 'by', 'cr', 'tx', 'ty0', 'an', 'hx', 'hy', 'U0', 'ax', 'ay', 'bxx', 'byy', 'fin', 'fa', 'rot', 'hop',
]

// The clip, picture by picture: seconds, pull (0 = comes to rest there), then:
const CLIP_COLUMNS = [
  'top', 'lean', 'lx', 'ly', 'rx', 'ry', 'elx', 'ely', 'erx', 'ery', 'plx', 'ply', 'prx', 'pry', 'br',
  'mx', 'my', 'mw', 'mu', 'ml', 'op', 'bx', 'by', 'tx', 'ty0', 'an', 'hx', 'hy', 'U0',
]
const CLIP = [
  [0, 0, 205, 0, 339, 114, 641, 133, 383, 412, 608, 418, 417, 420, 573, 421, 0, 492, 532, 56, 50, 50, 0, 0, 0, 272, 712, 58, 185, 662, 0],
  [0.13, 0.7, 202, 0, 318, 111, 641, 134, 396, 448, 618, 460, 433, 492, 609, 506, 6, 500, 578, 50, 44, 44, 0, -14, 15, 309, 757, 58, 205, 702, 0.12],
  [0.27, 0.8, 204, 1, 326, 112, 645, 137, 405, 460, 624, 481, 441, 506, 617, 524, 12, 509, 592, 46, 38, 38, 0, -15, 15, 372, 756, 56, 268, 698, 0.7],
  [0.42, 0.8, 212, 3, 345, 114, 656, 148, 414, 472, 632, 498, 447, 515, 623, 538, 18, 513, 600, 42, 34, 34, 0, -14, 17, 446, 752, 52, 326, 704, 1],
  [0.6, 0.5, 210, 5, 356, 106, 662, 147, 418, 474, 634, 500, 446, 514, 622, 539, 18, 516, 604, 42, 34, 34, 0, -15, 17, 474, 734, 44, 344, 706, 1],
  [0.98, 0.5, 206, 9, 371, 102, 671, 152, 426, 470, 640, 494, 470, 503, 650, 530, 18, 526, 600, 42, 34, 34, 0, -14, 17, 520, 712, 43, 392, 700, 1],
  [1.14, 0.7, 202, 8, 374, 95, 669, 146, 428, 454, 636, 476, 468, 490, 641, 518, 14, 527, 580, 42, 36, 38, 0.05, -14, 12, 478, 736, 46, 352, 694, 1],
  [1.28, 0.9, 188, 6, 368, 87, 656, 140, 423, 398, 632, 430, 460, 434, 630, 466, -4, 512, 518, 44, 20, 66, 0.7, -14, 5, 352, 712, 56, 252, 662, 0.2],
  [1.42, 0.9, 181, 6, 353, 91, 646, 127, 413, 366, 630, 376, 453, 354, 602, 358, -14, 525, 468, 58, 16, 100, 1, -9, 2, 280, 668, 58, 208, 611, 0],
  [1.62, 0.8, 180, 1, 329, 98, 630, 114, 396, 362, 619, 371, 438, 351, 588, 351, -14, 510, 460, 64, 16, 116, 1, -2, -4, 253, 640, 58, 185, 585, 0],
  [1.86, 0.7, 190, -1, 327, 98, 629, 112, 384, 386, 610, 392, 421, 384, 575, 384, -8, 496, 492, 62, 22, 100, 0.9, -2, -5, 260, 676, 58, 184, 624, 0],
  [2.1, 0, 205, 0, 339, 114, 641, 133, 383, 412, 608, 418, 417, 420, 573, 421, 0, 492, 532, 56, 50, 50, 0, 0, 0, 272, 712, 58, 185, 662, 0],
]
const NOWHERE = { nar: 0, cr: 0, fin: 0, fa: 0, rot: 0, ax: 172, ay: 690, bxx: 764, byy: 694, hop: 0 }
const clip = CLIP.map(([, , ...row]) => ({ ...NOWHERE, ...Object.fromEntries(CLIP_COLUMNS.map((name, i) => [name, row[i]])) }))

/** Standing still, looking at the child. */
const rest = clip[0]
/** Looking down at what it holds. */
const down = { ...clip[3], bx: 0, by: 6 }
const glad = { mx: 492, my: 520, mw: 60, mu: 16, ml: 92, op: 1 }

/** The whole face moved right and down, with the eyes looking further that way. */
const face = (p, x, y, lookX = 0, lookY = 0) => ({
  ...p,
  elx: p.elx + x, erx: p.erx + x, mx: p.mx + x, plx: p.plx + x + lookX, prx: p.prx + x + lookX,
  ely: p.ely + y, ery: p.ery + y, my: p.my + y, ply: p.ply + y + lookY, pry: p.pry + y + lookY,
})
const look = (p, x, y) => ({ ...p, plx: p.plx + x, prx: p.prx + x, ply: p.ply + y, pry: p.pry + y })
/** Only the face of a place, moved. */
const FACE = ['elx', 'ely', 'erx', 'ery', 'plx', 'ply', 'prx', 'pry', 'mx', 'my', 'mw', 'mu', 'ml', 'op']
const faceOf = (p, x, y) => { const f = face(p, x, y); return Object.fromEntries(FACE.map((k) => [k, f[k]])) }
/** Gentle and serious: a small smile, brows a little drawn in. */
const calm = (y = 0) => ({ my: 530 + y, mw: 42, mu: 28, ml: 28, op: 0, nar: 0.55 })

const thinking = {
  ...rest, top: 203, elx: 400, ely: 398, erx: 624, ery: 406, plx: 414, ply: 372, prx: 606, pry: 376,
  mx: 506, my: 508, mw: 34, mu: 14, ml: 14, hx: 452, hy: 612, U0: 1, nar: 1, ax: 184, ay: 664, lx: 340, rx: 642, ly: 108, ry: 126,
}
const pointing = {
  ...face(rest, -26, 22, -22, 24), mw: 46, mu: 38, ml: 38, top: 208, lean: -14, ax: 62, ay: 606, fin: 1, fa: 172, lx: 312, rx: 614, br: 6,
}
const cheering = { ...rest, ...glad, br: 16 }
const fingerUp = { ...rest, ...glad, fin: 1, fa: -84 }

/**
 * has       the parts this act needs on top of the body and face
 * blink     when it blinks, in seconds
 * keys      [seconds, pull, place]
 * write     the seconds in which the pencil makes small strokes
 * chin      the seconds in which its hand is at its chin
 * lit       when the light bulb comes on
 * still     the moment to show when it may not move, if not the end
 * shiftX    moved right in a wider picture, to leave room for the pointing arm
 */
export const PUFF_ACTS = {
  /** Writes in its notebook, looks up and smiles. */
  example: { has: ['book', 'pencil'], write: [0.55, 1.05], blink: 1.08, keys: CLIP.map(([t, pull], i) => [t, pull, clip[i]]) },

  /** Leans over, points at the part and taps twice, then looks at the child. */
  check: {
    has: ['arms', 'pointer'], shiftX: 92, blink: 1.38,
    keys: [
      [0, 0, rest],
      [0.18, 0.6, { ...face(rest, 10, 18, 4, 12), top: 217, lean: 8, ax: 196, ay: 668, rot: 3, lx: 350, rx: 652, ly: 122, ry: 140 }],
      [0.42, 0.9, { ...pointing, ax: 52, fin: 1.1, rot: -9 }],
      [0.56, 0.5, { ...pointing, ax: 74, fin: 0.98, rot: -7, lx: 306, rx: 610 }],
      [0.72, 0.7, { ...pointing, ax: 48, fin: 1.06, rot: -9, lx: 314, rx: 616 }],
      [0.86, 0.7, { ...pointing, ax: 78, fin: 1, rot: -7 }],
      [1.0, 0.7, { ...pointing, ax: 48, fin: 1.06, rot: -9, lx: 314, rx: 616 }],
      [1.2, 0.5, { ...pointing, rot: -8 }],
      [1.48, 0.7, { ...pointing, ...faceOf(rest, -12, -6), rot: -6, lx: 324, rx: 626, top: 200 }],
      [1.8, 0, { ...pointing, ...faceOf(rest, -12, 0), rot: -6, lx: 326, rx: 628, br: 0 }],
    ],
  },

  /** Hand to the chin, eyes drift one way and the other, then a finger goes up. */
  ponder: {
    has: ['arms', 'pointer', 'up'], chin: [0.15, 1.93], still: 1.1, blink: 1.62,
    keys: [
      [0, 0, { ...rest, hx: 184, hy: 676 }],
      [0.15, 0.6, { ...face(rest, 4, 12, 0, 6), top: 213, hx: 184, hy: 664, ax: 184, ay: 664 }],
      [0.5, 0.8, { ...thinking, rot: 2.5 }],
      [0.95, 0.5, { ...thinking, plx: 372, ply: 356, prx: 566, pry: 358, rot: 5, hy: 606, lx: 352, rx: 654, ly: 104, ry: 132 }],
      [1.1, 0.4, { ...thinking, plx: 374, ply: 354, prx: 568, pry: 356, rot: 5, hy: 616, lx: 354, rx: 656, ly: 104, ry: 134 }],
      [1.5, 0.5, { ...thinking, plx: 440, ply: 352, prx: 634, pry: 358, rot: 3, hy: 607, lx: 344, rx: 646, ly: 106, ry: 128 }],
      [1.7, 0.7, { ...thinking, plx: 424, ply: 386, prx: 616, pry: 392, top: 215, rot: 1, my: 522, nar: 0.4, hy: 626, lx: 334, rx: 636, ly: 126, ry: 146 }],
      [1.82, 1, { ...rest, top: 202, hx: 270, hy: 640, U0: 0.55, br: 4 }],
      [1.93, 1, { ...rest, ...glad, top: 188, op: 0.6, ml: 72, ely: 396, ery: 402, ply: 396, pry: 397, hx: 176, hy: 584, ax: 176, ay: 584, br: 14, rot: -1 }],
      [2.06, 0.7, { ...rest, ...glad, top: 178, ely: 384, ery: 390, ply: 380, pry: 381, my: 492, ax: 122, ay: 500, fin: 1.12, fa: -82, br: 22, rot: -3, lx: 330, rx: 632, ly: 88, ry: 106 }],
      [2.26, 0.6, { ...fingerUp, top: 208, my: 522, ax: 126, ay: 530, fa: -82, br: 10, rot: -2, lx: 346, rx: 648, ly: 122, ry: 142 }],
      [2.5, 0, { ...fingerUp, ax: 126, ay: 520, fa: -82, br: 8, rot: -2 }],
    ],
  },

  /** The finger goes up, a light bulb comes on over it, then a smile. */
  key: {
    has: ['arms', 'pointer', 'up', 'bulb'], lit: 0.44, blink: 1.2,
    keys: [
      [0, 0, rest],
      [0.2, 0.5, { ...face(rest, 6, 18, -4, 12), top: 218, ax: 196, ay: 676, rot: 2, lx: 346, rx: 648, ly: 126, ry: 146 }],
      [0.42, 0.9, { ...rest, ...glad, top: 180, ely: 388, ery: 394, plx: 352, ply: 352, prx: 552, pry: 356, my: 498, ax: 124, ay: 506, fin: 1.14, fa: -86, br: 20, rot: -4, lx: 326, rx: 628, ly: 90, ry: 108 }],
      [0.62, 0.5, { ...fingerUp, top: 209, ely: 414, ery: 420, plx: 354, ply: 378, prx: 554, pry: 382, my: 524, ax: 128, ay: 540, br: 14, rot: -3, lx: 348, rx: 650, ly: 122, ry: 140 }],
      [0.8, 0.5, { ...fingerUp, top: 201, plx: 354, ply: 374, prx: 554, pry: 378, ax: 126, ay: 526, fin: 1.02, br: 14, rot: -3, lx: 338, rx: 640 }],
      [1.12, 0.3, { ...fingerUp, plx: 356, ply: 376, prx: 556, pry: 380, ax: 126, ay: 530, br: 12, rot: -3 }],
      [1.36, 0.7, { ...fingerUp, top: 200, ax: 126, ay: 524, fin: 1.02, br: 8, rot: -1.5, lx: 344, rx: 646 }],
      [1.7, 0, { ...fingerUp, ax: 126, ay: 526, br: 6, rot: -2 }],
    ],
  },

  /** Brings up a small card, taps it twice, then looks at the child and nods. */
  remember: {
    has: ['card'], blink: 1.36,
    keys: [
      [0, 0, { ...rest, ...calm(), hx: 190, hy: 672, bx: 26, by: 74, cr: 20 }],
      [0.2, 0.6, { ...face(rest, 6, 18, 6, 16), ...calm(8), top: 217, hx: 194, hy: 690, bx: 28, by: 84, cr: 24, lx: 346, rx: 648, ly: 126, ry: 146 }],
      [0.5, 0.7, { ...look(down, 6, -4), ...calm(50), hx: 226, hy: 690, U0: 0.3, bx: 2, by: 4, cr: -9, top: 200 }],
      [0.68, 0.5, { ...look(down, 6, 0), ...calm(58), hx: 372, hy: 718, U0: 1, fin: 0.7, fa: -8, bx: 0, by: 24, cr: -5 }],
      [0.82, 0.5, { ...look(down, 8, 2), ...calm(60), hx: 438, hy: 724, U0: 1, fin: 1, fa: -8, bx: 4, by: 30, cr: -3.5, top: 215 }],
      [0.95, 0.5, { ...look(down, 6, 0), ...calm(58), hx: 392, hy: 712, U0: 1, fin: 1, fa: -8, bx: 0, by: 24, cr: -5 }],
      [1.09, 0.5, { ...look(down, 8, 2), ...calm(60), hx: 438, hy: 724, U0: 1, fin: 1, fa: -8, bx: 4, by: 30, cr: -3.5, top: 215 }],
      [1.24, 0.6, { ...look(down, 6, -2), ...calm(54), hx: 400, hy: 720, U0: 1, fin: 0.6, fa: -8, bx: 0, by: 22, cr: -5 }],
      [1.5, 0.7, { ...rest, ...calm(), ely: 402, ery: 408, ply: 408, pry: 409, my: 524, top: 197, hx: 448, hy: 734, U0: 1, bx: 0, by: 6, cr: -5, lx: 334, rx: 636, ly: 102, ry: 122 }],
      [1.74, 0.6, { ...face(rest, 2, 16, 0, -4), ...calm(18), top: 214, hx: 448, hy: 742, U0: 1, bx: 0, by: 14, cr: -5, lx: 344, rx: 646, ly: 124, ry: 142 }],
      [2.05, 0, { ...rest, ...calm(), hx: 448, hy: 738, U0: 1, bx: 0, by: 10, cr: -5 }],
    ],
  },

  /** The child has finished: a small crouch, a jump with both hands up, and a smile. */
  done: {
    has: ['arms'], blink: 1.5, still: 0.46,
    keys: [
      [0, 0, rest],
      [0.18, 0.5, { ...face(rest, 0, 18, 0, 4), top: 224, ax: 196, ay: 716, bxx: 742, byy: 720, lx: 350, ly: 134, rx: 630, ry: 152 }],
      [0.4, 0.8, { ...cheering, hop: 70, top: 186, ax: 128, ay: 398, bxx: 812, byy: 402, lx: 322, ly: 96, rx: 658, ry: 114 }],
      [0.52, 0.6, { ...cheering, hop: 66, top: 188, ax: 120, ay: 384, bxx: 820, byy: 388, lx: 330, ly: 88, rx: 650, ry: 108 }],
      [0.7, 0.5, { ...cheering, top: 222, ely: 424, ery: 430, ply: 422, pry: 423, my: 532, ax: 124, ay: 436, bxx: 816, byy: 440, lx: 350, ly: 134, rx: 630, ry: 152 }],
      [0.88, 0.5, { ...cheering, top: 198, ax: 118, ay: 404, bxx: 822, byy: 408, rot: -2.5, lx: 330, ly: 104, rx: 634, ry: 122 }],
      [1.1, 0.5, { ...cheering, ax: 126, ay: 420, bxx: 814, byy: 402, rot: 2.5, lx: 348, rx: 652 }],
      [1.32, 0.6, { ...cheering, top: 202, ax: 132, ay: 430, bxx: 808, byy: 436, rot: -1 }],
      [1.75, 0, { ...rest, ...glad }],
    ],
  },

  /** Only stands there, in a corner. */
  stand: { has: ['arms'], blink: -1, keys: [[0, 0, rest], [0.01, 0, rest]] },
}

export const actLength = (act) => act.keys[act.keys.length - 1][0]

/** Where every part is at time t: a smooth curve through the places. */
export function placeAt(act, time) {
  const { keys } = act
  const t = Math.max(0, Math.min(actLength(act), time))
  let s = 0
  while (s < keys.length - 2 && t > keys[s + 1][0]) s++
  const [t0, , from] = keys[s]
  const [t1, , to] = keys[s + 1]
  const span = t1 - t0
  const u = (t - t0) / span
  const u2 = u * u
  const u3 = u2 * u
  const speed = (j, part) => {
    const pull = keys[j][1]
    if (!pull || j === 0 || j === keys.length - 1) return 0
    return (pull * (keys[j + 1][2][part] - keys[j - 1][2][part])) / (keys[j + 1][0] - keys[j - 1][0])
  }
  const out = {}
  for (const part of PLACES) {
    out[part] = (2 * u3 - 3 * u2 + 1) * from[part] + (u3 - 2 * u2 + u) * span * speed(s, part)
      + (3 * u2 - 2 * u3) * to[part] + (u3 - u2) * span * speed(s + 1, part)
  }
  return out
}
