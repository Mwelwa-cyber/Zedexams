/** Plain node tests for musicCore: `node src/features/notes/reader/musicCore.test.js`. */
import assert from 'node:assert/strict'
import {
  beamGroups, freqOf, inRange, keyName, keyWords, keysFor, layoutStaff, layoutTune, midiOf, noteAt, noteY, pitchesBetween,
  placeOf, schedule, solfaOf, splitBars, staffWords, tuneWords,
} from './musicCore.js'
import { coerceStudyBlocks, studyBlockSchema } from '../lib/studySchema.js'
import { newStudyBlock } from '../lib/studyBlocks.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }
/** 'C4:1 r:2' as notes. */
const tune = (s) => s.split(' ').map((x) => { const [n, b] = x.split(':'); return { n, b: Number(b) } })
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`)

// Every note the cards can show: where it stands (y with the top line at 0 and
// 10 between the lines, so the bottom line is 40), its place in words, sol-fa and MIDI number.
const TREBLE = [
  ['C4', 50, 'Ledger line below the staff', 'doh', 60], ['D4', 45, 'Just below the staff', 're', 62],
  ['E4', 40, 'First line', 'mi', 64], ['F4', 35, 'First space', 'fa', 65], ['G4', 30, 'Second line', 'so', 67],
  ['A4', 25, 'Second space', 'la', 69], ['B4', 20, 'Third line', 'ti', 71], ['C5', 15, 'Third space', "doh'", 72],
  ['D5', 10, 'Fourth line', "re'", 74], ['E5', 5, 'Fourth space', "mi'", 76], ['F5', 0, 'Fifth line', "fa'", 77],
  ['G5', -5, 'Just above the staff', "so'", 79], ['A5', -10, 'Ledger line above the staff', "la'", 81],
]
const BASS = [
  ['E2', 50, 'Ledger line below the staff', 'mi', 40], ['F2', 45, 'Just below the staff', 'fa', 41],
  ['G2', 40, 'First line', 'so', 43], ['A2', 35, 'First space', 'la', 45], ['B2', 30, 'Second line', 'ti', 47],
  ['C3', 25, 'Second space', 'doh', 48], ['D3', 20, 'Third line', 're', 50], ['E3', 15, 'Third space', 'mi', 52],
  ['F3', 10, 'Fourth line', 'fa', 53], ['G3', 5, 'Fourth space', 'so', 55], ['A3', 0, 'Fifth line', 'la', 57],
  ['B3', -5, 'Just above the staff', 'ti', 59], ['C4', -10, 'Ledger line above the staff', 'doh', 60],
]

test('every note of both clefs is in its right place, with its right names', () => {
  for (const [clef, rows] of [['treble', TREBLE], ['bass', BASS]]) {
    assert.deepEqual(pitchesBetween(rows[0][0], rows[12][0]), rows.map((r) => r[0]))
    for (const [p, y, place, solfa, midi] of rows) {
      assert.equal(noteY(p, clef, 0), y, `${p} in the ${clef} clef`)
      assert.equal(placeOf(p, clef), place)
      assert.equal(solfaOf(p, clef), solfa)
      assert.equal(midiOf(p), midi)
      assert.ok(inRange(p, clef))
    }
    // Lines and spaces from the bottom: Every Girl Buys Dresses Fast, FACE, and the bass ones.
    const read = (kind) => rows.filter((r) => r[2].endsWith(` ${kind}`)).map((r) => r[0][0]).join('')
    assert.equal(read('line'), clef === 'treble' ? 'EGBDF' : 'GBDFA')
    assert.equal(read('space'), clef === 'treble' ? 'FACE' : 'ACEG')
  }
  assert.ok(!inRange('B3', 'treble') && !inRange('B5', 'treble') && !inRange('D2', 'bass') && !inRange('D4', 'bass') && !inRange('r', 'treble'))
})

test('frequencies, with A4 = 440', () => {
  near(freqOf('A4'), 440)
  near(freqOf('C4'), 261.63)
  near(freqOf('C5'), 523.25)
  near(freqOf('A5'), 880)
  near(freqOf('E2'), 82.41)
  near(freqOf('C3'), 130.81)
  near(freqOf('F3'), 174.61)
})

test('what the card says', () => {
  assert.equal(keyWords('G4', 'treble'), 'This is G. Its sol-fa name is so.')
  assert.equal(keyWords('C4', 'treble'), 'This is middle C. Its sol-fa name is doh.')
  assert.equal(staffWords('G4', 'treble'), 'Second line: G (so).')
  assert.equal(staffWords('C4', 'treble'), 'Ledger line below the staff: middle C (doh).')
  assert.equal(staffWords('C4', 'bass'), 'Ledger line above the staff: middle C (doh).')
  assert.equal(staffWords('B2', 'bass'), 'Second line: B (ti).')
  assert.equal(tuneWords({ clef: 'treble', notes: tune('C4:1 G4:.5 r:.5 C5:2') }), 'Treble clef, 4 beats in a bar: middle C crotchet, G quaver, quaver rest, C minim.')
  assert.equal(tuneWords({ clef: 'none', notes: tune('x:4') }), 'Rhythm line, 4 beats in a bar: semibreve.')
})

test('the keyboard is one octave, and wider when an instruction needs it', () => {
  assert.equal(keysFor('treble').join(' '), 'C4 D4 E4 F4 G4 A4 B4 C5')
  assert.equal(keysFor('bass').join(' '), 'C3 D3 E3 F3 G3 A3 B3 C4')
  assert.equal(keysFor('treble', ['E5', 'G4']).at(-1), 'E5')
  assert.equal(keysFor('bass', ['G2'])[0], 'G2')
  assert.equal(keysFor('treble', ['C7', 'Q']).length, 8)
  for (const [clef, wants] of [['treble', ['A5']], ['bass', ['E2']]]) {
    const names = keysFor(clef, wants).map((p) => keyName(p, clef))
    assert.equal(new Set(names).size, names.length, 'no two keys share a name')
  }
})

test('a tune in seconds', () => {
  const { events, total } = schedule(tune('C4:1 r:.5 x:.5 G4:2'), 60)
  assert.deepEqual(events.map((e) => [e.kind, e.at, e.dur]), [['note', 0, 1], ['rest', 1, 0.5], ['clap', 1.5, 0.5], ['note', 2, 2]])
  assert.equal(total, 4)
  assert.deepEqual([-0.1, 0, 0.99, 1, 1.5, 3.9, 4].map((t) => noteAt(events, t)), [-1, 0, 0, 1, 2, 3, -1])
  near(schedule(tune('x:4'), 84).total, 2.857)
})

test('bars of four beats', () => {
  const bars = splitBars(tune('C4:1 E4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1.5 E4:.5 D4:1 E4:1 C4:4'))
  assert.deepEqual(bars.map((b) => [b.from, b.notes.length]), [[0, 4], [4, 3], [7, 4], [11, 1]])
})

test('beams join the quavers of one beat, and stop at a rest', () => {
  assert.deepEqual(beamGroups(tune('x:.5 x:.5 x:.5 x:.5 x:1 x:1')), [[0, 1], [2, 3]])
  assert.deepEqual(beamGroups(tune('x:1.5 x:.5 x:1 x:1')), [])
  assert.deepEqual(beamGroups(tune('x:.25 x:.25 x:.5 x:.5 x:.25 x:.25 x:1 x:1')), [[0, 1, 2], [3, 4, 5]])
  assert.deepEqual(beamGroups(tune('x:.5 r:.5 x:.5 x:.5 x:2')), [[2, 3]])
  // Semiquavers get a second beam, quavers do not.
  const beams = (s) => layoutStaff('none', tune(s)).shapes.filter((x) => x.beam).length
  assert.equal(beams('x:.5 x:.5 x:1 x:2'), 1)
  assert.equal(beams('x:.25 x:.25 x:.25 x:.25 x:1 x:2'), 4)
  assert.equal(beams('x:.5 x:.25 x:.25 x:1 x:2'), 2)
})

test('heads, stems and ledger lines', () => {
  const of = (clef, s) => layoutStaff(clef, tune(s), { w: 330 })
  const heads = (l) => l.shapes.filter((x) => x.t === 'ellipse')
  assert.deepEqual(heads(of('none', 'x:1 x:2 x:.5 x:.5')).map((h) => h.hollow), [false, true, false, false])
  const stems = (l) => l.shapes.filter((x) => x.stem).map((x) => (x.y2 < x.y1 ? 'up' : 'down'))
  // The middle line and everything above it has the stem down; a semibreve has none.
  assert.deepEqual(stems(of('treble', 'A4:1 B4:1 C5:1 C4:1')), ['up', 'down', 'down', 'up'])
  assert.deepEqual(stems(of('none', 'x:2 x:2')), ['up', 'up'])
  assert.deepEqual(stems(of('treble', 'C5:4')), [])
  const ledgers = (clef, p) => of(clef, `${p}:4`).shapes.filter((x) => x.t === 'line' && x.note === 0).map((x) => x.y1)
  assert.deepEqual([ledgers('treble', 'C4'), ledgers('treble', 'D4'), ledgers('treble', 'G5'), ledgers('treble', 'A5')], [[50], [], [], [-10]])
  assert.deepEqual([ledgers('bass', 'C4'), ledgers('bass', 'E2'), ledgers('bass', 'A3')], [[-10], [50], []])
  // A dotted note on a line has its dot in the space above.
  const dotY = (p) => of('treble', `${p}:3 r:1`).shapes.find((x) => x.value).cy
  assert.deepEqual([dotY('G4'), dotY('A4')], [27, 25])
})

test('a tune is cut into lines, with the clef on each and the time signature once', () => {
  const four = { clef: 'treble', notes: tune('C4:1 E4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 E4:1 D4:1 E4:1 C4:4') }
  const lines = layoutTune(four, { perLine: 2, w: 330, labels: 'solfa' })
  assert.equal(lines.length, 2)
  assert.deepEqual(lines.map((l) => l.shapes.filter((s) => s.t === 'text' && s.s === '4').length), [2, 0])
  assert.deepEqual(lines.map((l) => l.notes.length), [7, 5])
  assert.equal(lines[1].shapes.find((s) => s.t === 'ellipse').note, 7, 'notes keep their number in the whole tune')
  assert.equal(layoutTune(four, { perLine: 4, w: 600 }).length, 1)
  for (const l of lines) for (const n of l.notes) assert.ok(n.x > 40 && n.x < 330 && n.y > l.top && n.y < l.bottom)
  // Notes go from left to right and never touch.
  for (const l of lines) l.notes.slice(1).forEach((n, i) => assert.ok(n.x - l.notes[i].x > 13))
  assert.deepEqual(layoutTune({ clef: 'treble', notes: [] }), [])
})

test('words that need more room get it', () => {
  const words = ['Nshi-', 'ma', 'beans', 'i-', 'fi-', 'sa-', 'shi', 'good', 'for', 'you']
  const notes = tune('E4:.5 E4:.5 G4:1 E4:.5 D4:.5 C4:.5 D4:.5 E4:1 D4:1 C4:2').map((n, i) => ({ ...n, w: words[i] }))
  const plain = layoutTune({ clef: 'treble', notes: notes.map(({ n, b }) => ({ n, b })) }, { w: 330 })
  const lines = layoutTune({ clef: 'treble', notes }, { w: 330 })
  assert.equal(plain.length, 1)
  const gap = (l, i) => l.notes[i + 1].x - l.notes[i].x
  assert.ok(gap(lines[0], 0) > gap(plain[0], 0), 'a long word pushes the next note on')
})

test('the block passes the note schema, and music that cannot be written is dropped', () => {
  assert.ok(studyBlockSchema.safeParse(newStudyBlock('musiclab')).success)
  const kept = (b) => coerceStudyBlocks([{ type: 'musiclab', ...b }]).length
  const one = (clef, s) => ({ mode: 'tune', tunes: [{ name: 'A', clef, notes: tune(s) }] })
  assert.equal(kept(one('treble', 'C4:4')), 1)
  assert.equal(kept(one('bass', 'C4:4')), 1)
  assert.equal(kept(one('bass', 'D4:4')), 0)
  assert.equal(kept(one('treble', 'C4:3')), 0)
  assert.equal(kept(one('treble', 'x:4')), 0)
  assert.equal(kept(one('none', 'x:4')), 1)
  assert.equal(kept(one('treble', 'C4:.75 C4:3.25')), 0)
  assert.equal(kept({ mode: 'tune', tunes: [] }), 0)
  assert.equal(kept({ mode: 'keys', clef: 'bass', asks: [{ q: 'Tap G', want: 'G2' }] }), 1)
  assert.equal(kept({ mode: 'keys', clef: 'bass', asks: [{ q: 'Tap G', want: 'G4' }] }), 0)
})

console.log(`\nmusicCore: ${passed} tests passed`)
