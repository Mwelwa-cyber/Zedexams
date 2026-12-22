/**
 * calcCore — the working calculator behind the calculator card (`calclab`,
 * rendered by CalcLab.jsx) for Grade 7 Technology Studies 7.3 Calculator.
 *
 * It behaves like the calculator the textbook shows on a computer:
 *
 *   • standard   — works from left to right, one step at a time, so
 *                  2 + 3 × 4 gives 20. The % key works here.
 *   • scientific — multiplies and divides before it adds and subtracts, so
 *                  2 + 3 × 4 gives 14, and it has x², x³, ³√ and brackets.
 *
 * `press(state, key)` is pure and returns a new state, so plain `node` tests
 * can run whole sums through it. No React here.
 */

/** Every key: what is printed on it and how a screen reader says it. */
export const CALC_KEYS = {
  0: ['0', '0'], 1: ['1', '1'], 2: ['2', '2'], 3: ['3', '3'], 4: ['4', '4'],
  5: ['5', '5'], 6: ['6', '6'], 7: ['7', '7'], 8: ['8', '8'], 9: ['9', '9'],
  '.': ['.', 'decimal point'],
  '+': ['+', 'plus'], '-': ['−', 'minus'], '*': ['*', 'multiply'], '/': ['/', 'divide'], '=': ['=', 'equals'],
  C: ['C', 'clear'], CE: ['CE', 'clear entry'], BS: ['←', 'backspace'],
  SIGN: ['±', 'plus minus'], PCT: ['%', 'percent'], INV: ['1/x', 'one over x'],
  SQRT: ['√', 'square root'], SQR: ['x²', 'square'], CUBE: ['x³', 'cube'], CBRT: ['³√x', 'cube root'],
  '(': ['(', 'open bracket'], ')': [')', 'close bracket'],
  MC: ['MC', 'memory clear'], MR: ['MR', 'memory recall'], MS: ['MS', 'memory store'],
  'M+': ['M+', 'memory add'], 'M-': ['M−', 'memory subtract'], MRC: ['MRC', 'memory recall and clear'],
}

/** On a pocket calculator these keys carry a different sign. */
const POCKET_LABELS = { '*': '×', '/': '÷', C: 'ON/C' }

export function keyLabel(key, look = 'computer') {
  if (look === 'pocket' && POCKET_LABELS[key]) return POCKET_LABELS[key]
  return CALC_KEYS[key]?.[0] ?? ''
}

export const keyName = (key) => CALC_KEYS[key]?.[1] ?? String(key)

/** Rows of keys as they are laid out. `=2v` is two rows tall, `0=2h` two keys wide. */
const STANDARD_ROWS = [
  ['MC', 'MR', 'MS', 'M+', 'M-'],
  ['BS', 'CE', 'C', 'SIGN', 'SQRT'],
  ['7', '8', '9', '/', 'PCT'],
  ['4', '5', '6', '*', 'INV'],
  ['1', '2', '3', '-', '='],
  ['0', '.', '+'],
]
const POCKET_ROWS = [
  ['C', 'SIGN', 'SQRT', 'PCT'],
  ['MRC', 'M-', 'M+', 'CE'],
  ['7', '8', '9', '/'],
  ['4', '5', '6', '*'],
  ['1', '2', '3', '-'],
  ['0', '.', '=', '+'],
]
export const SCIENCE_KEYS = ['SQR', 'CUBE', 'CBRT', '(', ')']

export function calcLayout(look, type) {
  if (look === 'pocket') return { columns: 4, keys: POCKET_ROWS.flat() }
  return { columns: 5, keys: [...(type === 'scientific' ? SCIENCE_KEYS : []), ...STANDARD_ROWS.flat()] }
}

const MAX_DIGITS = 12
const DIGIT = /^[0-9]$/
const OPS = ['+', '-', '*', '/']
const SHOW = { '+': '+', '-': '−', '*': '*', '/': '/' }

/** A result as the display shows it: 12 figures, no zeros left hanging. */
export function showNumber(n) {
  if (!Number.isFinite(n)) return 'Error'
  const r = Number(n.toPrecision(MAX_DIGITS))
  if (r === 0) return '0'
  const size = Math.abs(r)
  if (size >= 1e13 || size < 1e-9) return r.toExponential().replace('e+', 'e')
  const text = r.toFixed(11)
  return text.replace(/0+$/, '').replace(/\.$/, '')
}

export function newCalc(type = 'standard', mem = 0) {
  return {
    type, mem, entry: '0', typing: true, val: 0, label: '', stack: [], line: [],
    afterOp: false, done: false, worked: false, error: '', repeat: null, log: [],
  }
}

/** What the big line of the display says. */
export const shown = (s) => s.error || (s.typing ? s.entry : showNumber(s.val))
/** What the small line above it says: the sum so far. */
export const sumLine = (s) => [...s.line, s.done || s.typing ? '' : s.label].filter(Boolean).join(' ')

const current = (s) => (s.typing ? parseFloat(s.entry) || 0 : s.val)
const rank = (type, op) => (type === 'scientific' && (op === '*' || op === '/') ? 2 : 1)

function apply(a, op, b) {
  if (op === '+') return a + b
  if (op === '-') return a - b
  if (op === '*') return a * b
  return b === 0 ? NaN : a / b
}

const fail = (s, error) => ({ ...s, error, typing: false, stack: [], line: [], label: '', afterOp: false, done: true, worked: false })

/** Work out every waiting step that comes before `minRank`, stopping at a bracket. */
function reduce(stack, value, type, minRank) {
  const rest = stack.slice()
  let v = value
  while (rest.length && rest[rest.length - 1].op !== '(' && rank(type, rest[rest.length - 1].op) >= minRank) {
    const top = rest.pop()
    v = apply(top.v, top.op, v)
  }
  return { rest, v }
}

function pressDigit(s, key) {
  if (s.typing) {
    const digits = s.entry.replace(/[^0-9]/g, '').length
    if (key === '.') return s.entry.includes('.') ? s : { ...s, entry: `${s.entry}.` }
    if (digits >= MAX_DIGITS) return s
    const entry = s.entry === '0' ? key : s.entry === '-0' ? `-${key}` : s.entry + key
    return { ...s, entry, afterOp: false, worked: false }
  }
  return {
    ...s, entry: key === '.' ? '0.' : key, typing: true, label: '', afterOp: false, done: false, worked: false,
    line: s.done ? [] : s.line,
  }
}

function pressOp(s, key) {
  if (s.afterOp && s.stack.length && s.stack[s.stack.length - 1].op !== '(') {
    // A second sign takes the place of the first.
    const stack = s.stack.slice()
    stack[stack.length - 1] = { ...stack[stack.length - 1], op: key }
    return { ...s, stack, line: [...s.line.slice(0, -1), SHOW[key]] }
  }
  const { rest, v } = reduce(s.stack, current(s), s.type, rank(s.type, key))
  if (!Number.isFinite(v)) return fail(s, 'Cannot divide by zero')
  const line = s.done ? [] : s.line
  const mine = s.closed ? [] : [s.label || showNumber(current(s))]
  return {
    ...s, stack: [...rest, { v, op: key }], val: v, typing: false, label: '', line: [...line, ...mine, SHOW[key]],
    afterOp: true, done: false, worked: false, closed: false,
  }
}

function pressEquals(s) {
  const b = current(s)
  if (!s.stack.length) {
    if (s.done && s.repeat) {
      const v = apply(s.val, s.repeat.op, s.repeat.v)
      return { ...s, val: v, line: [showNumber(s.val), SHOW[s.repeat.op], showNumber(s.repeat.v), '='], worked: true }
    }
    return { ...s, val: b, typing: false, line: [s.label || showNumber(b), '='], label: '', done: true, worked: s.worked }
  }
  const top = s.stack[s.stack.length - 1]
  let rest = s.stack
  let v = b
  while (rest.length) {
    const r = reduce(rest, v, s.type, 0)
    v = r.v
    rest = r.rest.slice(0, -1) // an open bracket closes by itself
    if (!r.rest.length) break
  }
  if (!Number.isFinite(v)) return fail(s, 'Cannot divide by zero')
  const mine = s.closed ? [] : [s.label || showNumber(b)]
  return {
    ...s, stack: [], val: v, typing: false, label: '', line: [...s.line, ...mine, '='], afterOp: false,
    done: true, worked: true, closed: false, repeat: top.op === '(' ? null : { op: top.op, v: b },
  }
}

const UNARY = {
  SQRT: ['sqrt', (x) => (x < 0 ? NaN : Math.sqrt(x))],
  SQR: ['sqr', (x) => x * x],
  CUBE: ['cube', (x) => x * x * x],
  CBRT: ['cuberoot', (x) => Math.cbrt(x)],
  INV: ['reciproc', (x) => (x === 0 ? NaN : 1 / x)],
}

function pressUnary(s, key) {
  const x = current(s)
  const [name, work] = UNARY[key]
  const v = work(x)
  if (!Number.isFinite(v)) return fail(s, key === 'INV' ? 'Cannot divide by zero' : 'Invalid input')
  return {
    ...s, val: v, typing: false, label: `${name}(${s.label || showNumber(x)})`, line: s.done ? [] : s.line,
    afterOp: false, done: false, worked: true, closed: false,
  }
}

function pressPercent(s) {
  const b = current(s)
  const top = s.stack[s.stack.length - 1]
  if (!top) return { ...s, val: b / 100, typing: false, label: '', line: [showNumber(b), '%', '='], done: true, worked: true }
  if (top.op === '+' || top.op === '-') {
    // 200 + 10 % : the ten per cent of 200, ready for =
    const part = (top.v * b) / 100
    return { ...s, val: part, typing: false, label: showNumber(part), afterOp: false, worked: false }
  }
  const v = apply(top.v, top.op, b / 100)
  if (!Number.isFinite(v)) return fail(s, 'Cannot divide by zero')
  return { ...s, stack: [], val: v, typing: false, label: '', line: [...s.line, showNumber(b), '%', '='], afterOp: false, done: true, worked: true, repeat: null }
}

function pressMemory(s, key) {
  const x = current(s)
  const hold = { ...s, val: x, typing: false, label: s.typing ? showNumber(x) : s.label, worked: s.worked }
  if (key === 'MS') return { ...hold, mem: x }
  if (key === 'M+') return { ...hold, mem: s.mem + x }
  if (key === 'M-') return { ...hold, mem: s.mem - x }
  if (key === 'MC' || (key === 'MRC' && s.log[s.log.length - 1] === 'MRC')) return { ...s, mem: 0 }
  return { ...s, val: s.mem, typing: false, label: showNumber(s.mem), line: s.done ? [] : s.line, afterOp: false, done: false, worked: true }
}

function pressBracket(s, key) {
  if (key === '(') {
    return { ...s, stack: [...s.stack, { v: 0, op: '(' }], line: [...(s.done ? [] : s.line), '('], entry: '0', typing: true, label: '', afterOp: false, done: false, worked: false, closed: false }
  }
  if (!s.stack.some((x) => x.op === '(')) return s
  const { rest, v } = reduce(s.stack, current(s), s.type, 0)
  if (!Number.isFinite(v)) return fail(s, 'Cannot divide by zero')
  const mine = s.closed ? [] : [s.label || showNumber(current(s))]
  return { ...s, stack: rest.slice(0, -1), val: v, typing: false, label: '', line: [...s.line, ...mine, ')'], afterOp: false, worked: false, closed: true }
}

function step(s, key) {
  if (key === 'CE') return s.error ? newCalc(s.type, s.mem) : { ...s, entry: '0', typing: true, label: '', afterOp: false, worked: false, line: s.done ? [] : s.line, done: false }
  if (s.error) return DIGIT.test(key) ? pressDigit(newCalc(s.type, s.mem), key) : s
  if (DIGIT.test(key) || key === '.') return pressDigit(s, key)
  if (OPS.includes(key)) return pressOp(s, key)
  if (key === '=') return pressEquals(s)
  if (UNARY[key]) return s.type === 'standard' && ['SQR', 'CUBE', 'CBRT'].includes(key) ? s : pressUnary(s, key)
  if (key === 'PCT') return s.type === 'scientific' ? s : pressPercent(s)
  if (key === '(' || key === ')') return s.type === 'scientific' ? pressBracket(s, key) : s
  if (key === 'BS') {
    if (!s.typing) return s
    const cut = s.entry.slice(0, -1)
    return { ...s, entry: cut === '' || cut === '-' ? '0' : cut }
  }
  if (key === 'SIGN') {
    if (s.typing) return { ...s, entry: s.entry.startsWith('-') ? s.entry.slice(1) : `-${s.entry}` }
    return { ...s, val: -s.val, label: s.label ? `negate(${s.label})` : showNumber(-s.val), line: s.done ? [] : s.line, done: false, afterOp: false }
  }
  if (['MC', 'MR', 'MS', 'M+', 'M-', 'MRC'].includes(key)) return pressMemory(s, key)
  return s
}

/** Press one key. Pure: the old state is never changed. */
export function press(state, key) {
  if (!CALC_KEYS[key]) return state
  if (key === 'C') return newCalc(state.type, state.mem)
  const next = step(state, key)
  return { ...next, log: [...state.log, key].slice(-60) }
}

export const pressAll = (state, keys) => (keys || []).reduce(press, state)

/**
 * Has the learner done the sum? The display must show the answer, and the
 * calculator must have worked it out: typing "55" is not adding 25 and 30.
 */
export function sumDone(state, task) {
  if (state.error || !state.worked || state.typing) return false
  if (showNumber(state.val) !== showNumber(task.answer)) return false
  const signs = (task.keys || []).filter((k) => !DIGIT.test(k) && k !== '.' && k !== '=')
  return signs.every((k) => state.log.includes(k))
}

/**
 * The next key of the shown way, or null when the learner has left it (a
 * wrong key, or a way of their own): then the card says to press C.
 */
export function nextKey(state, keys) {
  const list = keys || []
  if (state.log.length >= list.length) return null
  return state.log.every((k, i) => k === list[i]) ? list[state.log.length] : null
}

/* ── opening the calculator ─────────────────────────────────────────
   Each screen is one click. `go` is the right thing to click; anything else
   gets its hint and stays where it is. */
export const START_PATHS = {
  old: {
    name: 'an older computer',
    screens: [
      { ask: 'Click the **Start** button. It is in the bottom left corner of the screen.', kind: 'desktop', items: [{ t: 'Start', go: true, start: true }] },
      { ask: 'The Start menu is open. Click **All Programs**.', kind: 'menu', items: [
        { t: 'Documents', icon: '📁', hint: 'Documents holds your own files. The programs are under All Programs.' },
        { t: 'Pictures', icon: '🖼', hint: 'Pictures holds photos. The programs are under All Programs.' },
        { t: 'All Programs', icon: '▶', go: true },
      ] },
      { ask: 'Now click the folder that holds small, useful programs: **Accessories**.', kind: 'menu', items: [
        { t: 'Accessories', icon: '📁', go: true },
        { t: 'Games', icon: '📁', hint: 'The calculator is not a game. Look for Accessories.' },
        { t: 'Startup', icon: '📁', hint: 'Startup holds programs that open by themselves. Look for Accessories.' },
      ] },
      { ask: 'Click **Calculator**.', kind: 'menu', items: [
        { t: 'Calculator', icon: '🧮', go: true },
        { t: 'Notepad', icon: '📄', hint: 'Notepad is for typing short notes. Look for Calculator.' },
        { t: 'Paint', icon: '🎨', hint: 'Paint is for drawing pictures. Look for Calculator.' },
      ] },
    ],
    end: 'The calculator is open! The way is **Start**, **All Programs**, **Accessories**, **Calculator**.',
  },
  search: {
    name: 'the search box',
    screens: [
      { ask: 'Click the **Start** button.', kind: 'desktop', items: [{ t: 'Start', go: true, start: true }] },
      { ask: 'Click the **search box**, so that you can type in it.', kind: 'menu', items: [
        { t: 'Documents', icon: '📁', hint: 'You want to search. Click the search box at the bottom.' },
        { t: 'Pictures', icon: '🖼', hint: 'You want to search. Click the search box at the bottom.' },
        { t: 'Search', icon: '🔍', go: true, box: true },
      ] },
      { ask: 'You typed **calculator**. Click the right result.', kind: 'menu', typed: 'calculator', items: [
        { t: 'Calculator', icon: '🧮', go: true },
        { t: 'Calendar', icon: '📅', hint: 'A calendar shows dates. Look for Calculator.' },
      ] },
    ],
    end: 'The calculator is open! **Start**, type **calculator**, then click **Calculator**. This way works on old and new computers.',
  },
}
