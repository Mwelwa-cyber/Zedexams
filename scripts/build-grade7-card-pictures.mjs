#!/usr/bin/env node
/**
 * The still pictures that stand in for the drawing cards of Grade 7 Technology
 * Studies 7.1 Drawing (`viewslab` blocks) in an installed app that is older
 * than those cards. The app fetches them from the website, so a picture that
 * changes needs a NEW file name.
 *
 * Every line comes from solidViewsCore, the same geometry the live card uses,
 * so a picture cannot disagree with the card it stands in for.
 *
 *   PUPPETEER_EXECUTABLE_PATH=<chrome> node scripts/build-grade7-card-pictures.mjs [out folder]
 */
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'
import { VIEW_ANGLES, facePicture, flatPicture, getSolid, isoPicture, projectPoint, sheet, viewBasis } from '../src/features/notes/reader/solidViewsCore.js'

const OUT = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'notes')
const WIDE = 360 // drawn at a small phone's width, so the words are sized for it

// The colours and lines of `.lhx-vl-*` in reader.css.
const FILL = {
  front: '#a9cdf7', end: '#fbc894', plan: '#b4e3b5', side: '#c9d6ee', roof: '#d98a73', door: '#8a5a3c', glass: '#eaf6ff',
  arrow: '#1d2440', dot: '#1d2440', 'go-front': '#1c64b8', 'go-end': '#b85a00', 'go-plan': '#1f7a35',
}
const LINE = {
  edge: ['#1d2440', 2.2], mark: ['#1d2440', 1.2], thin: ['#1d2440', 0.6], hidden: ['#1d2440', 1.7], proj: ['#7a86a8', 0.9],
  ext: ['#7a86a8', 0.8], base: ['#1d2440', 1.2], fold: ['#b0358b', 1.2], dim: ['#44506f', 0.9],
}
const INK = { front: '#1c64b8', end: '#b85a00', plan: '#1f7a35' }

const words = (s, x, y, size, { fill = '#1d2440', rot = 0, weight = 800, anchor = 'middle' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="central" paint-order="stroke" stroke="#fff" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${s}</text>`

const draw = (list, font) => list.map((s) => {
  if (s.k === 'fill') return `<path d="${s.d}" fill="${FILL[s.tone]}" fill-rule="evenodd"/>`
  if (s.k === 'line') {
    const [stroke, w] = LINE[s.cls]
    return `<path d="${s.d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="${s.cls === 'hidden' ? 'butt' : 'round'}" stroke-linejoin="round" vector-effect="non-scaling-stroke"${s.cls === 'hidden' ? ' stroke-dasharray="6 4"' : ''}/>`
  }
  const tone = /is-(front|end|plan)/.exec(s.cls)?.[1]
  return words(s.s, s.x, s.y, s.cls.startsWith('letter') ? font * 1.35 : font, { fill: INK[tone], rot: s.rot })
}).join('')

/** One drawing inside the picture, as large as its box allows. */
const place = (made, x, y, w, h, viewBox = made.viewBox) =>
  `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${viewBox.join(' ')}">${made.under || ''}${draw(made.shapes, made.font || 5)}${made.over || ''}</svg>`

const ORDER = ['up', 'across', 'fold', 'carry', 'front', 'plan', 'end', 'hidden', 'sizes', 'labels']
const page = (solid, angle, opts) => {
  const made = sheet(getSolid(solid), angle, opts)
  return { viewBox: made.viewBox, font: made.font, shapes: ORDER.flatMap((l) => made.layers[l]) }
}
const tall = (made, w) => Math.round((w * made.viewBox[3]) / made.viewBox[2])
const alone = (made, w = WIDE - 16) => ({ h: tall(made, w) + 16, body: place(made, (WIDE - w) / 2, 8, w, tall(made, w)) })

/** The tap-the-face card with every face already in its colour and named. */
function faces(solid, front, names) {
  const pic = facePicture(getSolid(solid), { front })
  const under = pic.faces.map((f) => `<path d="${f.d}" fill="${FILL[f.role]}" fill-rule="evenodd"/>`).join('')
  const over = pic.faces.map((f) => {
    // The middle of the face, or the spot on the solid that `at` names (the middle of an L is outside it).
    const pts = [...f.d.split('Z')[0].matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
    const spotOn = names.at?.[f.role] && projectPoint(names.at[f.role], viewBasis(VIEW_ANGLES.iso))
    const [x, y] = spotOn ? [spotOn[0], -spotOn[1]] : [0, 1].map((i) => (Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2)
    return words(names[f.role], x, y, pic.font * 1.05, { fill: INK[f.role] })
  }).join('')
  return alone({ ...pic, under, over }, 300)
}

/** The solid with its arrow, and drawings A to D to choose from. */
function spot(solid, view, options) {
  const iso = isoPicture(getSolid(solid), { arrows: [{ front: 'F', end: 'E', plan: 'P' }[view]] })
  const cards = options.map(([s, v]) => flatPicture(getSolid(s), v, { fill: false }))
  const w = Math.max(...cards.map((c) => c.viewBox[2]))
  const h = Math.max(...cards.map((c) => c.viewBox[3]))
  const isoH = 150
  const cw = 168
  const ch = 118
  const body = cards.map((c, i) => {
    const [x, y, vw, vh] = c.viewBox
    const cx = 8 + (i % 2) * (cw + 8)
    const cy = isoH + 14 + Math.floor(i / 2) * (ch + 8)
    return `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="12" fill="#fff" stroke="#c9cedb" stroke-width="1.5"/>${
      words('ABCD'[i], cx + 16, cy + 17, 16)}${
      place(c, cx + 26, cy + 8, cw - 38, ch - 16, [x - (w - vw) / 2, y - (h - vh) / 2, w, h])}`
  }).join('')
  return { h: isoH + 14 + 2 * (ch + 8), body: place(iso, 60, 6, 240, isoH) + body }
}

/** The one-slope house, and what you see from F and from E. */
function twoViews(solid) {
  const s = getSolid(solid)
  const iso = isoPicture(s, { arrows: ['F', 'E', 'P'] })
  const front = flatPicture(s, 'front', { hidden: false })
  const end = flatPicture(s, 'end', { hidden: false })
  const scale = (WIDE - 24) / (front.viewBox[2] + end.viewBox[2])
  const size = (v) => [v.viewBox[2] * scale, v.viewBox[3] * scale]
  const [fw, fh] = size(front)
  const [ew, eh] = size(end)
  const low = 222 + Math.max(fh, eh)
  return {
    h: Math.round(low + 34),
    body: place(iso, 40, 6, 280, 200) + place(front, 8, low - fh, fw, fh) + place(end, 16 + fw, low - eh, ew, eh)
      + words('From F', 8 + fw / 2, low + 14, 15, { fill: INK.front }) + words('From E', 16 + fw + ew / 2, low + 14, 15, { fill: INK.end }),
  }
}

const PICTURES = {
  'g7-tech-1-2-box-turned': () => faces('box', 'right', { front: 'front', end: 'end', plan: 'top' }),
  'g7-tech-1-2-l-faces': () => faces('lblock', 'left', { front: 'front', end: 'end', plan: 'top', at: { front: [11, 0, 19] } }),
  'g7-tech-1-3-spot-steps': () => spot('steps', 'front', [['steps', 'end'], ['steps', 'front'], ['box', 'front'], ['lblock', 'plan']]),
  'g7-tech-1-3-spot-l': () => spot('lblock', 'end', [['lblock', 'front'], ['lblock', 'plan'], ['lblock', 'end'], ['box', 'end']]),
  'g7-tech-1-4-steps-lines': () => alone(page('steps', 'third', { sizes: false })),
  'g7-tech-1-5-spot-f': () => spot('fblock', 'end', [['fblock', 'front'], ['box', 'end'], ['fblock', 'end'], ['fblock', 'plan']]),
  'g7-tech-1-5-f-third': () => alone(page('fblock', 'third')),
  'g7-tech-1-5-steps-first': () => alone(page('steps', 'first')),
  'g7-tech-1-5-slope': () => alone(isoPicture(getSolid('slope'), { dims: true, letters: true }), 300),
  'g7-tech-1-5-slope-third': () => alone(page('slope', 'third')),
  'g7-tech-1-6-one-slope': () => twoViews('leanto'),
  'g7-tech-1-6-practice-house': () => alone(isoPicture(getSolid('house2'), { dims: true, letters: true }), 330),
  'g7-tech-1-6-practice-house-third': () => alone(page('house2', 'third')),
}

const browser = await puppeteer.launch({
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
try {
  const tab = await browser.newPage()
  for (const [name, make] of Object.entries(PICTURES)) {
    const { h, body } = make()
    await tab.setViewport({ width: WIDE, height: h, deviceScaleFactor: 2.5 })
    await tab.setContent(`<body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${h}" font-family="Inter, sans-serif" style="display:block">${body}</svg></body>`)
    await tab.screenshot({ path: join(OUT, `${name}.webp`), type: 'webp', quality: 88 })
    console.log(`${name}.webp ${WIDE * 2.5} x ${h * 2.5}`)
  }
} finally {
  await browser.close()
}
