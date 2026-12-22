/**
 * The worksheets, checked as data and as drawings: every sheet can be drawn,
 * every picture on it fits the task it is in, and a word keeps to letters the
 * sheet's own group has taught.
 *
 * Run: npm run test:zedphonics-worksheets
 */
import assert from 'node:assert/strict'
import { PAGE, TRACEABLE, drawSheet } from './sheetDraw.js'
import { SHEET_PICTURES } from './pictures.js'
import { SHEETS, SHEET_GROUPS, SHEET_TOPICS, topicFor } from './sheets.js'

const GROUP_1 = 'satpincm'
const sheet = (id) => SHEETS.find((s) => s.id === id)

assert.equal(SHEETS.length, 47)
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

// Letter group 1: a big and a small shape for each letter, and pictures that start with it.
for (const c of GROUP_1) {
  assert.ok(TRACEABLE.includes(c) && TRACEABLE.includes(c.toUpperCase()), `${c}: nothing to trace`)
  assert.equal(sheet(`trace-${c}`).word[0], c)
  assert.equal(sheet(`copy-${c}`).word[0], c)
}
for (const id of ['words-at', 'words-in', 'missing-1', 'draw-1']) {
  for (const word of sheet(id).words) assert.ok([...word].every((c) => GROUP_1.includes(c)), `${id}: ${word} has a letter not taught yet`)
}

// The answers: one right box, two right pictures, every sound matched once.
const starts = (sound, name) => name[0] === sound
for (const [name, ...sounds] of sheet('box-1').items) assert.equal(sounds.filter((s) => starts(s, name)).length, 1, `colour the box: ${name}`)
for (const id of ['circle-1', 'circle-2']) for (const [sound, ...names] of sheet(id).rows) assert.equal(names.filter((n) => starts(sound, n)).length, 2, `${id}: ${sound}`)
for (const id of ['match-1', 'match-2']) {
  const { pictures, sounds } = sheet(id)
  assert.deepEqual(pictures.map((p) => p[0]).sort(), [...sounds].sort(), id)
  assert.ok(pictures.every((p, i) => p[0] !== sounds[i]), `${id}: a picture sits beside its own sound`)
}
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
