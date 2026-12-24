import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { CB_MATRICES, applyAccessibilityPrefs } from './accessibility.js'

// How each eye sees a colour, in linear light (Machado, Oliveira & Fernandes
// 2009, full severity). Used only to check that the correction helps.
const EYES = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
const NORMAL = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
// Colours the app uses to tell things apart: right/wrong marks and soft fills.
const PAIRS = {
  protanopia: [['#16a34a', '#dc2626'], ['#22c55e', '#ef4444'], ['#dcfce7', '#fee2e2']],
  deuteranopia: [['#16a34a', '#dc2626'], ['#22c55e', '#ef4444'], ['#dcfce7', '#fee2e2']],
  tritanopia: [['#2563eb', '#16a34a'], ['#3b82f6', '#10b981'], ['#facc15', '#f9a8d4']],
}

const clamp = (v) => Math.min(1, Math.max(0, v))
const mul = (m, c) => m.map((row) => clamp(row[0] * c[0] + row[1] * c[1] + row[2] * c[2]))
const linear = (hex) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})
function lab(c) {
  const xyz = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]
    .map((r, i) => (r[0] * c[0] + r[1] * c[1] + r[2] * c[2]) / [0.9505, 1, 1.089][i])
    .map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116))
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])]
}
const apart = (eye, filter, [a, b]) => {
  const [p, q] = [a, b].map((hex) => lab(mul(eye, mul(filter, linear(hex)))))
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}
const rgbRows = (values) => {
  const n = values.trim().split(/\s+/).map(Number)
  return [0, 5, 10].map((i) => n.slice(i, i + 3))
}

describe('colour-blind filters', () => {
  for (const [name, values] of Object.entries(CB_MATRICES)) {
    const filter = rgbRows(values)

    it(`${name}: pulls colours further apart, for that eye and for anybody else`, () => {
      for (const pair of PAIRS[name]) {
        expect(apart(EYES[name], filter, pair)).toBeGreaterThan(apart(EYES[name], NORMAL, pair) * 1.4)
        expect(apart(NORMAL, filter, pair)).toBeGreaterThan(apart(NORMAL, NORMAL, pair))
      }
    })

    it(`${name}: leaves white and grey alone`, () => {
      for (const row of filter) expect(row[0] + row[1] + row[2]).toBeCloseTo(1, 6)
    })
  }

  it('puts the filters on the page, in linear light', () => {
    applyAccessibilityPrefs({ colorBlind: 'deuteranopia' })
    const filter = document.getElementById('cb-deuteranopia')
    expect(filter.getAttribute('color-interpolation-filters')).toBe('linearRGB')
    expect(filter.firstChild.getAttribute('values')).toBe(CB_MATRICES.deuteranopia)
  })

  // A filter on any element but the root becomes the box its position:fixed
  // children are placed in: with one on #root the bottom menu sat at the foot of
  // the page and the teacher header scrolled away. jsdom has no layout, so this
  // holds the selector; the menus were checked in a real browser.
  it('filters the whole page from <html>, so fixed menus stay on the screen', () => {
    applyAccessibilityPrefs({ colorBlind: 'tritanopia' })
    expect(document.documentElement.dataset.a11yColorblind).toBe('tritanopia')
    applyAccessibilityPrefs({})
    expect(document.documentElement.dataset.a11yColorblind).toBe('none')

    const css = readFileSync('src/index.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const selectors = [...css.matchAll(/([^{}]+)\{\s*filter: url\(#cb-(\w+)\)/g)].map((m) => [m[2], m[1].trim()])
    expect(selectors).toEqual(Object.keys(CB_MATRICES).map((n) => [n, `html[data-a11y-colorblind="${n}"]`]))
  })
})

// Settings used to be the only page that loaded this module, so every saved
// choice was gone after a reload until Settings was opened again.
describe('a cold start on any page', () => {
  const KEY = 'zedexams:a11y:v1'
  const boot = readFileSync('public/boot.js', 'utf8')
  const ATTRS = ['data-a11y-motion', 'data-a11y-contrast', 'data-a11y-font', 'data-a11y-dyslexia']
  const read = () => Object.fromEntries(ATTRS.map((a) => [a, document.body.getAttribute(a)]))
  const clear = () => ATTRS.forEach((a) => document.body.removeAttribute(a))
  const runBoot = () => { new Function(boot)() }

  beforeEach(() => { window.localStorage.clear(); clear() })

  it('main.jsx loads the module, so it applies with the first script', () => {
    expect(readFileSync('src/main.jsx', 'utf8')).toMatch(/^import '\.\/utils\/accessibility'$/m)
  })

  const saved = [
    { fontScale: 'large', highContrast: true, reducedMotion: false, dyslexiaFont: false, colorBlind: 'none' },
    { fontScale: 'small', highContrast: false, reducedMotion: true, dyslexiaFont: true, colorBlind: 'none' },
    { fontScale: 'enormous', highContrast: 'yes' }, // damaged values fall back to the defaults
    {},
  ]
  it.each(saved)('boot.js puts the same choice on the page before first paint: %j', (prefs) => {
    window.localStorage.setItem(KEY, JSON.stringify(prefs))
    runBoot()
    const beforePaint = read()
    clear()
    applyAccessibilityPrefs()
    expect(beforePaint).toEqual(read())
  })

  it.each([null, 'not json', '7'])('boot.js leaves the page alone when nothing usable is saved (%s)', (raw) => {
    if (raw != null) window.localStorage.setItem(KEY, raw)
    runBoot()
    expect(Object.values(read()).every((v) => v === null)).toBe(true)
  })
})

// jsdom applies no zoom, so these hold the rule as text; the look was checked
// in a real browser at 320, 390 and 1366 px.
describe('Text size and High contrast reach the teacher pages', () => {
  const css = readFileSync('src/index.css', 'utf8')

  it('Text size zooms the teacher page well, and only there', () => {
    for (const size of ['small', 'large']) {
      expect(css).toMatch(new RegExp(`body\\[data-a11y-font="${size}"\\] \\{ --teacher-text-zoom: `))
    }
    const zoomed = [...css.matchAll(/([^{}]+)\{\s*zoom: var\(--teacher-text-/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, ''))
    expect(zoomed).toHaveLength(2)
    for (const selector of zoomed.join(',').split(',')) expect(selector.trim()).toMatch(/^\[data-teacher-shell\] main /)
  })

  it('the size taken back on drag and paper screens is exactly the size given', () => {
    const pairs = [...css.matchAll(/--teacher-text-zoom: ([\d.]+); --teacher-text-unzoom: ([\d.]+)/g)]
    expect(pairs).toHaveLength(3)
    for (const [, zoom, unzoom] of pairs) expect(zoom * unzoom).toBeCloseTo(1, 6)
  })

  it('High contrast darkens the light workspace themes too', () => {
    expect(css).toMatch(/html:not\(\[data-theme='night'\]\) body\[data-a11y-contrast="high"\][^{]*\{[^}]*--zt-text-muted:/)
  })
})
