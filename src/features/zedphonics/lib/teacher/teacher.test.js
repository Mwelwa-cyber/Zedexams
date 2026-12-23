/**
 * The teachers' guide holds together: every sound has one whole card, every
 * tile opens something, and the words on a card really hold the sound it is
 * about. And a child of the teacher's class moves up as they should. Run: npm run test:zedphonics-guide
 */
import assert from 'node:assert/strict'
import { LEVELS, afterCheck, afterLesson, faceOf, placeOf, soundsOf, startOf } from '../class/classCore.js'
import { STAGES, lessonFor } from '../zedphonicsContent.js'
import { GUIDE_PARTS, TRY_WORDS } from './guideParts.js'
import { partsOf, wordOf } from './parts.js'
import { NOTES, NOTE_GROUPS, noteAfter, noteFor } from './phonicsNotes.js'
import { TEACHER_STAGES, lessonOf, stageFor } from './pick.js'
import { PICKER, SOUND_CARDS, cardFor } from './soundCards.js'

assert.deepEqual(partsOf('s.[a].t').map((p) => p.tint), ['other', 'taught', 'other'])
assert.deepEqual(partsOf('y.[e].s').map((p) => p.tint), ['other', 'taught', 'other'], 'y starts yes as a consonant')
assert.equal(partsOf('[c].i.t.y').at(-1).tint, 'vowel', 'and ends city as a vowel')
assert.equal(wordOf('[sh].i.p'), 'ship')

// The cards: whole, one for each sound, in the order of the stages.
assert.equal(SOUND_CARDS.length, 187)
assert.equal(new Set(SOUND_CARDS.map((c) => c.id)).size, SOUND_CARDS.length, 'one card for a sound')
SOUND_CARDS.forEach((card, i) => {
  const { id, stage, big, like, say, mouth, slip, game, words } = card
  for (const text of [big, like, say, mouth, slip, ...game, words]) assert.ok(text?.trim(), `${id}: something is missing`)
  assert.ok(stage >= (SOUND_CARDS[i - 1]?.stage || 1) && stage <= STAGES.length, `${id}: out of order`)
  if (stage !== 2) for (const w of words.split(' ')) assert.ok(w.includes('['), `${id}: ${wordOf(w)} does not show the sound`)
  // The owner's rule: a long vowel is "its long sound", never "its name".
  assert.doesNotMatch(say, /the name of/i, `${id}: say the sound, not the letter's name`)
  assert.equal(stageFor(id), stage)
})

// A card opens a lesson, but for the few sounds that have none yet.
assert.deepEqual(SOUND_CARDS.filter((c) => !lessonOf(c)).map((c) => c.id), ['dw', 'lb'])

// Every lesson can be reached by a teacher, whatever the stage.
assert.equal(PICKER.length, STAGES.length)
const tiles = TEACHER_STAGES.flatMap((s) => s.lists.flatMap((l) => l.tiles.map((t) => ({ ...t, n: s.n }))))
for (const t of tiles) {
  assert.ok(cardFor(t.card), `${t.shown}: no card`)
  assert.equal(cardFor(t.card).stage, t.n, `${t.shown}: a card of another stage`)
  assert.ok(!t.lesson || lessonFor(t.lesson), `${t.shown}: no lesson ${t.lesson}`)
}
assert.equal(new Set(tiles.map((t) => t.key)).size, tiles.length, 'no tile twice')
for (const card of SOUND_CARDS) assert.ok(tiles.some((t) => t.card === card.id), `${card.id}: no tile opens its card`)
for (const t of tiles.filter((x) => x.n === 2)) assert.ok(lessonFor(t.lesson).words.some((w) => w.text === t.shown), `${t.shown} is not a word of the lesson ${t.lesson}`)

// In front of the class, the lesson a tile opens has the word on the tile's own spelling.
for (const [shown, like, lesson] of [['el', 'camel', 'le-more'], ['al', 'pedal', 'le-more'], ['il', 'pencil', 'le-more'], ['er', 'sister', 'er-end'], ['er', 'her', 'er']]) {
  assert.equal(tiles.find((t) => t.shown === shown && t.like === like).lesson, lesson, `${shown}, as in ${like}`)
}

// The guide: nine parts, each with something to read, and words that can be drawn.
assert.equal(GUIDE_PARTS.length, 9)
assert.equal(new Set(GUIDE_PARTS.map((p) => p.id)).size, 9)
for (const { id, say } of GUIDE_PARTS) {
  assert.ok(say.length > 2, `${id}: too little`)
  for (const [kind, text, words] of say) {
    assert.ok(['text', 'step', 'note', 'set', 'words', 'cut'].includes(kind) && text, `${id}: ${kind}`)
    assert.equal(Boolean(words), ['set', 'words', 'cut'].includes(kind), `${id}: ${text}`)
  }
}
assert.deepEqual(GUIDE_PARTS.filter((p) => p.tryIt).map((p) => p.id), ['break'])
// The groups a teacher is told to teach are the groups the lessons have.
const groups = GUIDE_PARTS[1].say.filter(([kind]) => kind === 'set').map(([, , words]) => words.split(' ').map(wordOf))
assert.deepEqual(groups, STAGES[0].groups.map((g) => g.sounds))
assert.deepEqual(TRY_WORDS.map((w) => [wordOf(w), partsOf(w).length]), [['ship', 3], ['mat', 3], ['duck', 3], ['stop', 4], ['rain', 3], ['fish', 3]])

// The phonics notes: 38 whole notes in seven groups, and none calls a long vowel by its name.
assert.deepEqual(NOTE_GROUPS.map((g) => g.notes.length), [5, 4, 5, 5, 6, 6, 7])
assert.equal(new Set(NOTES.map((n) => n.id)).size, 38)
assert.equal(new Set(NOTES.map((n) => n.title)).size, 38)
for (const note of NOTES) {
  const { id, is, examples, points, table, steps, mistake } = note
  assert.ok(id !== 'all' && noteFor(id) === note)
  assert.ok(is && mistake && (steps?.length >= 2 || table), `${id}: something is missing`)
  assert.ok(examples || points || table || steps.length >= 4, `${id}: nothing to look at`)
  for (const row of table || []) assert.ok(row.length === 3 && row.every(Boolean), `${id}: ${row}`)
  const all = JSON.stringify(note)
  assert.doesNotMatch(all, /—|\*\*|https?:|Mahenga|same as the letter’s name|says its name/, id)
}
assert.equal(noteFor('nope'), null)
assert.equal(noteAfter(NOTES.at(-1)), NOTES[0])

// My class. A child nothing was saved for is at the start, and what was saved is never two different things.
assert.equal(LEVELS, 10)
for (const nothing of [undefined, null, {}, { sound: 'gone', level: 12 }]) assert.deepEqual(placeOf(nothing), { level: 1, sound: 's' })
assert.deepEqual(placeOf({ sound: 'sh', level: 3 }), { level: 3, sound: 'sh' })
assert.deepEqual(placeOf({ sound: 'sh' }), { level: 3, sound: 'sh' })
assert.deepEqual(placeOf({ sound: 's', level: 6 }), startOf(6), 'a sound of another level gives way to the level')
// Lesson after lesson, through every group to the end of the level, where the quick check waits.
for (let level = 1; level <= LEVELS; level += 1) {
  let at = startOf(level)
  for (const sound of soundsOf(level)) {
    assert.deepEqual(at, { level, sound })
    const { big, word } = faceOf(sound)
    assert.ok(big && /^[a-z’]+$/.test(word), `${sound}: ${big}, as in ${word}`)
    at = afterLesson(at, sound) || at
  }
  assert.equal(at.sound, soundsOf(level).at(-1), `level ${level} does not end by itself`)
  assert.deepEqual(afterCheck(at, level), level < LEVELS ? startOf(level + 1) : null)
}
assert.equal(afterLesson({ level: 1, sound: 'p' }, 's'), null, 'an earlier sound practised again moves nobody')
assert.equal(afterLesson({ level: 1, sound: 'p' }, 'sh'), null, 'nor does a later one')
assert.deepEqual(afterCheck({ level: 2, sound: 'ap' }, 2), startOf(3), 'a check may be passed early')
assert.equal(afterCheck({ level: 5, sound: 'a_e' }, 2), null, 'an old check moves nobody down')
assert.deepEqual(faceOf('a_e'), { big: 'a_e', word: 'cake' })
assert.deepEqual(faceOf('i'), { big: 'i', word: 'in' })

console.log('zedphonics guide: all assertions passed')
