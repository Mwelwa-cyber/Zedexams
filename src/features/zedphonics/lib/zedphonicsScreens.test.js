/**
 * The sums behind the Zedphonics screens: fitting and turning the page, sliding
 * a finger under a word, the alphabet run and what is kept on the device.
 *
 * Run: npm run test:zedphonics-screens
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PICTURE_GAME } from './pictureGame.js'
import { cheerFor, choose, goOn, helped, optionsAt, roundOf, starsFor, startRound } from './roundCore.js'
import { underStrip } from './stripFit.js'
import { RUDE, WORD_GAME, askSound, built, glowing, nextBuild, placeTile, startBuild } from './wordGame.js'
import { fitStage, moveIn, spotIn, stageTransform } from './stageFitCore.js'
import { freshSlide, partAt, partNow, slideStep, slideTo, slideUp, wordSize } from './slideCore.js'
import { freshRead, mostOff, readShare, readStep, readTo, readUp, wordAt } from './sentenceCore.js'
import { ALL_LETTERS, checkSound, openLetter, openSound, soundAfter, soundDone } from './alphabetCore.js'
import { ALPHABET, PICTURES, STAGES, lessonFor, lessonSteps } from './zedphonicsContent.js'
import { doorFit, wordToTry } from './doors.js'
import { TRACE_LETTERS } from './traceLetters.js'
import { freshTrace, pathPoints, roomOf, spotAt, traceStep, traceStrokes, traceTo, tracedOf } from './traceCore.js'
import { ZEDPHONICS_BASE, alphabetPath, birdsPath, checkPath, classPath, everydayPath, guidePath, lessonPath, picturesPath, soundsPath, stagePath, storiesPath, teacherPath, wordsPath, worksheetsPath } from './paths.js'
import { BIRD_GROUPS } from './birds.js'
import { SONG, songOf } from './birdSong.js'
import { A_DAY, KNOWN, NO_DAYS, dayKey, dayNumber, finishDay, nextWord, optionsOf, startWords, tapWord, wordsOn } from './everydayCore.js'
import { EVERYDAY_GROUPS, EVERYDAY_WORDS } from './everydayWords.js'
import { BARS, BIRD_H, BIRD_W, RIGHT, WIN, barsGone, flightOf, flockFit, flockOf, nextTurn, rowOf, startPart, tapBird, turnDone } from './birdsCore.js'

// ── Fitting ────────────────────────────────────────────────────────────────
const near = (a, b, by = 2) => Math.abs(a - b) <= by
for (const [w, h, name] of [[390, 844, 'phone'], [360, 640, 'small phone'], [360, 560, 'small phone, browser bars'],
  [320, 480, 'tiny'], [820, 1180, 'tablet']]) {
  const up = fitStage(w, h)
  assert.equal(up.up, true, `${name} upright is turned`)
  // Turned, the layout is as wide as the phone is tall, and fills it exactly.
  assert.ok(near(up.w * up.k, h) && near(up.h * up.k, w), `${name}: does not fill the screen`)
  assert.match(stageTransform(up), /^translateX\(\d+px\) rotate\(90deg\) scale\(/)
  // Once the phone itself is turned nothing is turned again, and it looks the same.
  const side = fitStage(h, w)
  assert.equal(side.up, false, `${name} sideways is not turned twice`)
  assert.doesNotMatch(stageTransform(side), /rotate/)
  assert.deepEqual([side.w, side.h, side.k], [up.w, up.h, up.k], `${name}: differs between the two ways of holding it`)
  assert.ok(up.midH >= 320 && up.midW >= 380, `${name}: no room left in the middle`)
}
assert.ok(fitStage(1180, 820).k > 1, 'a tablet gets the same layout, larger')
const pc = fitStage(1366, 768, { mouse: true })
assert.deepEqual([pc.wide, pc.up, pc.k, stageTransform(pc)], [true, false, 1, 'none'])
assert.equal(fitStage(1366, 768, { mouse: true, rails: true }).midW, 1366 - 484)
assert.equal(fitStage(700, 1000, { mouse: true }).up, false, 'a tall computer window is not turned')
assert.ok(Number.isFinite(fitStage(0, 0).k))

// ── Touches along the turned axis ──────────────────────────────────────────
const box = { left: 100, top: 200, width: 50, height: 400 }
assert.deepEqual(spotIn({ clientX: 150, clientY: 200 }, box, true), { x: 0, y: 0 }) // top right of the phone = top left for the child
assert.deepEqual(spotIn({ clientX: 100, clientY: 600 }, box, true), { x: 1, y: 1 })
assert.deepEqual(spotIn({ clientX: 125, clientY: 300 }, box, false), { x: 0.5, y: 0.25 })
assert.deepEqual(moveIn(0, 20, { up: true, k: 2 }), { x: 10, y: -0 })
assert.deepEqual(moveIn(-20, 0, { up: true, k: 2 }), { x: 0, y: 10 })
assert.deepEqual(moveIn(20, 10, { up: false, k: 1 }), { x: 20, y: 10 })

// ── Sliding slowly: no sound is skipped ────────────────────────────────────
const slow = { parts: 3, fast: false }
let s = slideTo(freshSlide(), 0.2, slow)
assert.equal(partNow(s, 3), 0)
s = slideTo(s, 2.9, slow)
assert.equal(s.at, 1, 'a jump to the end moves on by one sound')
assert.equal(s.done, false)
s = slideUp(s, slow)
assert.equal(s.at, 1, 'the tortoise waits where it was left')
s = slideTo(slideTo(s, 2, slow), 2.95, slow)
assert.deepEqual([s.done, s.at, partNow(s, 3)], [true, 3, -1])
assert.equal(slideTo(s, 0, slow), s, 'a finished slide stays finished')
s = freshSlide()
for (let i = 0; i < 3; i += 1) s = slideStep(s, 1, slow)
assert.equal(s.done, true, 'the arrow keys read it too')

// ── Sliding fast: the whole word in one go ─────────────────────────────────
const fast = { parts: 3, fast: true }
assert.equal(slideTo(freshSlide(), 1, { ...fast, from: 0 }).done, true, 'a quick finger that went right across has read it')
assert.equal(slideTo(freshSlide(), 1, { ...fast, from: 0.9 }).done, false)
assert.equal(slideTo(freshSlide(), 1, fast).done, false, 'a tap at the end is not reading')
let f = slideTo(slideTo(freshSlide(), 0.4, fast), 1, fast)
assert.equal(f.done, true)
f = slideUp(slideTo(freshSlide(), 0.6, fast), fast)
assert.equal(f.at, 0, 'lifted early, the hare goes back')
f = freshSlide()
for (let i = 0; i < 4; i += 1) f = slideStep(f, 1, fast)
assert.equal(f.done, true)

const marks = [{ l: 0, r: 100 }, { l: 112, r: 212 }]
assert.deepEqual([partAt(-5, marks), partAt(50, marks), partAt(106, marks), partAt(162, marks), partAt(999, marks)], [0, 0.5, 1, 1.5, 2])

// ── Tracing: the mark follows the finger, and only along the letter ────────
const round = ([x, y]) => [Math.round(x), Math.round(y)]
assert.deepEqual(pathPoints('M4 8H10V20L0 0'), [[4, 8], [10, 8], [10, 20], [0, 0]])
// An arc is on the side its two flags say: o goes left first, then back up on the right.
const o = pathPoints(TRACE_LETTERS.o.strokes[0])
assert.deepEqual([o[24], o[72]].map(round), [[0, 75], [50, 75]])

/** A finger that goes along every stroke, `off` to one side of it, in jumps of `by`. */
function finger(strokes, { off = 0, by = 9 } = {}) {
  return strokes.map((s) => {
    const way = []
    for (let at = 0; ; at = Math.min(s.length, at + by)) {
      const p = spotAt(s, at)
      const side = (p.turn + 90) * Math.PI / 180
      way.push([p.x + Math.cos(side) * off, p.y + Math.sin(side) * off])
      if (at >= s.length) return way
    }
  })
}
const follow = (state, way, strokes, room) => way.reduce((t, p, i) => traceTo(t, way[Math.max(0, i - 1)], p, strokes, room), state)

for (const [name, shape] of Object.entries(TRACE_LETTERS)) {
  const strokes = traceStrokes(shape)
  const room = roomOf(shape)
  for (const off of [0, 14, -14]) {
    for (const by of [3, 25]) {
      // Lifted between strokes, and never lifted at all.
      const ways = finger(strokes, { off, by })
      assert.equal(ways.reduce((t, w) => follow(t, w, strokes, room), freshTrace()).done, true, `${name}: a finger ${off} off, by ${by}, does not trace it`)
      assert.equal(follow(freshTrace(), ways.flat(), strokes, room).done, true, `${name}: not in one go, ${off} off, by ${by}`)
    }
  }
  // Each stroke waits its turn: a finger on a later one, or at the end, moves nothing.
  const ways = finger(strokes)
  const [x, y] = ways[0][0]
  for (const way of [...ways.slice(1), [ways[0].at(-1)]]) {
    if (Math.hypot(way[0][0] - x, way[0][1] - y) > 1) assert.deepEqual(traceTo(freshTrace(), way[0], way[0], strokes, room), freshTrace(), `${name}: starts away from number 1`)
  }
  // Lifted halfway, it waits there, and does not go on by itself.
  if (strokes[0].length > 100) {
    const half = follow(freshTrace(), ways[0].slice(0, Math.ceil(ways[0].length / 2)), strokes, room)
    assert.ok(half.begun && !half.done && half.stroke === 0 && half.at > 20, `${name}: no way in`)
    const held = follow(half, Array(50).fill(ways[0][Math.ceil(ways[0].length / 2) - 1]), strokes, room)
    assert.ok(held.at - half.at < 2, `${name}: traces itself`)
    const back = traceTo({ ...half, on: false }, [-500, -500], [-500, -500], strokes, room)
    assert.deepEqual([back.at, back.on], [half.at, false], `${name}: loses its place`)
    const rest = ways[0].slice(Math.ceil(ways[0].length / 2) - 1)
    const whole = [rest, ...ways.slice(1)].reduce((t, w) => follow(t, w, strokes, room), { ...half, on: false })
    assert.equal(whole.done, true, `${name}: cannot carry on from where it was left`)
  }
  // The arrow key goes all the way too, a little at a time.
  let k = freshTrace()
  let presses = 0
  while (!k.done && presses < 80) { const was = tracedOf(k, strokes); k = traceStep(k, strokes); presses += 1; assert.ok(tracedOf(k, strokes) >= was) }
  assert.ok(k.done && tracedOf(k, strokes) === 100, `${name}: the arrow key does not finish it`)
}
// Around, up and down again, without lifting: the first stroke ends at number 2.
for (const name of ['a', 'd', 'g', 'q', 'u']) {
  const [one, two] = traceStrokes(TRACE_LETTERS[name])
  assert.deepEqual(round(one.points.at(-1)), round(two.points[0]), `${name}: does not go up to number 2`)
}
{
  // A straight scribble from number 1 to the end of d does not trace it.
  const strokes = traceStrokes(TRACE_LETTERS.d)
  const cut = traceTo(freshTrace(), strokes[0].points[0], strokes[1].points.at(-1), strokes, roomOf(TRACE_LETTERS.d))
  assert.ok(!cut.done && cut.stroke === 0 && cut.at < 60)
}

// Words are drawn as large as they fit, and always fit.
for (const [w, h] of [[596, 378], [300, 320], [380, 330]]) {
  for (const word of ['it', 'sat', 'mat']) {
    const size = wordSize([...word], w, h)
    assert.ok(size >= 40 && size * 1.2 + 76 <= h + 1, `${word} is too tall for ${w}x${h}`)
  }
}

// Four parts, two of them two letters: launch, on the smallest phone's fast slide.
assert.ok(wordSize(['l', 'au', 'n', 'ch'], 282, 348) * (0.6 + 1.16 + 0.6 + 1.1) + 56 + 4 * 20 + 3 * 12 <= 283)

// ── The alphabet ───────────────────────────────────────────────────────────
let a = openLetter(0)
assert.deepEqual([soundDone(a), soundAfter(a, 2), soundAfter(a, 1)], [false, 1, null])
a = checkSound(checkSound(a))
assert.deepEqual([soundDone(a), a.ok], [true, [0]])
a = checkSound(openSound(a, 1))
assert.deepEqual([soundDone(a), soundAfter(a, 2)], [true, null], 'the last sound has none after it')
assert.deepEqual([soundDone(openSound(a, 0)), soundAfter(openSound(a, 0), 2)], [true, null], 'the first stays done, and going back to it does not run on')
assert.equal(openLetter(99).i, ALL_LETTERS)
assert.equal(openLetter(-1).i, 0)
assert.equal(ALPHABET.length, ALL_LETTERS)

// ── Where it lives, and who the routes let in ─────────────────────────────────
for (const path of [ZEDPHONICS_BASE, alphabetPath(), lessonPath('t')]) assert.match(path, /^\/zedphonics/)
const app = readFileSync(new URL('../../../app/App.jsx', import.meta.url), 'utf8')
// Only these are outside ZedphonicsPaidOnly: the free ones, and the front page that shows the locks.
const paidRoutes = app.slice(app.indexOf('<ZedphonicsPaidOnly />'), app.indexOf('path="/admin/zedphonics/*"'))
const every = [...app.matchAll(/path="(\/zedphonics[^"]*)"/g)].map(([, path]) => path)
assert.deepEqual(every.filter((path) => !paidRoutes.includes(`path="${path}"`)), [
  ZEDPHONICS_BASE, alphabetPath(), teacherPath(), guidePath(), soundsPath(), worksheetsPath(),
])
for (const path of [lessonPath(':sound'), checkPath(':stage'), birdsPath(), picturesPath(), wordsPath(), everydayPath(), storiesPath(), classPath()]) assert.ok(paidRoutes.includes(`path="${path}"`), path)
// Every teacher has these four; a learner has none of them.
for (const path of [teacherPath(), guidePath(), soundsPath(), worksheetsPath()]) {
  assert.match(app, new RegExp(`path="${path}"\\s+element=\\{<ProtectedRoute requiredRole="teacher"><Zedphonics\\w+ /></ProtectedRoute>\\}`), path)
}

// ── What is kept on the device ─────────────────────────────────────────────
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
}
globalThis.window = { localStorage: globalThis.localStorage }
const { markMatched, readMatched, markBirds, markDone, markPassed, readAccess, readBirds, readDone, writeAllOpen, readEveryday, writeEveryday, markStory, readStories } = await import('./progressStore.js')
assert.deepEqual(readDone('one'), [])
assert.deepEqual(markDone('one', 's'), ['s'])
assert.deepEqual(markDone('one', 's'), ['s'], 'once is enough')
assert.deepEqual(markDone('one', 'nope'), ['s'], 'only real sounds')
assert.deepEqual(markDone('one', 'a'), ['s', 'a'])
assert.deepEqual(readDone('two'), [], 'another account on the same phone starts fresh')
for (const key of store.keys()) store.set(key, '{broken')
assert.deepEqual(readDone('one'), [])

// ── Sliding under a sentence ───────────────────────────────────────────────
const line = { marks: [{ l: 26, r: 126 }, { l: 146, r: 346 }, { l: 366, r: 446 }, { l: 466, r: 666 }], wide: 400 }
assert.equal(mostOff(666, 400), 292)
assert.equal(mostOff(300, 400), 0, 'a line that fits does not move')
assert.deepEqual([26, 110, 146, 660].map((at) => wordAt(at, line.marks)), [0, 1, 1, 4])
const start = { off: 0, knob: 26 }
let r = readTo(freshRead(), 60, start, line)
assert.deepEqual([r.at, r.off, r.done], [146, 60, false], 'the marker stays under the finger while the line moves')
r = readTo(freshRead(), 390, start, line)
assert.deepEqual([r.at, r.done], [346, false], 'a jump moves on by one word only')
r = readUp(r, line)
assert.deepEqual([r.off, r.at, r.held], [292, 366, false], 'the word to read next glides to the front')
for (let dx = 10; dx <= 380; dx += 10) r = readTo(dx === 10 ? freshRead() : r, dx, start, line)
assert.deepEqual([r.done, r.at, r.off], [true, 666, 292], 'one slide across the screen reads the whole line')
assert.equal(readTo(r, 0, start, line), r, 'a finished sentence stays finished')
assert.deepEqual(line.marks.map((_, i) => readShare({ at: 246 }, i, line.marks)), [1, 0.5, 0, 0])
r = freshRead()
for (const want of [146, 366, 466]) { r = readStep(r, 1, line); assert.equal(r.at, want) }
assert.equal(readStep(r, -1, line).at, 366)
assert.equal(readStep(r, 1, line).done, true)

// ── The birds game ─────────────────────────────────────────────────────────
// Every bird sings in its own voice: a right one bright and rising, another soft, low and falling. Both are short.
for (const right of [true, false]) {
  const songs = Array.from({ length: 12 }, (_, i) => songOf(i, right))
  assert.equal(new Set(songs.map((s) => JSON.stringify(s))).size, 12, 'no two of twelve birds sound the same')
  for (const { loud, notes } of songs) {
    const last = notes.at(-1)
    assert.ok(loud <= 0.12 && (last[2] + last[3]) * 1000 <= SONG, 'gentle, and over before the word is said')
    assert.equal(last[1] > last[0], right)
    for (const [from, to] of notes) for (const hz of [from, to]) assert.ok(right ? hz > 1700 && hz < 3800 : hz > 700 && hz < 1500, `${hz} Hz`)
  }
}
for (const { n, parts } of BIRD_GROUPS) {
  for (const part of parts) {
    let game = startPart(part)
    let turns = 0
    while (game) {
      const { t } = game.turns[game.at]
      const birds = flockOf(game)
      const right = birds.flatMap((text, i) => (text === t ? [i] : []))
      assert.deepEqual([birds.length, right.length], [12, RIGHT], `group ${n}, ${t}`)
      // Every row carries one to find, so none can be ignored.
      for (const rows of [2, 3]) assert.equal(new Set(right.map((i) => rowOf(i, rows))).size, rows, `group ${n}, ${t}: a row has none`)
      for (const i of right) { assert.equal(turnDone(game), false); game = tapBird(game, i) }
      assert.equal(turnDone(game), true)
      assert.equal(tapBird(game, birds.findIndex((text) => text !== t)), game, 'a finished turn takes no more taps')
      turns += 1
      assert.equal(game.points, turns * RIGHT)
      game = nextTurn(game)
    }
    assert.equal(turns, part.length)
  }
}
let play = startPart(BIRD_GROUPS[0].parts[0])
const [yes, no] = [flockOf(play).indexOf('s'), flockOf(play).findIndex((text) => text !== 's')]
play = tapBird(play, yes)
assert.equal(tapBird(play, yes), play, 'the same bird counts once')
assert.equal(tapBird(play, 99), play)
play = tapBird(play, no)
assert.deepEqual([play.points, play.near, play.help, play.turns.length], [1, no, false, 8], 'a miss costs no points')
assert.equal(play.bars, BARS - 1, 'but it costs a bar')
play = tapBird(play, no)
assert.deepEqual([play.points, play.help, play.turns.length], [1, true, 9], 'two misses bring help, and the sound comes back')
play = tapBird(play, no)
assert.equal(play.turns.length, 9, 'it comes back once')
play = nextTurn(play)
assert.deepEqual([play.turns[play.at].t, flockOf(play).length, flockOf(play).filter((text) => text === 's').length, play.help, play.misses], ['s', 6, RIGHT, false, 0], 'with fewer birds')
play = tapBird(tapBird(play, 1), 1)
assert.deepEqual([play.help, play.turns.length], [true, 9], 'a sound that came back does not come back again')
// Seven bars: a right tap leaves them, the seventh wrong one ends the round, and the part starts again with every bar.
let lives = tapBird(startPart(BIRD_GROUPS[0].parts[0]), yes)
assert.deepEqual([BARS, lives.bars], [7, 7], 'a right tap costs nothing')
for (let i = 1; i <= BARS; i += 1) { assert.equal(barsGone(lives), false); lives = tapBird(lives, no); assert.equal(lives.bars, BARS - i) }
assert.deepEqual([barsGone(lives), lives.points], [true, 1], 'the points stay')
assert.equal(tapBird(lives, yes), lives, 'no more taps until it starts again')
assert.equal(nextTurn(tapBird(startPart(BIRD_GROUPS[0].parts[0]), no)).bars, BARS - 1, 'a lost bar stays lost in the next turn')
// Three right taps in a row win one back, also across two turns, and never more than there were.
const rightTap = (s) => { const at = flockOf(s).findIndex((text, i) => text === s.turns[s.at].t && !s.found.includes(i)); const next = tapBird(s, at); return turnDone(next) ? nextTurn(next) : next }
const taps = (s, list) => list.split('').reduce((now, c) => (c === 'r' ? rightTap(now) : tapBird(now, flockOf(now).findIndex((text) => text !== now.turns[now.at].t))), s)
const fresh = () => startPart(BIRD_GROUPS[0].parts[0])
assert.equal(WIN, 3)
assert.deepEqual(['wrr', 'wrrr', 'rrwr', 'rrwrrr', 'wwrrrrr', 'wwrrrrrr', 'rrrrrr'].map((list) => taps(fresh(), list).bars), [6, 7, 6, 7, 6, 7, 7])

// The flock fits every sky, whatever the birds do in the air, and is never drawn smaller to make room for the buttons.
for (const [w, h, opts] of [[390, 844], [360, 560], [640, 280], [820, 1180], [1366, 768, { mouse: true, rails: true }], [1920, 1000, { mouse: true, rails: true }], [360, 800], [360, 660]]) {
  const fit = fitStage(w, h, opts)
  const sky = underStrip(fit)
  const { rows, u } = flockFit(sky)
  // The size the birds had with a column of buttons at each side.
  const before = Math.min(fit.midH / 336, fit.midW / 400, 1.5)
  assert.ok(u >= before * 0.98 && u <= 1.5, `${w}x${h}: birds at ${u}, before ${before}`)
  assert.ok(sky.midW > fit.w * 0.94 && sky.midH > fit.h * 0.76, `${w}x${h}: a sky of ${sky.midW} by ${sky.midH}`)
  // A bird sways 6 either way as it crosses.
  assert.ok((sky.midW / u + BIRD_W) * rows / 12 > BIRD_W + 12, `${w}x${h}: birds touch`)
  for (const count of [6, 12]) {
    const flights = Array.from({ length: count }, (_, i) => flightOf(i, count, sky))
    const at = (i, name) => parseFloat(flights[i][name])
    for (let i = 0; i < count; i += 1) {
      assert.ok(at(i, '--cross') > 8 && at(i, '--cross') < 45, `${w}x${h}: ${flights[i]['--cross']}`)
      assert.ok(at(i, '--wait') < 0 && -at(i, '--wait') < at(i, '--cross'), `${w}x${h}: bird ${i} is not in the sky`)
      assert.ok(at(i, '--rise') > 5 && at(i, '--rise') + Math.abs(at(i, '--shift')) + BIRD_H * u / 2 <= sky.midH / rows / 2, `${w}x${h}: bird ${i} leaves its row`)
      const row = flights.filter((_, j) => rowOf(j, rows) === rowOf(i, rows))
      assert.equal(row.length, count / rows)
      assert.ok(row.every((f) => f['--cross'] === flights[i]['--cross']), 'a row keeps one speed, so no bird catches another')
      assert.equal(new Set(row.map((f) => f['--wait'])).size, row.length, 'no two birds of a row share a place')
      for (let j = 0; j < i; j += 1) assert.notDeepEqual([at(i, '--beat'), at(i, '--late')], [at(j, '--beat'), at(j, '--late')], 'no two birds beat together')
    }
  }
}

// ── The word games ─────────────────────────────────────────────────────────
for (const [w, h, opts] of [[390, 844], [360, 560], [640, 280], [1366, 768, { mouse: true, rails: true }]]) {
  const fit = fitStage(w, h, opts)
  const { strip, midW, midH } = underStrip(fit)
  assert.ok(strip <= 76 && midW > fit.w * 0.94 && midH > fit.h * 0.76, `${w}x${h}: a game of ${midW} by ${midH}`)
}
const EVERYTHING = { done: [], passed: 0, allOpen: true }
const NOTHING = { done: [], passed: 0, allOpen: false }
// Two pictures that one word could fit never stand side by side.
const ALIKE = ['cup mug', 'house hut night store', 'foot feet leg', 'jet plane', 'bus van', 'pen pencil', 'glass jar bottle cup', 'book page', 'lamp light', 'map world', 'star badge coin', 'ring gem treasure', 'ocean river boat swan', 'face head hair girl', 'farm corn', 'rope knot thread', 'cross plus', 'grass shrub hill', 'moon night', 'bird cage', 'rain drop', 'stone log', 'truck van bus'].map((x) => x.split(' '))
for (const group of PICTURE_GAME.groups) {
  assert.ok(group.items.length >= 5 && new Set(group.items.map((w) => w.id)).size === group.items.length, group.name)
  assert.equal(PICTURE_GAME.known(group, NOTHING).length, 0, 'no word is asked before it was read')
  assert.equal(PICTURE_GAME.known(group, { ...NOTHING, passed: group.stage }).length, group.items.length)
  assert.equal(PICTURE_GAME.known(group, EVERYTHING).length, group.items.length)
  for (const { text, opts } of group.items) {
    assert.equal(new Set(opts).size, 3, text)
    // The pictures the owner made, never one of the drawings.
    for (const p of opts) assert.ok(PICTURES[p]?.file, `${text}: no picture of ${p}`)
    for (const p of opts.slice(1)) assert.ok(PICTURES[p].say !== text && !ALIKE.some((a) => a.includes(p) && a.includes(opts[0])), `${text}: ${p} could be right too`)
  }
}
{
  const [first] = PICTURE_GAME.groups
  assert.deepEqual(PICTURE_GAME.known(first, { ...NOTHING, done: ['i', 'm'] }).map((w) => w.text), ['sit', 'mat', 'map'], 'only words of lessons that are done')
  let game = startRound(first.items.slice(0, 2))
  const [right] = game.turns[0].item.opts
  const places = new Set()
  for (let at = 0; at < 12; at += 1) places.add(optionsAt({ ...startRound(first.items.slice(0, 12)), at }).indexOf(first.items[at].opts[0]))
  assert.equal(places.size, 3, 'the right picture moves about')
  const wrong = optionsAt(game).flatMap((p, i) => (p === right ? [] : [i]))
  game = choose(game, wrong[0])
  assert.deepEqual([game.stars, game.tried.length, helped(game), choose(game, wrong[0]) === game], [0, 1, false, true])
  game = choose(game, wrong[1])
  assert.deepEqual([helped(game), game.turns.length], [true, 3], 'after two misses it is shown, and comes back at the end')
  game = choose(game, optionsAt(game).indexOf(right))
  assert.deepEqual([game.right, game.stars, choose(game, 0) === game], [true, 0, true])
  game = goOn(game)
  game = choose(game, optionsAt(game).indexOf(game.turns[1].item.opts[0]))
  assert.equal(game.stars, 1)
  game = goOn(game)
  game = choose(game, optionsAt(game).indexOf(right))
  assert.deepEqual([game.stars, goOn(game)], [2, null], 'the star waited for it')
  const ids = first.items.map((w) => w.id)
  assert.deepEqual(roundOf(first.items, [ids[1], ids[0]]).map((w) => w.id), ids.slice(2, 8), 'new words first')
  assert.deepEqual(roundOf(first.items.slice(0, 4), [ids[1], ids[0]]).map((w) => w.id), [ids[2], ids[3], ids[1], ids[0]])
}
assert.equal(new Set([0, 1, 2, 3, 4, 5].map(cheerFor)).size, 6, 'a different cheer each time')
for (const group of WORD_GAME.groups) {
  assert.equal(WORD_GAME.known(group, NOTHING).length, 0)
  const words = WORD_GAME.known(group, EVERYTHING)
  assert.equal(words.length, group.items.length)
  for (const word of words) {
    const { text, parts, tiles } = word
    assert.ok(parts.length === 3 && parts.map((p) => p.text).join('') === text, text)
    assert.equal(tiles.length, 4, `${text}: ${tiles.length} tiles`)
    assert.ok(!RUDE.test(tiles.map((t) => t.text).join('')), `${text}: ${tiles.map((t) => t.text).join('')}`)
    assert.deepEqual([askSound(word, 0), askSound(word, 1), askSound(word, 2)], [`What is the first sound in ${text}?`, `What is the next sound in ${text}?`, `What is the last sound in ${text}?`])
    let game = startBuild([word])
    for (const { text: want } of parts) game = placeTile(game, tiles.findIndex((t, i) => t.text === want && !game.filled.includes(i)))
    assert.deepEqual([built(game), game.stars, nextBuild(game)], [true, 1, null], text)
  }
}
{
  const group = WORD_GAME.groups.at(-1)
  const back = WORD_GAME.known(group, { ...NOTHING, done: ['ck'], passed: 2 }).find((w) => w.text === 'back')
  assert.deepEqual(back.parts.map((p) => p.text), ['b', 'a', 'ck'], 'ck is one tile')
  let game = startBuild([back])
  const at = (t) => back.tiles.findIndex((x) => x.text === t)
  assert.equal(glowing(game), -1)
  game = placeTile(placeTile(game, at('ck')), at('a'))
  assert.deepEqual([game.filled, glowing(game), game.turns.length], [[], at('b'), 2], 'two misses: the right tile glows, and the word comes back once')
  for (const t of ['b', 'a', 'ck']) game = placeTile(game, at(t))
  assert.deepEqual([built(game), game.stars], [true, 0])
  game = nextBuild(game)
  for (const t of ['b', 'a', 'ck']) game = placeTile(game, at(t))
  assert.deepEqual([game.stars, nextBuild(game)], [1, null])
}
assert.deepEqual(readMatched('one', PICTURE_GAME), [])
assert.deepEqual(markMatched('one', PICTURE_GAME, '1:mat'), ['1:mat'])
assert.deepEqual(markMatched('one', PICTURE_GAME, '1:map'), ['1:mat', '1:map'])
assert.deepEqual(markMatched('one', PICTURE_GAME, '1:mat'), ['1:map', '1:mat'], 'the latest is last')
assert.deepEqual([readMatched('one', WORD_GAME), readMatched('two', PICTURE_GAME)], [[], []])

assert.deepEqual([birdsPath(), birdsPath(3)], [`${ZEDPHONICS_BASE}/birds`, `${ZEDPHONICS_BASE}/birds?group=3`])
assert.deepEqual(readBirds('one'), { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 })
assert.equal(markBirds('one', 1, 1)[1], 2)
assert.equal(markBirds('one', 1, 0)[1], 2, 'playing an early part again loses nothing')
assert.equal(readBirds('two')[1], 0)
store.set('zedexams:zedphonics:birds:one', '{"1":99,"2":"x","3":-4,"5":null}')
assert.deepEqual([1, 2, 3, 5].map((n) => readBirds('one')[n]), [4, 0, 0, 0], 'a spoilt record is read safely')

// ── What is open ───────────────────────────────────────────────────────────
assert.deepEqual([storiesPath(), storiesPath('sam')], [`${ZEDPHONICS_BASE}/stories`, `${ZEDPHONICS_BASE}/stories?story=sam`])
assert.equal(everydayPath(), `${ZEDPHONICS_BASE}/everyday`)
assert.deepEqual([checkPath(2), stagePath(3), stagePath(1, 2)], [`${ZEDPHONICS_BASE}/check/2`, `${ZEDPHONICS_BASE}?stage=3`, `${ZEDPHONICS_BASE}?stage=1&group=2`])
assert.deepEqual(readAccess('one'), { passed: 0, allOpen: false, openTo: 1 })
markPassed('one', 3)
markPassed('one', 1)
assert.deepEqual(readAccess('one'), { passed: 3, allOpen: false, openTo: 4 }, 'an easier check later closes nothing')
writeAllOpen('one', true)
assert.deepEqual(readAccess('one'), { passed: 3, allOpen: true, openTo: 10 }, 'the switch opens stages, it passes none')
writeAllOpen('one', false)
markPassed('one', 10)
assert.equal(readAccess('one').openTo, 10)
assert.equal(readAccess('two').openTo, 1)
store.set('zedexams:zedphonics:passed:one', '{broken')
store.set('zedexams:zedphonics:all-open:one', '"yes"')
assert.deepEqual(readAccess('one'), { passed: 0, allOpen: false, openTo: 1 })

// ── Everyday words ─────────────────────────────────────────────────────────
assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
assert.deepEqual(wordsOn(NO_DAYS, 'mon'), EVERYDAY_GROUPS[0])

// Three to choose from, always with the right one, and not always in the same place.
let game1 = startWords(EVERYDAY_GROUPS[0], 1)
const places = new Set()
for (let g = game1; g; g = nextWord(tapWord(g, optionsOf(g).indexOf(g.queue[g.at].word)))) {
  const opts = optionsOf(g)
  assert.equal(new Set(opts).size, 3)
  places.add(opts.indexOf(g.queue[g.at].word))
}
assert.equal(places.size, 3)

// A miss says try again, then the word comes round once more at the end, and only once.
const isAt = optionsOf(game1).indexOf('is')
game1 = tapWord(game1, (isAt + 1) % 3)
assert.deepEqual([game1.near, game1.show, game1.missed], [(isAt + 1) % 3, -1, ['is']])
game1 = tapWord(game1, isAt)
assert.deepEqual([game1.show, game1.near], [isAt, -1])
assert.equal(tapWord(game1, 0), game1, 'nothing more to tap once it is out')
game1 = nextWord(game1)
assert.deepEqual(game1.queue.map((x) => x.word), [...EVERYDAY_GROUPS[0], 'is'])
for (let i = 1; i < 6; i += 1) {
  game1 = tapWord(game1, -1)
  assert.equal(optionsOf(game1)[game1.show], game1.queue[game1.at].word, 'the right one is shown')
  const on = nextWord(game1)
  if (!on) break
  game1 = on
}
assert.deepEqual([game1.queue.length, game1.missed.length], [10, 5])

// Three good days and a word is known; a missed one comes back first, from no stars.
let kept = NO_DAYS
const practise = (day, missed = []) => { const words = wordsOn(kept, day); kept = finishDay(kept, { words, missed }, day); return words }
practise('d1', ['they'])
assert.deepEqual([kept.stars.is, kept.stars.they, kept.missed, kept.days, kept.last], [1, 0, ['they'], 1, 'd1'])
assert.deepEqual([wordsOn(kept, 'd1'), dayNumber(kept, 'd1'), dayNumber(kept, 'd2')], [EVERYDAY_GROUPS[0], 1, 2])
const again1 = finishDay(kept, { words: EVERYDAY_GROUPS[0], missed: ['on'] }, 'd1')
assert.deepEqual([again1.stars, again1.missed, again1.days], [kept.stars, ['they', 'on'], 1], 'practising twice a day adds no stars')
assert.deepEqual(practise('d2'), ['they', 'is', 'and', 'she', 'on'])
practise('d3')
assert.deepEqual([kept.stars.is, kept.stars.they], [KNOWN, 2])
assert.deepEqual(wordsOn(kept, 'd4'), ['they', ...EVERYDAY_GROUPS[1].slice(0, 4)], 'known words make room for the next')
for (let d = 4; d < 100; d += 1) assert.equal(new Set(practise(`d${d}`)).size, A_DAY)
assert.ok(EVERYDAY_WORDS.every((w) => kept.stars[w] === KNOWN), 'every word gets its turn')
assert.notDeepEqual(wordsOn(kept, 'x'), wordsOn({ ...kept, days: kept.days + 1 }, 'x'), 'known words take turns')

// Kept on the device, and safe from anything broken in there.
assert.deepEqual(readEveryday('one'), NO_DAYS)
writeEveryday('one', again1)
assert.deepEqual([readEveryday('one').missed, readEveryday('one').stars.is, readEveryday('one').last], [['they', 'on'], 1, 'd1'])
assert.deepEqual(readEveryday('two'), NO_DAYS)
store.set('zedexams:zedphonics:everyday:one', JSON.stringify({ stars: { is: 99, nope: 3 }, missed: 'x', words: ['is', 'nope'], days: -4, last: 'd1' }))
const broken = readEveryday('one')
assert.deepEqual([broken.stars.is, broken.stars.nope, broken.missed, broken.days, broken.last], [KNOWN, undefined, [], 0, ''])
assert.equal(wordsOn(broken, 'd1').length, A_DAY)

// The stories that were read, each once and in the order of the shelf.
assert.deepEqual(readStories('one'), [])
markStory('one', 'ted')
assert.deepEqual(markStory('one', 'sam'), ['sam', 'ted'])
assert.deepEqual([markStory('one', 'sam'), markStory('one', 'nobody'), readStories('two')], [['sam', 'ted'], ['sam', 'ted'], []])

// A group's card: up to three stars, and sounds its own stage teaches.
assert.deepEqual([starsFor(0, 17), starsFor(1, 17), starsFor(9, 17), starsFor(16, 17), starsFor(17, 17)], [0, 1, 2, 2, 3])
for (const { groups } of [PICTURE_GAME, WORD_GAME]) {
  for (const { n, stage, sounds } of groups) {
    const taught = STAGES[stage - 1].groups.flatMap((g) => g.sounds).map(lessonFor).flatMap((l) => l.spellings?.map((s) => s.text) || l.shown || l.sound)
    assert.ok(sounds.length >= 2 && sounds.length <= 3, `group ${n}: ${sounds}`)
    for (const s of sounds) assert.ok(taught.includes(s), `group ${n}: ${s} is not taught there`)
  }
}

// The five doors fit every screen: side by side, with their names, and a picture that never leaves its door.
for (const [w, h, mouse] of [[360, 640], [390, 844], [844, 390], [568, 320], [768, 1024], [1024, 768], [1366, 768, true], [1920, 1080, true]]) {
  const fit = fitStage(w, h, { mouse })
  const door = doorFit(fit)
  const across = (door.w - 4 * (fit.wide ? 20 * door.z : 12)) / 5
  assert.ok(across >= 100, `${w}x${h}: a door only ${across} wide`)
  assert.ok(door.u * 200 <= across + 0.01 && door.u > 0.5, `${w}x${h}: its picture`)
  assert.ok(door.arch * 2 <= across + 1, `${w}x${h}: its arch`)
}
// A word to sound out comes from a lesson already done, and its lesson slides it.
assert.equal(wordToTry([], 0.5), null)
assert.equal(wordToTry(['s', 'a'], 0.5), null)
const met = STAGES.flatMap((s) => s.groups.flatMap((g) => g.sounds))
for (let i = 0; i < 400; i += 1) {
  const { sound, word } = wordToTry(met, i / 400)
  assert.ok(lessonFor(sound).words.some((w) => w.text === word.text), word.text)
  assert.ok(lessonSteps(lessonFor(sound)).some((s) => s.kind === 'slow' && s.word.text === word.text), word.text)
}
assert.equal(wordToTry(met, 1).word.text, wordToTry(met, 0.99999).word.text)

// One class, one job: a name used for two things has twice moved the lesson pages by accident.
const blocks = ['../zedphonics.css', '../components/doors/doors.css'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n').match(/^\.zph \.zph-[a-z-]+ \{/gm)
assert.ok(blocks.length > 50)
assert.deepEqual(blocks.filter((b, i) => blocks.indexOf(b) !== i), [])

console.log('zedphonics screens: all assertions passed')
