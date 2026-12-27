/**
 * musicCore: notes, names, sound times and staff drawing for the live music
 * card (MusicLab), with no React, no DOM and no audio.
 *
 * Pitches are written 'C4' (middle C) to 'A5' for the treble clef and 'E2' to
 * 'C4' for the bass clef. A note is { n: pitch | 'r' | 'x', b: beats, w?: word }:
 * 'r' is a rest and 'x' a clap on a rhythm line.
 *
 * The drawing is a port of the script that made the still pictures of Grade 7
 * Expressive Arts notes 3.1 to 3.5 (clefs, heads, stems, beams, rests, ledger
 * lines), so a tune looks the same in a picture and in a card. Never place a
 * note by hand: give its name and let `layoutStaff` put it in the right place.
 */

const LETTERS = 'CDEFGAB'
const SOLFA = { C: 'doh', D: 're', E: 'mi', F: 'fa', G: 'so', A: 'la', B: 'ti' }
const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
/** Lowest and highest pitch each clef can show, with one ledger line each way. */
export const RANGE = { treble: ['C4', 'A5'], bass: ['E2', 'C4'] }
/** The pitch of the bottom line, as a step number. */
const BOTTOM = { treble: 30, bass: 18 } // E4, G2

const isPitch = (p) => /^[A-G]\d$/.test(p || '')
/** Steps of the scale counted from C0: C4 is 28, D4 is 29. */
export const stepOf = (p) => 7 * Number(p.slice(1)) + LETTERS.indexOf(p[0])
export const pitchAt = (step) => `${LETTERS[step % 7]}${Math.floor(step / 7)}`
export const midiOf = (p) => 12 * (Number(p.slice(1)) + 1) + SEMITONE[p[0]]
/** Equal temperament, A4 = 440. */
export const freqOf = (p) => 440 * 2 ** ((midiOf(p) - 69) / 12)
export const inRange = (p, clef) => isPitch(p) && !!RANGE[clef] && stepOf(p) >= stepOf(RANGE[clef][0]) && stepOf(p) <= stepOf(RANGE[clef][1])

export function pitchesBetween(lo, hi) {
  return Array.from({ length: stepOf(hi) - stepOf(lo) + 1 }, (_, i) => pitchAt(stepOf(lo) + i))
}

/** Sol-fa name with doh = C. The treble notes from high doh up carry the small stroke: doh'. */
export const solfaOf = (p, clef = 'treble') => `${SOLFA[p[0]]}${clef === 'treble' && Number(p[1]) >= 5 ? "'" : ''}`
export const letterWords = (p) => (p === 'C4' ? 'middle C' : p[0])

const NTH = ['First', 'Second', 'Third', 'Fourth', 'Fifth']

/** Where the note sits on the staff: 'Second line', 'Third space', … */
export function placeOf(p, clef) {
  const d = stepOf(p) - BOTTOM[clef]
  if (d >= 0 && d <= 8) return `${NTH[Math.floor(d / 2)]} ${d % 2 ? 'space' : 'line'}`
  const side = d < 0 ? 'below' : 'above'
  return d === -1 || d === 9 ? `Just ${side} the staff` : `Ledger line ${side} the staff`
}
export const staffWords = (p, clef) => `${placeOf(p, clef)}: ${letterWords(p)} (${solfaOf(p, clef)}).`
export const keyWords = (p, clef) => `This is ${letterWords(p)}. Its sol-fa name is ${solfaOf(p, clef)}.`
/** A key's name for a screen reader: two keys on the card can have the same letter. */
export function keyName(p, clef) {
  if (p === 'C4') return 'Middle C'
  const octave = Number(p[1])
  return octave === (clef === 'bass' ? 3 : 4) ? p[0] : `${octave > 3 ? 'High' : 'Low'} ${p[0]}`
}

/** The white keys to show: one octave, made wider when an instruction wants a note outside it. */
export function keysFor(clef, wants = []) {
  let [lo, hi] = clef === 'bass' ? ['C3', 'C4'] : ['C4', 'C5']
  for (const p of wants) {
    if (!inRange(p, clef)) continue
    if (stepOf(p) < stepOf(lo)) lo = p
    if (stepOf(p) > stepOf(hi)) hi = p
  }
  return pitchesBetween(lo, hi)
}
/** True when a black key stands between this white key and the next one. */
export const blackAfter = (p) => 'CDFGA'.includes(p[0])

/* ── time ── */

export const BEATS = [0.25, 0.5, 1, 1.5, 2, 3, 4]
export const TEMPO = 84
export const SLOW_TEMPO = 56
const VALUE_NAMES = { 0.25: 'semiquaver', 0.5: 'quaver', 1: 'crotchet', 1.5: 'dotted crotchet', 2: 'minim', 3: 'dotted minim', 4: 'semibreve' }

/** The start and length in seconds of every note, and the length of the whole tune. */
export function schedule(notes, tempo = TEMPO) {
  const beat = 60 / tempo
  let t = 0
  const events = notes.map((n, k) => {
    const e = { k, at: t * beat, dur: n.b * beat, kind: n.n === 'r' ? 'rest' : n.n === 'x' ? 'clap' : 'note', freq: isPitch(n.n) ? freqOf(n.n) : null }
    t += n.b
    return e
  })
  return { events, total: t * beat }
}

/** Which note sounds at `seconds`: its index, or -1 before the start and after the end. */
export function noteAt(events, seconds) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (seconds >= events[i].at) return seconds < events[i].at + events[i].dur ? events[i].k : -1
  }
  return -1
}

/** The notes cut into bars. Each bar is { from, notes }, where `from` is the index of its first note. */
export function splitBars(notes, time = 4) {
  const bars = []
  let t = 0
  notes.forEach((n, i) => {
    if (Math.abs(t % time) < 1e-6) bars.push({ from: i, notes: [] })
    bars[bars.length - 1].notes.push(n)
    t += n.b
  })
  return bars
}

/** A tune in words, for a screen reader. */
export function tuneWords(tune) {
  const list = (tune.notes || []).map((n) => {
    const value = VALUE_NAMES[n.b] || `${n.b} beats`
    if (n.n === 'r') return `${value} rest`
    return n.n === 'x' ? value : `${letterWords(n.n)} ${value}`
  })
  const head = tune.clef === 'treble' || tune.clef === 'bass' ? `${cap(tune.clef)} clef` : 'Rhythm line'
  return `${head}, 4 beats in a bar: ${list.join(', ')}.`
}
const cap = (s) => s[0].toUpperCase() + s.slice(1)

/* ── drawing ── */

export const INK = '#2b2f3a'
const LINE = '#6b7280'
const LABEL = '#1f5fa8'
const TREBLE = 'M1 3.5C-4 3 -4.5 -6 2 -6.8C9 -7.2 12 -1 10 4.5C8 10.5 0 12 -5.5 8C-12.5 2.5 -11 -6.5 -5 -13C1 -19 8 -24 8 -32.5C8 -38 5 -41 3.2 -40.2C-.8 -38.5 -1.6 -30 -.6 -23.5L4.6 14.5C5.3 20.5 2 23.2 -1.8 22.6C-5 22 -5.4 18.6 -3 17.4'
const TREBLE_FAT = ['M9.9 -1C10.6 6 5 10.8 -1.5 9.6', 'M-10.6 -1C-10 -8 -3 -14 1.5 -18.5', 'M7.4 -28C8.6 -35 6 -39.6 3.4 -40']
const BASS = 'M-6.4 -1C-7 -7 -1.5 -10 3.4 -10C9.6 -10 12.6 -6 12.6 0C12.6 9 4 16.5 -7 22'
const BASS_FAT = 'M8 -8.6C13.6 -4 13 5 6 12'

const line = (x1, y1, x2, y2, stroke, width, note) => ({ t: 'line', x1, y1, x2, y2, stroke, width, note })
const path = (d, stroke, width, more) => ({ t: 'path', d, stroke, width, ...more })
const dot = (cx, cy, r, fill, more) => ({ t: 'circle', cx, cy, r, fill, ...more })
const text = (s, x, y, size, weight, fill, note) => ({ t: 'text', s: String(s), x, y, size, weight, fill, note })

/** y of a pitch when the top line is at `y`. */
export const noteY = (p, clef, y, gap = 10) => y + 4 * gap - ((stepOf(p) - BOTTOM[clef]) * gap) / 2

/** The clef sign: the treble curl goes round the G line, the bass dots stand either side of the F line. */
export function clefShapes(kind, x, y, gap = 10) {
  const k = gap / 10
  const more = { transform: `translate(${x} ${y + (kind === 'treble' ? 3 : 1) * gap}) scale(${k})`, round: true }
  if (kind === 'treble') {
    return [path(TREBLE, INK, 2.1, more), ...TREBLE_FAT.map((d) => path(d, INK, 3.4, more)), dot(-2.6, 19.4, 2.6, INK, more)]
  }
  return [path(BASS, INK, 2.6, more), path(BASS_FAT, INK, 3.6, more), dot(-3.6, 0, 3.5, INK, more), dot(17.5, -5, 1.9, INK, more), dot(17.5, 5, 1.9, INK, more)]
}

export const staffLines = (x, y, w, gap = 10) => [0, 1, 2, 3, 4].map((i) => line(x, y + i * gap, x + w, y + i * gap, LINE, 1.4))

/** The short extra lines a note outside the staff needs. */
export function ledgerShapes(p, clef, x, y, gap, note) {
  const d = stepOf(p) - BOTTOM[clef]
  const out = []
  const at = (q) => y + 4 * gap - (q * gap) / 2
  for (let q = -2; q >= d; q -= 2) out.push(line(x - gap, at(q), x + gap, at(q), LINE, 1.6, note))
  for (let q = 10; q <= d; q += 2) out.push(line(x - gap, at(q), x + gap, at(q), LINE, 1.6, note))
  return out
}

/** The head of a note: hollow for a minim and longer. */
export function headShape(x, y, gap, beats, note) {
  const hollow = beats >= 2
  return { t: 'ellipse', cx: x, cy: y, rx: gap * 0.62, ry: gap * 0.43, transform: `rotate(-20 ${x} ${y})`, fill: hollow ? '#fff' : INK, stroke: INK, width: hollow ? 2.2 : 1, note, hollow }
}

function restShapes(x, y, gap, beats, note) {
  const m = y + 2 * gap
  if (beats >= 2) return [{ t: 'rect', x: x - gap * 0.7, y: beats >= 4 ? y + gap : m - gap * 0.5, w: gap * 1.4, h: gap * 0.5, fill: INK, note }]
  const more = { transform: `translate(${x} ${m}) scale(${gap / 10})`, round: true, note }
  if (beats >= 1) return [path('M-3 -13L3.5 -5C.5 -2 .5 0 4 5C-1 3 -4 5 0 11', INK, 2.6, more)]
  return [dot(-2.5, -3.5, 2.2, INK, more), path('M-2.5 -2C0 -1 3 -2 4.5 -5L0 9', INK, 2, more)]
}

const WEIGHT = (b) => (b < 1 ? 0.62 : b < 2 ? 1 : b < 4 ? 1.35 : 1.7)
/** Roughly how wide a word is, so that words under quavers do not run into each other. */
const wordWidth = (s, size) => [...String(s || '')].reduce((sum, ch) => sum + (/[iljtf'.,\-!]/.test(ch) ? 0.36 : /[mwA-Z]/.test(ch) ? 0.82 : 0.6), 0) * size
const labelOf = (n, clef, labels) => (n.n === 'r' || n.n === 'x' ? '' : labels === 'letters' ? n.n[0] : labels === 'solfa' ? solfaOf(n.n, clef) : '')

/** Where the notes of one line go: { cx, unit, widths, space, fits }. */
function spacing(clef, notes, { x, w, gap, labels, labelSize = gap * 1.25, time, showTime }) {
  const rhythm = clef !== 'treble' && clef !== 'bass'
  const cx = x + (rhythm ? gap * 0.6 : gap * 4.2) + (time && showTime ? gap * 1.9 : 0)
  const bars = time ? splitBars(notes, time).length : 1
  const space = x + w - cx - gap * 0.4
  const extra = Math.max(0, bars - 1) * 0.35 + 0.35
  const need = notes.map((n) => {
    const widest = Math.max(wordWidth(labelOf(n, clef, labels), labelSize), wordWidth(n.w, labelSize))
    return widest ? widest + gap * 0.35 : 0
  })
  // Notes share the line by their length, as in the still pictures. Only when a
  // word is wider than its note's share does that note take more and the others less.
  const wide = new Set()
  let unit = 0
  for (let pass = 0; pass <= notes.length; pass += 1) {
    const fixed = [...wide].reduce((sum, i) => sum + need[i], 0)
    unit = (space - fixed) / (notes.reduce((sum, n, i) => sum + (wide.has(i) ? 0 : WEIGHT(n.b)), 0) + extra)
    const more = notes.findIndex((n, i) => !wide.has(i) && need[i] > WEIGHT(n.b) * unit)
    if (more < 0) break
    wide.add(more)
  }
  // Enough room when the bar lines keep some air and no two heads touch.
  const widths = notes.map((n, i) => (wide.has(i) ? need[i] : WEIGHT(n.b) * unit))
  return { cx, unit, widths, fits: unit >= gap * 1.2 && widths.every((v) => v >= gap * 1.35) }
}

/**
 * Lay out one line of music.
 * @returns {{ shapes: object[], notes: {x:number,y:number}[], top: number, bottom: number }}
 *   shapes to draw (each with `note`, the index of the note it belongs to,
 *   when it belongs to one), where each head is, and the highest and lowest y.
 */
export function layoutStaff(clef, notes, { x = 0, y = 0, w = 320, gap = 10, labels = 'none', labelSize = gap * 1.25, time = 4, showTime = true, from = 0, end = 'end' } = {}) {
  const rhythm = clef !== 'treble' && clef !== 'bass'
  const out = rhythm ? [line(x, y + 2 * gap, x + w, y + 2 * gap, '#8b93a3', 1.4)] : [...staffLines(x, y, w, gap), ...clefShapes(clef, x + gap * 1.9, y, gap)]
  const { cx, unit, widths } = spacing(clef, notes, { x, w, gap, labels, labelSize, time, showTime })
  if (time && showTime) {
    const tx = cx - gap * 1.4
    out.push(text(time, tx, y + gap * 1.78, gap * 2.35, 900, INK), text(4, tx, y + gap * 3.78, gap * 2.35, 900, INK))
  }
  const barTop = rhythm ? y + gap : y
  const barEnd = y + (rhythm ? 3 : 4) * gap
  const pos = []
  let px = cx + unit * 0.15
  let t = 0
  notes.forEach((n, k) => {
    if (time && t && Math.abs(t % time) < 1e-6) {
      out.push({ ...line(px + unit * 0.08, barTop, px + unit * 0.08, barEnd, INK, 1.8), bar: true })
      px += unit * 0.35
    }
    pos.push({ x: px + Math.min(widths[k] / 2, gap * 2.2), t })
    px += widths[k]
    t += n.b
  })
  const mid = y + 2 * gap
  const ys = notes.map((n) => (rhythm || !isPitch(n.n) ? mid : noteY(n.n, clef, y, gap)))
  const down = ys.map((ny) => !rhythm && ny <= mid)

  // Beams join the quavers and semiquavers that share a beat.
  const stem = 3.3 * gap
  const rx = gap * 0.56
  const tips = {}
  const groups = beamGroups(notes)
  for (const g of groups) {
    const far = g.map((i) => ys[i]).reduce((a, b) => (Math.abs(b - mid) > Math.abs(a - mid) ? b : a))
    const d = !rhythm && far <= mid
    const tip = d ? Math.max(...g.map((i) => ys[i])) + stem : Math.min(...g.map((i) => ys[i])) - stem
    for (const i of g) { tips[i] = tip; down[i] = d }
    const X = g.map((i) => pos[i].x + (d ? -rx : rx))
    const second = tip + (d ? -1 : 1) * gap * 0.75
    const beam = (x1, x2, by) => out.push({ ...path(`M${x1 - 0.9} ${by}H${x2 + 0.9}`, INK, gap * 0.45), beam: true })
    beam(X[0], X[X.length - 1], tip)
    g.forEach((i, j) => {
      if (notes[i].b !== 0.25) return
      if (j + 1 < g.length && notes[g[j + 1]].b === 0.25) beam(X[j], X[j + 1], second)
      else if (!(j && notes[g[j - 1]].b === 0.25)) out.push({ ...path(`M${X[j]} ${second}H${j ? X[j] - gap * 0.9 : X[j] + gap * 0.9}`, INK, gap * 0.45), beam: true })
    })
  }

  const stemmed = (k) => notes[k].b < 4 && notes[k].n !== 'r'
  const pitched = (k) => stemmed(k) && notes[k].n !== 'x'
  const tipOf = (k) => tips[k] ?? (down[k] ? ys[k] + stem : ys[k] - stem)
  const all = notes.map((_, k) => k)
  const base = Math.max(
    y + 4 * gap, ...ys,
    ...all.filter((k) => k in tips && down[k]).map((k) => tips[k] - gap * 0.6),
    ...all.filter((k) => down[k] && pitched(k)).map((k) => ys[k] + stem - gap * 0.8),
  ) + gap * 1.9
  const size = labelSize
  let bottom = Math.max(clef === 'treble' ? y + 5.5 * gap : y + 4 * gap, ...ys.map((v) => v + gap * 0.6), ...all.filter((k) => down[k] && stemmed(k)).map(tipOf))

  notes.forEach((n, k) => {
    const note = from + k
    const { x: nx } = pos[k]
    const ny = ys[k]
    if (n.n === 'r') { out.push(...restShapes(nx, y, gap, n.b, note)); return }
    if (!rhythm) out.push(...ledgerShapes(n.n, clef, nx, y, gap, note))
    if (n.b < 4) {
      const sx = nx + (down[k] ? -rx : rx)
      const ty = tipOf(k)
      out.push({ ...line(sx, ny, sx, ty, INK, 1.9, note), stem: true })
      const s = down[k] ? -1 : 1
      const flags = k in tips ? 0 : { 0.5: 1, 0.25: 2 }[n.b] || 0
      for (let q = 0; q < flags; q += 1) out.push(path(`M${sx} ${ty + s * q * gap * 0.85}q${gap * 0.15} ${s * gap * 0.8} ${gap * 0.75} ${s * gap * 1.4}`, INK, 2.4, { note }))
    }
    out.push(headShape(nx, ny, gap, n.b, note))
    // The dot of a note on a line goes into the space above it.
    if (n.b === 1.5 || n.b === 3) out.push(dot(nx + gap * 1.05, ny - (Math.abs((ny - y) % gap) < 1 ? gap * 0.3 : 0), gap * 0.18, INK, { note, value: true }))
    const label = labelOf(n, clef, labels)
    if (label) { out.push(text(label, nx, base + gap * 0.5, size, 800, LABEL, note)); bottom = Math.max(bottom, base + gap * 0.9) }
    if (n.w) {
      const wy = base + gap * (labels !== 'none' ? 1.9 : 0.5)
      out.push(text(n.w, nx, wy, size, 600, INK, note))
      bottom = Math.max(bottom, wy + gap * 0.4)
    }
  })
  // The end of a tune is a thin line and a thick line. Every other line of it ends in one thin bar line.
  if (end === 'end' && time) {
    const thick = Math.max(3.4, gap * 0.4)
    const thinX = x + w - thick - gap * 0.45
    out.push({ ...line(thinX, barTop, thinX, barEnd, INK, 1.8), bar: true })
    out.push({ ...line(x + w - thick / 2, barTop, x + w - thick / 2, barEnd, INK, thick), bar: true })
  } else if (end) out.push({ ...line(x + w, barTop, x + w, barEnd, INK, 1.8), bar: true })
  const top = Math.min(clef === 'treble' ? y - 1.3 * gap : y, ...ys.map((v) => v - gap * 0.6), ...all.filter((k) => !down[k] && stemmed(k)).map(tipOf))
  return { shapes: out, notes: pos.map((p, k) => ({ x: p.x, y: ys[k] })), top, bottom }
}

/** The groups of two or more quavers and semiquavers that one beam joins: lists of note indexes. */
export function beamGroups(notes) {
  const starts = []
  notes.reduce((t, n, i) => { starts[i] = t; return t + n.b }, 0)
  const short = (i) => notes[i] && notes[i].b < 1 && notes[i].n !== 'r'
  const beat = (i) => Math.floor(starts[i] + 1e-6)
  const out = []
  for (let k = 0; k < notes.length;) {
    const g = [k]
    while (short(k) && short(g[g.length - 1] + 1) && beat(g[g.length - 1] + 1) === beat(k)) g.push(g[g.length - 1] + 1)
    if (g.length > 1) out.push(g)
    k = g[g.length - 1] + 1
  }
  return out
}

/**
 * A whole tune, broken into lines of `perLine` bars. When the words would not
 * fit, every line gets fewer bars instead.
 */
export function layoutTune(tune, { perLine = 2, w = 320, gap = 10, labels = 'none', labelSize } = {}) {
  const notes = tune?.notes || []
  if (!notes.length) return []
  const bars = splitBars(notes)
  const linesOf = (n) => Array.from({ length: Math.ceil(bars.length / n) }, (_, i) => bars.slice(i * n, i * n + n).flatMap((b) => b.notes))
  const opts = (i) => ({ x: 0, w, gap, labels, labelSize, time: 4, showTime: i === 0 })
  let n = perLine
  while (n > 1 && !linesOf(n).every((l, i) => spacing(tune.clef, l, opts(i)).fits)) n = Math.floor(n / 2)
  const lines = linesOf(n)
  let from = 0
  return lines.map((l, i) => {
    const laid = layoutStaff(tune.clef, l, { ...opts(i), from, end: i === lines.length - 1 ? 'end' : 'line' })
    from += l.length
    return laid
  })
}
