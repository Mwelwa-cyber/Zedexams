/**
 * proportionCore — pure helpers behind the proportion explorer block
 * (`proportionlab`, rendered by ProportionLab.jsx) and the typed-number
 * try-it answer. No React, so plain `node` tests run it
 * (proportionCore.test.js).
 *
 * The explorer shows ONE rule two ways at once: a table and a graph. The
 * learner moves a slider along the x values and watches the other quantity
 * follow. Direct proportion: y = k × x (y ÷ x stays k, a straight line
 * through the origin). Inverse proportion: y = k ÷ x (x × y stays k, a curve
 * that gets closer and closer to the axes but never touches them).
 */

/** The y value for `x` under the block's rule, or NaN when it has none. */
export function proportionValue(mode, k, x) {
  if (!Number.isFinite(k) || !Number.isFinite(x)) return NaN
  if (mode === 'inverse') return x === 0 ? NaN : k / x
  return k * x
}

/**
 * A number the way a Grade 7 book writes it: whole numbers plain, other
 * values to at most two decimal places with trailing zeros dropped, except
 * money, which keeps two places (K 11.50, not K 11.5). Thousands get a
 * space (6 000), as Zambian books print them.
 */
export function formatNumber(value, { money = false } = {}) {
  if (!Number.isFinite(value)) return ''
  const rounded = Math.round(value * 100) / 100
  let text
  if (Number.isInteger(rounded)) text = String(Math.abs(rounded))
  else if (money) text = Math.abs(rounded).toFixed(2)
  else text = String(Math.abs(rounded))
  const [whole, frac] = text.split('.')
  const spaced = whole.length > 3 ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : whole
  return `${rounded < 0 ? '−' : ''}${spaced}${frac ? `.${frac}` : ''}`
}

/** The value with the axis' own prefix and unit: "K 36", "15 days". */
export function withUnit(value, axis = {}) {
  const n = formatNumber(value, { money: !!axis.money })
  if (!n) return ''
  const pre = axis.prefix ? String(axis.prefix) : ''
  const unit = axis.unit ? ` ${axis.unit}` : ''
  return `${pre}${n}${unit}`
}

/** Fills {x}, {y} and {k} in an authored sentence. */
export function fillTemplate(template, { x, y, k }, block = {}) {
  if (typeof template !== 'string') return ''
  return template
    .replace(/\{x\}/g, formatNumber(x, { money: !!block.x?.money }))
    .replace(/\{y\}/g, formatNumber(y, { money: !!block.y?.money }))
    .replace(/\{k\}/g, formatNumber(k, { money: !!block.y?.money && block.mode !== 'inverse' }))
}

/**
 * The check line under the table, which is the whole idea of the topic:
 * direct → "36 ÷ 3 = 12", inverse → "300 × 20 = 6 000".
 */
export function ruleLine(block, x) {
  const k = block?.k
  const y = proportionValue(block?.mode, k, x)
  if (!Number.isFinite(y)) return ''
  const money = !!block?.y?.money
  if (block?.mode === 'inverse') {
    return `${formatNumber(x)} × ${formatNumber(y, { money })} = ${formatNumber(k)}`
  }
  return `${formatNumber(y, { money })} ÷ ${formatNumber(x)} = ${formatNumber(k, { money })}`
}

/** A tick step of 1, 2 or 5 times a power of ten that gives about `target` ticks. */
export function niceStep(max, target = 5) {
  if (!Number.isFinite(max) || max <= 0) return 1
  const raw = max / target
  const pow = 10 ** Math.floor(Math.log10(raw))
  const m = raw / pow
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10
  return nice * pow
}

/** Tick values from 0 up to (and including) the first tick at or past `max`. */
export function ticks(max, target = 5) {
  const step = niceStep(max, target)
  const top = Math.ceil(max / step) * step
  const out = []
  for (let v = 0; v <= top + step / 1000; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

/** The x values the slider steps through: authored, finite, positive, sorted, no repeats. */
export function labValues(block) {
  const raw = Array.isArray(block?.x?.values) ? block.x.values : []
  const clean = [...new Set(raw.filter((v) => Number.isFinite(v) && v > 0))]
  return clean.sort((a, b) => a - b)
}

/**
 * Everything the SVG graph needs, in its own coordinates (a `width` ×
 * `height` box with room for the axis labels). The line or curve is drawn
 * from the authored values only: a direct line from the origin to the last
 * value, an inverse curve sampled between the first and last value. The
 * inverse curve is never drawn down to an axis, because it never reaches one.
 */
export function graphGeometry(block, { width = 320, height = 230 } = {}) {
  const xs = labValues(block)
  const mode = block?.mode === 'inverse' ? 'inverse' : 'direct'
  const k = block?.k
  const pad = { left: 46, right: 14, top: 12, bottom: 36 }
  const pw = width - pad.left - pad.right
  const ph = height - pad.top - pad.bottom
  if (xs.length === 0 || !Number.isFinite(k) || k <= 0) {
    return { width, height, pad, xTicks: [], yTicks: [], points: [], path: '', sx: () => pad.left, sy: () => pad.top + ph }
  }
  const ys = xs.map((x) => proportionValue(mode, k, x))
  const xTicks = ticks(xs[xs.length - 1], Math.min(6, xs.length + 1))
  const yTicks = ticks(Math.max(...ys), 5)
  const xMax = xTicks[xTicks.length - 1] || 1
  const yMax = yTicks[yTicks.length - 1] || 1
  const sx = (x) => pad.left + (x / xMax) * pw
  const sy = (y) => pad.top + ph - (y / yMax) * ph
  const points = xs.map((x, i) => ({ x, y: ys[i], cx: sx(x), cy: sy(ys[i]) }))
  let path
  if (mode === 'direct') {
    const last = xs[xs.length - 1]
    path = `M${r(sx(0))},${r(sy(0))} L${r(sx(last))},${r(sy(proportionValue(mode, k, last)))}`
  } else {
    const a = xs[0]
    const b = xs[xs.length - 1]
    const seg = []
    const n = 48
    for (let i = 0; i <= n; i++) {
      // Sample evenly on a log scale so the steep part near the y axis is smooth.
      const x = a * (b / a) ** (i / n)
      seg.push(`${i === 0 ? 'M' : 'L'}${r(sx(x))},${r(sy(k / x))}`)
    }
    path = seg.join(' ')
  }
  return { width, height, pad, xTicks, yTicks, points, path, sx, sy, mode }
}

const r = (v) => Math.round(v * 10) / 10

/**
 * Reads a typed number the way a learner types it: "144", "K144", "K 144",
 * "1 350", "1,350", "11.5", "15 days". Returns the number, or NaN when
 * nothing number-like was typed.
 */
export function parseTypedNumber(text) {
  if (typeof text !== 'string') return NaN
  let s = text.trim().toLowerCase()
  if (!s) return NaN
  s = s.replace(/^k\s*/, '').replace(/[a-z/%]+\.?$/g, '').trim()
  // A comma or a space between digit groups is a thousands separator.
  s = s.replace(/(\d)[,\s](?=\d{3}(\D|$))/g, '$1')
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(s)) return NaN
  return Number(s)
}

/**
 * Checks a typed number against `answer` ({ value, ... }).
 * Returns { result: 'empty' | 'exact' | 'wrong' }. Values within 0.001 count
 * as equal, so 11.5 and 11.50 are the same answer.
 */
export function checkTypedNumber(answer, text) {
  const typed = parseTypedNumber(text)
  if (!Number.isFinite(typed)) return { result: 'empty', typed }
  const want = Number(answer?.value)
  if (!Number.isFinite(want)) return { result: 'wrong', typed }
  return { result: Math.abs(typed - want) < 0.001 ? 'exact' : 'wrong', typed }
}

/** The hint authored for this wrong value ({ value, text }), else ''. */
export function matchNumberHint(hints, typed) {
  if (!Array.isArray(hints) || !Number.isFinite(typed)) return ''
  for (const h of hints) {
    if (h && typeof h.text === 'string' && Number.isFinite(h.value) && Math.abs(h.value - typed) < 0.001) return h.text
  }
  return ''
}
