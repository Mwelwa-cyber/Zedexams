/**
 * The worksheets, checked as data and as drawings: every sheet can be drawn,
 * every picture on it fits the task it is in, and a word keeps to letters the
 * sheet's own group has taught.
 *
 * Run: npm run test:zedphonics-worksheets
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { PAGE, TRACEABLE, drawSheet, filesIn, picturesOn } from './sheetDraw.js'
import { SHEET_FILES, SHEET_PICTURES } from './pictures.js'
import { SHEETS, SHEET_GROUPS, SHEET_TOPICS, topicFor } from './sheets.js'

const GROUPS = ['satpincm', 'odgker', 'hbuflj', 'vwxyzq']
const sheet = (id) => SHEETS.find((s) => s.id === id)

assert.equal(SHEETS.length, 110)
assert.equal(new Set(SHEETS.map((s) => s.id)).size, SHEETS.length, 'two sheets with one id')
assert.equal(new Set(SHEET_TOPICS.map((t) => t.id)).size, SHEET_TOPICS.length, 'two topics with one id')
assert.equal(topicFor('nothing like it'), SHEET_TOPICS[0])
for (const { title, topics } of SHEET_GROUPS) assert.ok(title && topics.length && topics.every((t) => t.shown && t.sheets.length))

// Each page draws, is black and white, and keeps inside its margins.
const drawnPictures = new Set()
for (const s of SHEETS) {
  assert.ok(s.name && s.about && s.title && s.ask && s.foot, `${s.id}: a line of words is missing`)
  const svg = drawSheet(s)
  assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}"`), s.id)
  assert.ok(!/NaN|undefined/.test(svg), `${s.id}: a measure is missing`)
  assert.deepEqual([...new Set(svg.match(/#[0-9a-f]{3,6}\b/g))].sort(), ['#000', '#fff'], `${s.id}: only black and white`)
  for (const [, x, y, w, h] of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
    assert.ok(+x >= 49 && +x + +w <= 745 && +y >= 170 && +y + +h <= 1070, `${s.id}: a box runs over the edge`)
  }
  for (const [name, inside] of Object.entries(SHEET_PICTURES)) if (svg.includes(inside)) drawnPictures.add(name)
}
assert.deepEqual(Object.keys(SHEET_PICTURES).filter((p) => !drawnPictures.has(p)), [], 'pictures no sheet uses')
assert.throws(() => drawSheet({ ...sheet('copy-s'), word: 'xylophone' }), /No picture/)
assert.throws(() => drawSheet({ ...sheet('copy-s'), title: '\u00e9' }), /No bold letter/)

// The outlines that are files: each is there, is used, and lands in its own square.
const SHEET_DIR = new URL('../../../../../public/images/zedphonics/sheets/', import.meta.url)
assert.deepEqual(readdirSync(SHEET_DIR).sort(), SHEET_FILES.map((w) => `${w}.webp`).sort())
for (const w of SHEET_FILES) {
  assert.ok(existsSync(new URL(`${w}.webp`, SHEET_DIR)) && readFileSync(new URL(`${w}.webp`, SHEET_DIR)).length < 60_000, `${w}: missing or too heavy`)
  assert.ok(SHEET_PICTURES[w], `${w}: no drawing to stand in for it`)
}
const files = Object.fromEntries(SHEET_FILES.map((w) => [w, `data:image/webp;base64,${w}`]))
for (const s of SHEETS) {
  const words = picturesOn(s).filter((w) => files[w]).sort()
  const placed = filesIn(drawSheet(s, files))
  assert.deepEqual([...new Set(placed.map((p) => p.href.split(',')[1]))].sort(), words, s.id)
  for (const { x, y, side } of placed) assert.ok(x >= 50 && y >= 170 && x + side <= 744 && y + side <= 1070, `${s.id}: a picture runs over the edge`)
}

// Each letter group: a big and a small shape for each letter, pictures that start
// with it (x ends its words), and words that keep to the letters taught so far.
GROUPS.forEach((letters, at) => {
  const n = at + 1
  const taught = GROUPS.slice(0, n).join('')
  const topics = SHEET_GROUPS[at].topics
  assert.equal(SHEET_GROUPS[at].title, `Letter group ${n}`)
  assert.deepEqual(topics.filter((t) => t.sheets[0].kind === 'trace').map((t) => t.id), [...letters])
  for (const c of letters) {
    assert.ok(TRACEABLE.includes(c) && TRACEABLE.includes(c.toUpperCase()), `${c}: nothing to trace`)
    for (const s of [sheet(`trace-${c}`), sheet(`copy-${c}`)]) assert.equal(c === 'x' ? s.word.at(-1) : s.word[0], c, s.id)
  }
  const sheets = topics.flatMap((t) => t.sheets)
  const words = sheets.filter((s) => ['words', 'missing', 'draw'].includes(s.kind))
  assert.equal(words.length, 4)
  for (const s of words) {
    assert.equal(new Set(s.words).size, s.words.length, `${s.id}: a word twice`)
    for (const word of s.words) assert.ok([...word].every((c) => taught.includes(c)), `${s.id}: ${word} has a letter not taught yet`)
    if (s.kind === 'words') assert.ok(s.words.every((w) => w.endsWith(s.id.slice(6))) && s.pictures.every((p) => s.words.includes(p)), s.id)
  }

  // The answers: one right box, two right pictures, every sound matched once.
  const starts = (sound, name) => name[0] === sound
  const [box] = sheets.filter((s) => s.kind === 'box')
  for (const [name, ...sounds] of box.items) assert.equal(sounds.filter((s) => starts(s, name)).length, 1, `${box.id}: ${name}`)
  const circles = sheets.filter((s) => s.kind === 'circle')
  for (const s of circles) for (const [sound, ...names] of s.rows) {
    assert.equal(names.filter((p) => starts(sound, p)).length, 2, `${s.id}: ${sound}`)
    // c, k and q make one sound, so none of them is a wrong answer to another.
    if ('ckq'.includes(sound)) assert.ok(names.every((p) => p[0] === sound || !'ckq'.includes(p[0])), `${s.id}: ${sound}`)
  }
  const matches = sheets.filter((s) => s.kind === 'match')
  for (const { id, pictures, sounds } of matches) {
    assert.deepEqual(pictures.map((p) => p[0]).sort(), [...sounds].sort(), id)
    assert.ok(pictures.every((p, i) => p[0] !== sounds[i]), `${id}: a picture sits beside its own sound`)
  }
  assert.equal(circles.length + matches.length, 4)
  assert.equal(sheets.length, letters.length * 2 + 9)
})
for (const [word, ...parts] of sheet('make-ee').words) assert.equal(parts.join(''), word)
for (const word of sheet('finish-digraphs').words) assert.equal(['sh', 'ch', 'th'].filter((s) => word.includes(s)).length, 1, word)
for (const id of ['story-sam', 'story-ted']) {
  const { lines, finish } = sheet(id)
  finish.forEach(([start, ...words], i) => assert.equal(words.filter((w) => lines[i] === `${start} ${w}.`).length, 1, `${id}: ${start}`))
}

// Book 2: every word holds its sound, and what is copied was read first.
for (const read of SHEETS.filter((s) => s.kind === 'read')) {
  for (const word of read.words) assert.ok(word.includes(read.sound), `${read.id}: ${word}`)
  const copy = sheet(read.id.replace('read-', 'copywords-'))
  for (const word of copy.words) assert.ok(read.words.includes(word), `${copy.id}: ${word}`)
  if (copy.sentence) assert.ok(read.sentences.includes(copy.sentence), copy.id)
}

console.log('zedphonics worksheets: all assertions passed')
