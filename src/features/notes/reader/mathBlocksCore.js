/**
 * mathBlocksCore — pure helpers behind the interactive maths note blocks
 * (MathBlocks.jsx): fraction-bar pieces, the "put them together" rows and
 * the checking of a typed fraction. No React, so plain `node` tests run it.
 */

/** True when the block has a cut and every bar's denominator divides it. */
export function cutApplies(block) {
  const to = block?.cut?.to
  if (!Number.isInteger(to) || to < 1) return false
  const bars = Array.isArray(block?.bars) ? block.bars : []
  return bars.length > 0 && bars.every((b) => Number.isInteger(b?.den) && b.den >= 1 && to % b.den === 0)
}

/** How many small pieces a bar is drawn with: the cut size once cut, else its own parts. */
export function barFine(block, bar, isCut) {
  return isCut && cutApplies(block) ? block.cut.to : bar.den
}

/**
 * Cells of one bar. `fine` pieces in all, `fine/den` per part; the first
 * `count` parts are shaded. `major` marks the start of each part (after the
 * first) so the part lines stay strong once the bar is cut.
 * `marks.from` numbers the shaded pieces from that number (count mode).
 */
export function barCells({ den, fine, count, cut = false, marks = null }) {
  const d = Math.max(1, den | 0)
  const f = Math.max(d, fine | 0)
  const per = f % d === 0 ? f / d : 1
  const on = Math.max(0, Math.min(d, count | 0)) * per
  const cells = []
  for (let i = 0; i < f; i++) {
    const cell = { on: i < on, major: cut && per > 1 && i > 0 && i % per === 0 }
    if (marks && i < on) cell.label = String((marks.from | 0) + i)
    cells.push(cell)
  }
  return cells
}

/**
 * Rows shown after the combine button.
 *  join     — bar 1's pieces (tone a) then bar 2's (tone c), filling rows of
 *             the cut size, so 17 twelfths make one full row and 5 more.
 *  takeaway — one row of bar 1's pieces with bar 2's amount marked gone.
 *  part     — bar 1's pieces with the first `combine.count` marked picked.
 *  count    — no rows; the bars themselves carry the numbers.
 */
export function combinedRows(block, counts) {
  const mode = block?.combine?.mode
  const bars = Array.isArray(block?.bars) ? block.bars : []
  if (!mode || mode === 'count' || bars.length === 0) return []
  const size = cutApplies(block) ? block.cut.to : bars[0].den
  const pieces = (i) => {
    const bar = bars[i]
    if (!bar) return 0
    const c = Math.max(0, Math.min(bar.den, (counts?.[i] ?? 0) | 0))
    return c * (size / bar.den)
  }
  if (mode === 'join') {
    const tones = []
    bars.forEach((_, i) => { for (let k = 0; k < pieces(i); k++) tones.push(i % 2 === 0 ? 'a' : 'c') })
    const rows = []
    for (let start = 0; start < Math.max(tones.length, 1); start += size) {
      const row = []
      for (let k = 0; k < size; k++) row.push({ tone: tones[start + k] || null, major: false })
      rows.push(row)
    }
    return rows
  }
  const a = pieces(0)
  const row = []
  if (mode === 'takeaway') {
    const gone = Math.min(a, pieces(1))
    for (let k = 0; k < size; k++) {
      const cell = { tone: k < a ? 'a' : null, major: false }
      if (k < a && k >= a - gone) cell.mark = 'gone'
      row.push(cell)
    }
    return [row]
  }
  if (mode === 'part') {
    const pick = Math.max(0, Math.min(a, (block.combine.count ?? 0) | 0))
    for (let k = 0; k < size; k++) {
      const cell = { tone: k < a ? 'a' : null, major: false }
      if (k < pick) cell.mark = 'pick'
      row.push(cell)
    }
    return [row]
  }
  return []
}

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b] } return a }

/**
 * Checks a typed fraction against the answer.
 * Returns { result: 'empty' | 'exact' | 'equivalent' | 'notsimplest' | 'wrong' }.
 *  exact       — same whole, top and bottom as the answer (or same value
 *                written as an improper fraction when the answer has no whole);
 *  equivalent  — same value written another way, and simplest form not asked;
 *  notsimplest — same value but simplest form was asked and this isn't it.
 */
export function checkTypedFraction(answer, typed, { simplest = false } = {}) {
  const n = typed?.num
  const d = typed?.den
  const w = Number.isFinite(typed?.whole) ? typed.whole : 0
  if (!Number.isFinite(n) || !Number.isFinite(d) || d <= 0) return { result: 'empty' }
  const aw = Number.isFinite(answer?.whole) ? answer.whole : 0
  const an = answer?.num ?? 0
  const ad = answer?.den ?? 1
  const tTop = w * d + n
  const aTop = aw * ad + an
  if (tTop * ad !== aTop * d) return { result: 'wrong' }
  if (w === aw && n === an && d === ad) return { result: 'exact' }
  const proper = n < d
  const lowest = gcd(n, d) === 1 || n === 0
  if (simplest && !(proper && lowest)) {
    // An improper fraction of the right value is fine when the answer itself
    // is written improper; otherwise ask for simplest form.
    if (answer?.whole == null && lowest) return { result: 'exact' }
    return { result: 'notsimplest' }
  }
  return { result: proper && lowest && w === aw ? 'exact' : 'equivalent' }
}

/** First hint whose given whole/num/den all match what was typed, else ''. */
export function matchTypedHint(hints, typed) {
  if (!Array.isArray(hints)) return ''
  for (const h of hints) {
    if (!h || typeof h.text !== 'string') continue
    const keys = ['whole', 'num', 'den'].filter((k) => Number.isFinite(h[k]))
    if (keys.length === 0) continue
    if (keys.every((k) => (Number.isFinite(typed?.[k]) ? typed[k] : 0) === h[k])) return h.text
  }
  return ''
}

/** "2 3/4", "3/4" or "2" for an answer object. */
export function fractionText(answer) {
  const w = Number.isFinite(answer?.whole) ? answer.whole : null
  const n = answer?.num ?? 0
  const d = answer?.den ?? 1
  if (n === 0) return String(w ?? 0)
  return w ? `${w} ${n}/${d}` : `${n}/${d}`
}
