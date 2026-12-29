/**
 * Blop, the green friend: its two moves, its colours and its school bag.
 * Pure (see drawnFigureCore.js). The poses are the owner's own drawings.
 */
import { mean, track, turnLimb } from '../drawnFigureCore.js'

// Where Blop's waving arm sits on the outline.
const ARM = [161, 196]
// Where the bag's strap crosses the shoulder.
const SHOULDER = 36

const LINE = { mouth: '#6d0c2d', tongue: '#ff5a90', white: '#fff', pupil: '#050805' }
/** On the page, in Day and Night. */
const PAGE_COLOURS = { ...LINE, a: '#a5d43c', d: '#74b52b', b: '#d6ee7a', h: '#eff9c6', ink: '#23381a', brow: '#3a5a1e' }
/** In the main page photo, matched to its warm light. */
const PHOTO_COLOURS = { ...LINE, a: '#9fca3d', d: '#6c9a2b', b: '#d3e86f', h: '#fbf5bf', ink: '#22301a', brow: '#38551d' }

/** A big two-swing wave, for someone who has just arrived. */
const WAVE_FROM = 0.7
const WAVE_FOR = 0.66
const swing = (t) => { const u = (t - WAVE_FROM) / WAVE_FOR; return u > 0 && u < 1 ? u : null }
const wave = {
  plan: [
    [0, 0, 0], [0, 0.1, 0], [1, 0.27], [2, 0.46], [3, 0.58, 1], [4, 0.74, 0.5], [5, 1.32, 0.4], [6, 1.46, 1],
    [7, 1.6, 0.5], [8, 1.77, 0.7], [9, 1.92, 0.9], [10, 2.07, 0], [10, 2.2, 0], [11, 2.36], [12, 2.5], [13, 2.72, 0], [13, 2.8, 0],
  ],
  sway: (t) => { const u = swing(t); return u === null ? 0 : -Math.sin(u * Math.PI * 4 - 0.5) * 0.035 * Math.sin(Math.PI * u) },
  limbs: (outline, t) => {
    const u = swing(t)
    if (u !== null) turnLimb(outline, ...ARM, Math.sin(u * Math.PI * 4) * 0.46 * Math.sin(Math.PI * u) ** 0.7, 7)
  },
}

/** "Welcome back": a glance up, a small wave and one soft bounce. */
const BACK_ARM = [[0.36, 0], [0.45, 0.34], [0.56, -0.3], [0.67, 0.34], [0.78, -0.12], [0.88, 0]]
const BACK_SWAY = [[0.36, 0], [0.45, 0.018], [0.56, -0.018], [0.67, 0.014], [0.8, 0]]
const BACK_HOP = [[0.8, 0], [0.9, 34], [1, 0]]
const welcomeBack = {
  plan: [
    [0, 0, 0], [1, 0.13, 0.9], [2, 0.27, 0.9], [3, 0.41, 0.5], [3, 0.84, 0.5], [7, 1.02, 0], [7, 1.05, 0],
    [8, 1.2, 0.5], [13, 1.44, 0], [13, 1.5, 0],
  ],
  sway: (t) => track(BACK_SWAY, t),
  hop: (t) => track(BACK_HOP, t),
  limbs: (outline, t) => { const a = track(BACK_ARM, t); if (a) turnLimb(outline, ...ARM, a) },
}

/** The two places Blop appears, each with its move and its colours. */
export const BLOP_LOOKS = {
  photo: { move: { ...wave, feelers: 0.8 }, colours: PHOTO_COLOURS },
  page: { move: { ...welcomeBack, feelers: 0.8 }, colours: PAGE_COLOURS },
}

/** Where the strap and the bag hang at time t: the bag swings a moment after the body. */
export function bagAt(figure, t) {
  const body = (time) => {
    const { outline, features, belly } = figure.pose(time)
    const from = mean(belly)
    const eyes = mean([mean(features.eL.o), mean(features.eR.o)])
    const tall = Math.hypot(eyes[0] - from[0], eyes[1] - from[1])
    const ux = (eyes[0] - from[0]) / tall
    const uy = (eyes[1] - from[1]) / tall
    return {
      outline,
      tilt: Math.atan2(ux, -uy),
      at: (x, y) => [from[0] - uy * x + ux * y * tall, from[1] + ux * x + uy * y * tall],
    }
  }
  const now = body(t)
  const late = body(Math.max(0, t - 0.09))
  const r = (p) => `${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`
  const hip = now.at(-88, 0.02)
  const degrees = (late.tilt * 0.75 + (late.tilt - now.tilt) * 1.6) * 57.3
  return {
    strap: `M${r(now.outline[SHOULDER])}C${r(now.at(120, 0.2))} ${r(now.at(-20, 0.13))} ${r(hip)}`,
    bag: `translate(${r(hip)}) rotate(${Math.round(degrees * 10) / 10})`,
  }
}
