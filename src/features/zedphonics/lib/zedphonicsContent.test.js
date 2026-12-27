/**
 * What Zedphonics teaches, checked as data: a lesson may only use sounds the
 * child has been taught, may not show a word's picture early, and every picture
 * it names must exist.
 *
 * Run: npm run test:zedphonics-content
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALPHABET, BLEND_LESSONS, LESSONS, MAGIC_LESSONS, OTHER_LESSONS, PART_LESSONS, PICTURES, R_LESSONS, STAGES, TEAM_LESSONS, TRIGRAPH_LESSONS, VOWEL_LESSONS, WORD_LESSONS, findCards, lessonFor, lessonName, lessonSteps, mixedTiles, nextSound, pictureUrl,
  lessonSlot, sentenceWords, soundAfter, soundLabel, soundSlot, stageOf, wordParts,
} from './zedphonicsContent.js'
import { CHEERS, RECORDINGS, recordingFor } from './recordings.js'
import { LINES, lineFor, spoken } from './lines.js'
import { BIRD_GROUPS } from './birds.js'
import { EARLY_WORDS, EVERYDAY_GROUPS, EVERYDAY_WORDS, everydayBirds, hasMarks, marksOf } from './everydayWords.js'
import { ASKS, passes, practiseFirst, questionsFor } from './quickCheck.js'
import { SENTENCES, plainWord } from './sentences.js'
import { STORIES, storyAfter, storyFor, storySteps, withGap } from './stories.js'
import { TRACE_LETTERS, strokeStart, writingLines } from './traceLetters.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(HERE, '../../../../public')
const first = (pic) => PICTURES[pic].say[0]

// Pictures: every file is there, every drawing is drawn, nothing is left over.
const drawings = readFileSync(join(HERE, '../components/WordDrawing.jsx'), 'utf8')
const used = new Set(['tortoise', 'hare', 'tortoise-parts', 'hare-parts', 'robot-parts', 'friends-parts']) // the two that walk the slide line, and the friends on the doors
for (const [name, pic] of Object.entries(PICTURES)) {
  assert.ok(pic.say, `${name} has no words to say`)
  if (pic.drawing) { assert.match(drawings, new RegExp(`\\n  ${pic.drawing}: \\(`), `${name}: no drawing`); continue }
  used.add(pic.file)
  assert.ok(existsSync(join(PUBLIC, pictureUrl(pic.file))), `${name}: no picture file`)
}
for (const animal of ['tortoise', 'hare']) assert.ok(existsSync(join(PUBLIC, pictureUrl(animal))))
const files = readdirSync(join(PUBLIC, 'images/zedphonics')).filter((f) => !['sheets', 'stories', 'look'].includes(f)).map((f) => f.replace(/\.webp$/, ''))
assert.deepEqual(files.filter((f) => !used.has(f)), [], 'pictures nobody uses')

// The alphabet: 26 letters in order, every picture known, no sound twice.
assert.equal(ALPHABET.map((a) => a.letter).join(''), 'abcdefghijklmnopqrstuvwxyz')
for (const { letter, sounds } of ALPHABET) {
  assert.equal(new Set(sounds.map((s) => s.kind)).size, sounds.length, `${letter}: a sound twice`)
  for (const { kind, pics } of sounds) {
    assert.ok(pics.length >= 1 && pics.length <= 2, `${letter} ${kind}: one or two pictures`)
    for (const pic of pics) {
      assert.ok(PICTURES[pic], `${letter}: unknown picture ${pic}`)
      assert.ok(PICTURES[pic].say.includes(letter), `${letter}: ${pic} has no ${letter}`)
    }
    if (sounds.length > 1) assert.ok(kind, `${letter}: each of its sounds needs a name`)
  }
}
assert.equal(soundLabel('b', ''), 'the sound of b')
assert.equal(soundLabel('a', 'short'), 'the short sound of a')
assert.equal(soundLabel('y', 'at the end'), 'the sound of y at the end')

// The sentences a lesson ends with, one step each.
const reads = ({ sound }) => (SENTENCES[sound] || []).map(() => 'read')

// Stages: ten, all open. Stage 1 holds each letter once.
assert.equal(STAGES.length, 10)
assert.deepEqual(STAGES.filter((s) => s.groups).map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
assert.ok(STAGES.every((s) => (s.groups ? s.about : s.opens)), 'an open stage says what it is, a shut one when it opens')
const letters = STAGES[0].groups.flatMap((g) => g.sounds)
assert.equal([...letters].sort().join(''), 'abcdefghijklmnopqrstuvwxyz')
assert.deepEqual(LESSONS.map((l) => l.sound), STAGES[0].groups.flatMap((g) => g.sounds), 'every letter has a lesson, in order')

// Lessons.
LESSONS.forEach((lesson, i) => {
  const { sound } = lesson
  const taught = new Set(LESSONS.slice(0, i + 1).map((l) => l.sound))
  const words = lesson.words || []
  const kinds = ALPHABET.find((a) => a.letter === sound).sounds.map((s) => s.kind)
  assert.ok(kinds.includes(lesson.kind || ''), `${sound}: must name a sound the alphabet has`)
  assert.ok(TRACE_LETTERS[sound], `${sound}: nothing to trace`)

  for (const text of [lesson.listen, lesson.make, ...words.map((w) => w.text)].filter(Boolean)) {
    for (const c of text) assert.ok(taught.has(c), `${sound}: "${text}" needs ${c}, not taught yet`)
    assert.ok(text.includes(sound), `${sound}: "${text}" does not practise it`)
  }
  // Easiest first: never a shorter word after a longer one.
  words.forEach((w, n) => assert.ok(!n || w.text.length >= words[n - 1].text.length, `${sound}: words out of order`))
  if (words.length) assert.ok(lesson.listen && lesson.make, `${sound}: words need a listen and a make step`)

  // No picture of a word before the child has read it.
  const early = new Set([...lesson.hear, ...lesson.find.yes, ...lesson.find.no].map((p) => PICTURES[p].say))
  for (const { text, pic } of words) {
    if (pic) assert.ok(PICTURES[pic], `${sound}: unknown picture ${pic}`)
    const at = words.findIndex((w) => w.text === text)
    assert.equal(words.slice(0, at).some((w) => w.pic === pic && pic), false, `${sound}: ${text}'s picture is shown early`)
    assert.ok(!early.has(text), `${sound}: ${text} is pictured before it is read`)
  }

  // Hear and find: right pictures start with the sound, wrong ones do not.
  // One sound comes at the end of its words instead: x.
  const has = (pic) => (lesson.ends ? new RegExp(`${sound}e?$`).test(PICTURES[pic].say) : first(pic) === sound)
  assert.equal(Boolean(lesson.ends), sound === 'x')
  for (const pic of [lesson.tile, ...lesson.hear, ...lesson.find.yes]) assert.ok(has(pic), `${sound}: ${pic}`)
  for (const pic of lesson.find.no) assert.ok(!has(pic), `${sound}: ${pic} is a second right answer`)
  // c and k make one sound: neither may stand as a wrong answer for the other.
  const same = { c: 'k', k: 'c' }[sound]
  for (const pic of lesson.find.no) assert.notEqual(first(pic), same, `${sound}: ${pic} starts with the same sound`)
  // Letters or sounds a child mixes up may not stand as wrong answers either.
  const mixedUp = { b: 'd', d: 'b', f: 'v', j: 'g', l: 'r', r: 'l', v: 'fbw', w: 'vu', y: 'ju', z: 's', q: 'ck' }[sound] || ''
  for (const pic of lesson.find.no) assert.ok(!mixedUp.includes(first(pic)), `${sound}: ${pic} is easily mixed up with it`)
  assert.ok(lesson.hear.length >= 2 && lesson.hear.length <= 3)
  const cards = findCards(lesson.find)
  assert.equal(new Set(cards.map((c) => c.pic)).size, 4)
  assert.equal(cards.filter((c) => c.right).length, 2)

  // Steps: hear first, done last, every word slow and then fast on one bar.
  const steps = lessonSteps(lesson)
  assert.equal(steps[0].kind, 'hear')
  assert.equal(steps.at(-1).kind, 'done')
  assert.equal(steps.filter((s) => s.kind === 'slow').length, words.length)
  steps.forEach((s, n) => {
    if (s.kind !== 'fast') return
    assert.equal(steps[n - 1].kind, 'slow')
    assert.equal(steps[n - 1].word, s.word)
    assert.equal(steps[n - 1].bar, s.bar)
  })
  assert.deepEqual([...new Set(steps.map((s) => s.bar))], Array.from({ length: steps.at(-1).bar + 1 }, (_, n) => n))
})
assert.equal(lessonFor('nope'), null)

// Three-sound words: every stage 2 tile is a lesson, in order.
assert.deepEqual(WORD_LESSONS.map((l) => l.sound), STAGES[1].groups.flatMap((g) => g.sounds))
const every = [...LESSONS, ...WORD_LESSONS, ...TEAM_LESSONS, ...BLEND_LESSONS, ...MAGIC_LESSONS, ...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS, ...OTHER_LESSONS, ...PART_LESSONS].map((l) => l.sound)
assert.equal(new Set(every).size, every.length, 'two lessons share a name')
for (const group of STAGES[1].groups) for (const s of group.sounds) assert.equal(s[0], group.name.at(-1), `${s} is in the wrong group`)
for (const lesson of WORD_LESSONS) {
  const { sound, words, tile } = lesson
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= 3 && texts.length <= 4 && new Set(texts).size === texts.length, `${sound}: three or four different words`)
  for (const { text, pic } of words) {
    assert.match(text, /^[^aeiou][aeiou][^aeiou]$/, `${sound}: "${text}" is not three sounds`)
    assert.ok(text.endsWith(sound), `${sound}: "${text}" has another ending`)
    if (pic) assert.ok(PICTURES[pic], `${sound}: unknown picture ${pic}`)
  }
  assert.ok(PICTURES[tile], `${sound}: no picture for its tile once it is read`)
  // All the words together only after each has been read, slowly and then fast.
  const kinds = lessonSteps(lesson).map((s) => s.kind)
  assert.deepEqual(kinds, ['listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
assert.deepEqual([lessonName(lessonFor('s')), lessonName(lessonFor('at'))], ['The sound s', 'Words with at'])
assert.deepEqual([stageOf('q').n, stageOf('at').n, stageOf('sh').n, stageOf('st-end').n, stageOf('u_e-oo').n, stageOf('oo-short').n, stageOf('er-end').n, stageOf('igh').n, stageOf('kn').n, stageOf('ing').n], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

// Two letters, one sound: every stage 3 tile is a lesson, in order.
assert.deepEqual(TEAM_LESSONS.map((l) => l.sound), STAGES[2].groups.flatMap((g) => g.sounds))
const met = [] // the pairs taught so far
const VOWEL = /^[aeiou]$/
for (const lesson of TEAM_LESSONS) {
  const { sound, shown = sound, words, hear } = lesson
  met.push(shown)
  assert.equal(shown.length, 2)
  assert.ok(lesson.twin ? words.length >= 2 : words.length === 4, `${sound}: four words`)
  if (lesson.twin) assert.deepEqual([shown[0], lessonSlot(lesson)], [shown[1], lessonSlot(lessonFor(shown[0]))], `${sound}: twins say the sound of their letter`)
  for (const word of words) {
    const { text, pic } = word
    const parts = wordParts(word).map((p) => p.text)
    assert.equal(parts.join(''), text)
    assert.ok(parts.includes(shown), `${sound}: "${text}" does not practise it`)
    for (const p of parts) assert.ok(p.length === 1 || met.includes(p), `${sound}: "${text}" needs ${p}, not taught yet`)
    // No two sounds of consonants side by side: those words come with the blends.
    assert.ok(parts.length === 3 || (parts.length === 2 && VOWEL.test(parts[0])) || (lesson.twin && parts.every((p, i) => VOWEL.test(p) !== VOWEL.test(parts[i + 1] ?? (VOWEL.test(p) ? 'b' : 'a')))), `${sound}: "${text}" is not three sounds`)
    if (pic) assert.ok(PICTURES[pic])
  }
  const texts = words.map((w) => w.text)
  for (const pic of hear) {
    assert.ok(PICTURES[pic].say.includes(shown), `${sound}: ${pic} does not have it`)
    assert.ok(!texts.includes(PICTURES[pic].say), `${sound}: ${pic} is pictured before it is read`)
  }
  assert.ok(hear.length ? lesson.tile === hear[0] : lesson.like, `${sound}: nothing on its tile`)
  assert.deepEqual(lessonSteps(lesson).map((s) => s.kind), ['hear', 'say', 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
// th has two sounds, and each lesson plays its own.
const slotOf = (sound) => lessonSteps(lessonFor(sound)).filter((s) => s.word).map((s) => wordParts(s.word).find((p) => p.text === 'th').slot)
assert.deepEqual([...new Set(slotOf('th'))], ['sound:th'])
assert.deepEqual([...new Set(slotOf('th-voice'))], ['sound:th-voice'])
assert.equal(lessonName(lessonFor('th-voice')), 'The sound th, as in this')

// Blends: every stage 4 tile is a lesson, in order, and a blend is one part of its word.
assert.deepEqual(BLEND_LESSONS.map((l) => l.sound), STAGES[3].groups.flatMap((g) => g.sounds))
const atTheEnd = STAGES[3].groups.filter((g) => /end$/.test(g.name)).flatMap((g) => g.sounds)
assert.equal(atTheEnd.length, 17)
for (const lesson of BLEND_LESSONS) {
  const { sound, shown = sound, words, hear } = lesson
  met.push(shown)
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= 2 && texts.length <= 4 && new Set(texts).size === texts.length, `${sound}: two to four different words`)
  for (const { text, pic } of words) {
    const parts = wordParts({ text, sound }).map((p) => p.text)
    const at = atTheEnd.includes(sound) ? parts.length - 1 : 0
    assert.equal(parts[at], shown, `${sound}: "${text}" has it somewhere else`)
    for (const p of parts) assert.ok(p.length === 1 || met.includes(p), `${sound}: "${text}" needs ${p}, not taught yet`)
    // One vowel, with one part on each side at most: no two parts to run together.
    assert.ok(parts.length <= 3 && parts.filter((p) => /^[aeiou]$/.test(p)).length === 1, `${sound}: "${text}" is ${parts.join('-')}`)
    if (pic) assert.ok(PICTURES[pic])
  }
  for (const pic of hear) {
    assert.ok(PICTURES[pic].say.includes(shown), `${sound}: ${pic} does not have it`)
    assert.ok(!texts.includes(PICTURES[pic].say), `${sound}: ${pic} is pictured before it is read`)
  }
  assert.ok(hear.length || lesson.like, `${sound}: nothing on its tile`)
  if (lesson.like) assert.ok(texts.includes(lesson.like), `${sound}: "${lesson.like}" is not one of its words`)
  assert.deepEqual(lessonSteps(lesson).map((s) => s.kind), ['hear', 'say', 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
assert.deepEqual(wordParts('splash').map((p) => [p.text, p.tint, p.slot]), [
  ['spl', 'blue', 'sound:spl'], ['a', 'yellow', 'sound:a:short'], ['sh', 'peach', 'sound:sh'],
])
assert.deepEqual(wordParts('squid').map((p) => [p.text, p.tint]), [['squ', 'blue'], ['i', 'yellow'], ['d', 'peach']])
// st plays one recording at either end of a word.
assert.deepEqual([lessonSlot(lessonFor('st')), lessonSlot(lessonFor('st-end')), wordParts({ text: 'nest', sound: 'st-end' })[2].slot], Array(3).fill('sound:st'))
assert.deepEqual([lessonName(lessonFor('bl')), lessonName(lessonFor('st-end'))], ['The blend bl', 'The blend st, as in nest'])

// Magic e: every stage 5 tile is a lesson, in order, and its words end in a quiet e.
assert.deepEqual(MAGIC_LESSONS.map((l) => l.sound), STAGES[4].groups.flatMap((g) => g.sounds))
for (const lesson of MAGIC_LESSONS) {
  const { sound, shown, vowel, words, hear, rule } = lesson
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= 3 && texts.length <= 4 && new Set(texts).size === texts.length, `${sound}: three or four different words`)
  const spelled = new RegExp(`${vowel}[^aeiou]+e`)
  for (const { text, pic } of words) {
    const parts = wordParts({ text, sound })
    assert.equal(parts.map((p) => p.text).join(''), text)
    assert.ok(parts.length <= 3, `${sound}: "${text}" is ${parts.map((p) => p.text).join('-')}`)
    assert.deepEqual(parts.filter((p) => p.quiet), [parts.at(-1)], `${sound}: "${text}" has no quiet e`)
    assert.deepEqual([parts.at(-2).text, parts.at(-2).slot], [vowel, lessonSlot(lesson)], `${sound}: "${text}" has another vowel`)
    for (const p of parts.slice(0, -2)) assert.ok(p.text.length === 1 || met.includes(p.text), `${sound}: "${text}" needs ${p.text}, not taught yet`)
    assert.doesNotMatch(text, /[cg][ei]|dge/, `${sound}: "${text}" has a soft c or g`)
    if (pic) assert.ok(PICTURES[pic])
  }
  for (const pic of hear) {
    assert.match(PICTURES[pic].say, spelled, `${sound}: ${pic} does not have it`)
    assert.ok(!texts.includes(PICTURES[pic].say), `${sound}: ${pic} is pictured before it is read`)
  }
  assert.ok(texts.includes(lesson.like), `${sound}: "${lesson.like}" is not one of its words`)
  // The pair differs by the e alone: cap, cape.
  if (rule) assert.ok(rule.after === `${rule.before}e`, `${sound}: ${rule.before}, ${rule.after}`)
  if (rule) assert.match(rule.after, spelled)
  assert.deepEqual(lessonSteps(lesson).map((s) => s.kind), [...(rule ? ['rule'] : []), 'hear', 'say', 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
assert.deepEqual(wordParts({ text: 'cake', sound: 'a_e' }).map((p) => [p.text, p.tint, p.slot]), [
  ['c', 'blue', 'sound:c:hard'], ['a', 'yellow', 'sound:a:long'], ['ke', 'peach', 'sound:k'],
])
// In these, th and s say what they say in this and is.
assert.deepEqual(wordParts({ text: 'these', sound: 'e_e' }).map((p) => p.slot), ['sound:th-voice', 'sound:e:long', 'sound:z'])
assert.equal(lessonName(lessonFor('a_e-more')), 'The sound a_e, as in snake')

// Vowel teams, r sounds and trigraphs: every stage 6 to 8 tile is a lesson, in order. A lesson is one sound
// with all its spellings, and each of its words has exactly one of them.
assert.deepEqual(VOWEL_LESSONS.map((l) => l.sound), STAGES[5].groups.flatMap((g) => g.sounds))
assert.deepEqual(R_LESSONS.map((l) => l.sound), STAGES[6].groups.flatMap((g) => g.sounds))
assert.deepEqual(TRIGRAPH_LESSONS.map((l) => l.sound), STAGES[7].groups.flatMap((g) => g.sounds))
for (const lesson of [...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS]) {
  const { sound, words, spellings, shown, like } = lesson
  const teams = spellings.map((s) => s.text)
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= (sound === 'ure' ? 2 : 3) && texts.length <= 6 && new Set(texts).size === texts.length, `${sound}: three to six different words`)
  assert.ok(teams.length >= 1 && teams.length <= 3 && new Set(teams).size === teams.length, `${sound}: one to three spellings`)
  assert.deepEqual([shown, like], [teams[0], spellings[0].word])
  for (const { text, word } of spellings) {
    // Two letters in stages 6 and 7, three in stage 8, but for a vowel by itself and the oor of door.
    assert.equal(text.length, { 'e-he': 1, 'o-go': 1, 'i-find': 1, 'u-put': 1, oor: 3, 'ear-learn': 3, 'ey-they': text.length }[sound] || (stageOf(sound).n === 8 ? 3 : 2))
    assert.ok(word.includes(text) && texts.includes(word), `${sound}: "${word}" is not one of its words with ${text}`)
  }
  for (const { text, pic } of words) {
    const parts = wordParts({ text, sound })
    assert.equal(parts.map((p) => p.text).join(''), text)
    // One vowel sound in a word, and two only with er at the end: sis-ter.
    const vowels = parts.filter((p) => /^[aeiou]/.test(p.text))
    assert.equal(vowels.length, ['er-end', 'or-doctor'].includes(sound) ? 2 : 1, `${sound}: "${text}" has another number of vowel sounds`)
    const it = parts.findLast((p) => teams.includes(p.text)) || vowels.at(-1)
    assert.ok(teams.includes(it.text), `${sound}: "${text}" does not practise it`)
    // dge and tch come after the vowel; every other spelling is the vowel.
    assert.deepEqual([it.tint, it.slot], [vowels.includes(it) ? 'yellow' : 'peach', lessonSlot(lesson)], `${sound}: "${text}" plays another sound`)
    for (const p of parts) assert.ok(p === it || p.text.length === 1 || met.includes(p.text), `${sound}: "${text}" needs ${p.text}, not taught yet`)
    if (pic) assert.ok(PICTURES[pic])
  }
  assert.ok(texts.slice(1).includes(lesson.make), `${sound}: ${lesson.make} is built before it is read, or was sounded out`)
  assert.deepEqual(lessonSteps(lesson).map((s) => s.kind), ['hear', 'say', 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
// The same letters, two sounds: each plays the one of its own lesson.
assert.equal(wordParts({ text: 'cow', sound: 'ow' })[1].slot, 'sound:ow')
assert.equal(wordParts({ text: 'snow', sound: 'oa' })[1].slot, 'sound:o:long')
assert.deepEqual([wordParts({ text: 'sea', sound: 'ee' })[1].slot, wordParts({ text: 'head', sound: 'ea-short' })[1].slot], ['sound:e:long', 'sound:e:short'])
assert.deepEqual([wordParts({ text: 'chief', sound: 'ee' })[1].slot, wordParts({ text: 'pie', sound: 'ie' })[1].slot], ['sound:e:long', 'sound:i:long'])
assert.equal(lessonName(lessonFor('oo-short')), 'The sound oo, as in book')
assert.deepEqual(wordParts({ text: 'sister', sound: 'er-end' }).map((p) => [p.text, p.tint, p.slot]), [
  ['s', 'blue', 'sound:s'], ['i', 'blue', 'sound:i:short'], ['st', 'blue', 'sound:st'], ['er', 'yellow', 'sound:er-end'],
])
assert.equal(wordParts({ text: 'bird', sound: 'er' })[1].slot, 'sound:er')
assert.deepEqual([wordParts({ text: 'bear', sound: 'air' })[1].slot, wordParts({ text: 'hear', sound: 'ear' })[1].slot], ['sound:air', 'sound:ear'])
assert.deepEqual(wordParts({ text: 'bridge', sound: 'dge' }).map((p) => [p.text, p.tint, p.slot]), [
  ['br', 'blue', 'sound:br'], ['i', 'yellow', 'sound:i:short'], ['dge', 'peach', 'sound:j'],
])

// Other spellings: every stage 9 tile is a lesson, in order. Each word brings its
// own parts, and every part has been taught, here or before.
assert.deepEqual(OTHER_LESSONS.map((l) => l.sound), STAGES[8].groups.flatMap((g) => g.sounds))
const slotsMet = new Set(every.map((s) => lessonSlot(lessonFor(s))))
for (const lesson of OTHER_LESSONS) {
  const { sound, words, spellings, shown, like } = lesson
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= (sound === 'gu-penguin' ? 2 : 3) && texts.length <= 5 && new Set(texts).size === texts.length, `${sound}: three to five different words`)
  assert.deepEqual([shown, like], [spellings[0].text, spellings[0].word])
  for (const { text, word } of spellings) assert.ok(words.find((w) => w.text === word)?.parts.includes(text), `${sound}: "${word}" is not one of its words with ${text}`)
  for (const word of words) {
    const parts = wordParts(word)
    assert.equal(parts.map((p) => p.text).join(''), word.text)
    assert.equal(parts.filter((p) => spellings.some((s) => s.text === p.text)).length, 1, `${sound}: "${word.text}" does not practise it once`)
    assert.equal(parts.filter((p) => p.tint === 'yellow').length, 1, `${sound}: "${word.text}" has no vowel in the vowel's colour`)
    for (const p of parts) assert.ok(slotsMet.has(p.slot), `${sound}: "${word.text}" needs ${p.text}, which no lesson teaches`)
  }
  const steps = lessonSteps(lesson)
  assert.deepEqual(steps.map((s) => s.kind), [...(lesson.rule ? ['rule'] : []), 'hear', 'say', 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
  // The word to hear and the word to build come apart as they do in the slide.
  for (const { word } of steps.filter((s) => s.kind === 'listen' || s.kind === 'make')) assert.deepEqual(word.parts, words.find((w) => w.text === word.text).parts)
}
const partsOf = (sound, text) => wordParts(lessonFor(sound).words.find((w) => w.text === text))
assert.deepEqual(partsOf('kn', 'knee').map((p) => [p.text, p.tint, p.slot]), [['kn', 'blue', 'sound:n'], ['ee', 'yellow', 'sound:e:long']])
assert.deepEqual(partsOf('ph', 'phone').map((p) => [p.text, p.slot, Boolean(p.quiet)]), [['ph', 'sound:f', false], ['o', 'sound:o:long', false], ['ne', 'sound:n', true]])
assert.deepEqual(partsOf('y-end', 'funny').map((p) => [p.text, p.tint, p.slot]), [
  ['f', 'blue', 'sound:f'], ['u', 'blue', 'sound:u:short'], ['nn', 'blue', 'sound:n'], ['y', 'yellow', 'sound:e:long'],
])
assert.deepEqual(partsOf('tion', 'station').map((p) => p.slot), ['sound:st', 'sound:a:long', 'sound:tion'])
assert.deepEqual(partsOf('o-mother', 'mother').map((p) => p.slot), ['sound:m', 'sound:u:short', 'sound:th-voice', 'sound:er-end'])
assert.deepEqual(partsOf('s-treasure', 'treasure').map((p) => p.slot), ['sound:tr', 'sound:e:short', 'sound:zh', 'sound:er-end'])
assert.deepEqual(partsOf('le-more', 'pencil').map((p) => p.slot), ['sound:p', 'sound:e:short', 'sound:n', 'sound:s', 'sound:le'])
assert.deepEqual(partsOf('gu-penguin', 'penguin').map((p) => [p.text, p.tint, p.slot]).slice(1, 5), [
  ['e', 'yellow', 'sound:e:short'], ['n', 'peach', 'sound:n'], ['gu', 'peach', 'sound:gu'], ['i', 'peach', 'sound:i:short'],
])
// More than six parts are too small for a finger on a small phone.
for (const s of every) for (const w of lessonFor(s).words || []) assert.ok(wordParts({ ...w, sound: s }).length <= 6, `${s}: "${w.text}" has too many parts`)
assert.deepEqual(partsOf('s-nose', 'nose').map((p) => [p.text, p.slot, Boolean(p.quiet)]), [['n', 'sound:n', false], ['o', 'sound:o:long', false], ['se', 'sound:z', true]])
assert.deepEqual(partsOf('se-horse', 'house').map((p) => p.slot), ['sound:h', 'sound:ow', 'sound:s'])
assert.deepEqual(partsOf('ch-school', 'school').map((p) => p.slot), ['sound:s', 'sound:k', 'sound:oo', 'sound:l'])
assert.deepEqual(partsOf('a-baby', 'baby').map((p) => p.slot), ['sound:b', 'sound:a:long', 'sound:b', 'sound:e:long'])

// Word parts: every stage 10 tile is a lesson, in order. Its words are one the child
// can read by now and one part more, and what the rule page marks is in the new word.
assert.deepEqual(PART_LESSONS.map((l) => l.sound), STAGES[9].groups.flatMap((g) => g.sounds))
const beforeParts = every.slice(0, every.indexOf(PART_LESSONS[0].sound))
const canRead = new Set(beforeParts.flatMap((s) => (lessonFor(s).words || []).map((w) => w.text)))
const lettersKnown = new Set(beforeParts.flatMap((s) => { const l = lessonFor(s); return l.spellings ? l.spellings.map((x) => x.text) : [l.shown || s] }))
const SIGHT = ['do', 'what', 'that', 'is', 'I'] // read by sight, not sounded out
for (const lesson of PART_LESSONS) {
  const { sound, words, shown, plain, front, pair, rule, called } = lesson
  const texts = words.map((w) => w.text)
  assert.ok(texts.length >= 3 && texts.length <= 4 && new Set(texts).size === texts.length, `${sound}: three or four different words`)
  assert.ok(texts.slice(1).includes(lesson.make), `${sound}: ${lesson.make} is built before it is read`)
  assert.ok(rule.before !== rule.after && rule.after.includes(rule.mark) && rule.note.endsWith('.'), `${sound}: its rule`)
  assert.equal(Boolean(called), Boolean(plain), `${sound}: a lesson with no sound says what it is about`)
  for (const word of words) {
    const parts = wordParts(word)
    assert.equal(parts.map((p) => p.text).join(''), word.text)
    assert.equal(parts.length, 2)
    assert.equal(parts.filter((p) => p.added).length, pair ? 0 : 1, `${sound}: "${word.text}"`)
    for (const p of parts) {
      if (p.added) {
        assert.ok(plain || p.text === shown, `${sound}: "${word.text}" does not practise it`)
        assert.equal(p, parts[front ? 0 : 1], `${sound}: "${word.text}" has it at the other end`)
        assert.match(p.slot, /^sound:/)
        continue
      }
      // The word it is made from says itself, and can be read by now.
      const from = p.slot.replace('word:', '')
      assert.match(p.slot, /^word:/)
      if (canRead.has(from) || SIGHT.includes(from)) continue
      if (/[^aeiou][aeiou][^aeiou]e$/.test(from)) continue
      for (const { text } of wordParts({ text: from })) assert.ok(text.length === 1 || lettersKnown.has(text), `${sound}: "${from}" needs ${text}, not taught yet`)
    }
  }
  const kinds = lessonSteps(lesson).map((s) => s.kind)
  assert.deepEqual(kinds, ['rule', ...(plain ? [] : ['hear', 'say']), 'listen', ...words.flatMap(() => ['slow', 'fast']), 'make', 'all', ...reads(lesson), 'done'])
}
assert.deepEqual(partsOf('double', 'hopping').map((p) => [p.text, p.slot]), [['hopp', 'word:hop'], ['ing', 'sound:ing']])
assert.deepEqual(partsOf('un-happy', 'unlock').map((p) => [p.text, p.tint, p.slot]), [['un', 'yellow', 'sound:un'], ['lock', 'peach', 'word:lock']])
// The ending ed has three sounds, and each lesson plays its own.
assert.deepEqual(['ed-t', 'ed-d', 'ed-id'].map((s) => lessonSlot(lessonFor(s))), ['sound:t', 'sound:d', 'sound:ed-id'])
assert.deepEqual([lessonName(lessonFor('ing')), lessonName(lessonFor('un-happy')), lessonName(lessonFor('double'))], ['The ending ing, as in jumping', 'The beginning un, as in unhappy', 'Write the last letter twice'])
assert.deepEqual(sentenceWords('I’m in the tent.', lessonFor('short-is')).words[0], { text: 'I’m', from: 1, to: 3 })
assert.deepEqual(sentenceWords('I can see the ducks.', lessonFor('s-cats')).words[4], { text: 'ducks.', from: 4, to: 5 })
assert.deepEqual(partsOf('gh', 'guess').map((p) => p.tint), ['blue', 'yellow', 'peach'])

// Sentences: every lesson from stage 2 on ends with one or two, and so does the
// last letter of a group, from group 2 on.
const EVERYDAY = 'a the is on and his has as i he she we they to my you your was what have like put for'.split(' ')
const endings = STAGES[0].groups.slice(1).map((g) => g.sounds.at(-1))
assert.deepEqual(Object.keys(SENTENCES).filter((s) => stageOf(s).n === 1), endings)
for (const [at, sound] of every.entries()) {
  const lesson = lessonFor(sound)
  const { n } = stageOf(sound)
  const own = SENTENCES[sound] || []
  if (n > 1) assert.ok(own.length === 1 || own.length === 2, `${sound}: one or two sentences`)
  for (const text of own) {
    const list = text.split(' ').map(plainWord)
    assert.match(text, /^[A-Z][A-Za-z’ ]*[.?]$/, `${sound}: "${text}" is not one plain sentence`)
    assert.ok(list.length >= 4 && list.length <= 8, `${sound}: "${text}" is too long or too short`)
    if (n > 1) assert.ok(lesson.words.some((w) => list.includes(plainWord(w.text))), `${sound}: "${text}" has none of its words`)
    const before = every.slice(0, at + 1)
    const seen = new Set(before.flatMap((s) => (lessonFor(s).words || []).map((w) => plainWord(w.text))))
    for (const word of list) {
      if (seen.has(word) || EVERYDAY.includes(word)) continue
      // A new word: each of its parts is a letter or a spelling met by now, and no quiet e before magic e.
      if (n >= 5 && /[^aeiou][aeiou][^aeiou]e$/.test(word)) continue
      assert.doesNotMatch(word, /[aeiou][^aeiou]+e$/, `${sound}: "${text}" has a quiet e in "${word}"`)
      const known = new Set(before.flatMap((s) => { const l = lessonFor(s); return l.spellings ? l.spellings.map((x) => x.text) : [l.shown || s] }))
      for (const { text: part } of wordParts({ text: word })) assert.ok(part.length === 1 ? n > 1 || known.has(part) : known.has(part), `${sound}: "${text}" has "${word}", and ${part} is not taught yet`)
    }
  }
}
assert.deepEqual(sentenceWords('The fish is on the dish.', lessonFor('sh')), {
  words: [{ text: 'The' }, { text: 'fish', from: 2, to: 4 }, { text: 'is' }, { text: 'on' }, { text: 'the' }, { text: 'dish.', from: 2, to: 4 }], pic: 'fish',
})
assert.equal(sentenceWords('A cat sat on the mat.', lessonFor('r')).pic, 'cat')
assert.deepEqual(lessonSteps(lessonFor('ee')).filter((s) => s.kind === 'read').map((s) => [s.text, s.nth, s.of]), [['I see a tree.', 1, 2], ['The chief is at the sea.', 2, 2]])

// The short stories: only letters taught by then or everyday words, and the missing word is one of the two.
const scenes = readFileSync(join(HERE, '../components/StoryPicture.jsx'), 'utf8')
const art = readdirSync(join(PUBLIC, 'images/zedphonics/stories')).map((f) => f.replace(/\.webp$/, ''))
const shown = new Set(STORIES.flatMap((s) => [`${s.id}-cover`, ...s.pics]).filter(Boolean))
for (const name of shown) assert.ok(art.includes(name) || new RegExp(`\\n  ${name}: \\{`).test(scenes), `${name}: no picture`)
assert.deepEqual(art.filter((f) => !shown.has(f) && !scenes.includes(`file: '${f}'`)), [], 'story pictures nobody uses')
for (const story of STORIES) {
  const taught = new Set(STAGES[0].groups.slice(0, story.group).flatMap((g) => g.sounds))
  const said = (text) => text.split(' ').map(plainWord)
  for (const word of [...said(story.title), ...story.lines.flatMap(said), ...story.ends.flat()]) {
    if (!EVERYDAY.includes(word) && word !== 'and') for (const c of word) assert.ok(taught.has(c), `${story.id}: "${word}" has ${c}, which is not taught yet`)
  }
  assert.equal(story.ends.length, story.lines.length)
  for (const [i, text] of story.lines.entries()) {
    const { start, end, stop } = withGap(text)
    assert.equal(`${start} ${end}${stop}`, text)
    assert.ok(story.ends[i].length === 2 && story.ends[i].includes(end), `${story.id}: "${text}" can't be finished`)
  }
  assert.equal(story.pics.length, story.lines.length, `${story.id}: a picture, or '', for each sentence`)
  const kinds = storySteps(story).map((s) => s.kind)
  assert.deepEqual(kinds, [...story.lines.map(() => 'read'), 'whole', ...story.lines.map(() => 'finish'), 'end'], 'every sentence is read alone before the story is shown whole')
}
assert.deepEqual([storyAfter(1, 1)?.id, storyAfter(1, 2)?.id, storyAfter(1, 3), storyAfter(2, 1)], ['sam', 'ted', null, null])
assert.equal(storyFor('nobody'), null)

// Words as sounds.
assert.deepEqual(wordParts({ text: 'sat' }).map((p) => [p.text, p.tint, p.slot]), [
  ['s', 'blue', 'sound:s'], ['a', 'yellow', 'sound:a:short'], ['t', 'peach', 'sound:t'],
])
// qu is one sound, before the vowel, and plays the recording of q.
assert.deepEqual(wordParts({ text: 'quit' }).map((p) => [p.text, p.tint, p.slot]), [
  ['qu', 'blue', 'sound:q'], ['i', 'yellow', 'sound:i:short'], ['t', 'peach', 'sound:t'],
])
assert.deepEqual(wordParts({ text: 'ship', parts: ['sh', 'i', 'p'] }).map((p) => p.text), ['sh', 'i', 'p'])
for (const { make } of LESSONS.filter((l) => l.make)) {
  const tiles = mixedTiles(wordParts(make))
  assert.notEqual(tiles.map((t) => t.text).join(''), make, `${make}: the tiles already spell it`)
  assert.equal([...tiles.map((t) => t.text).join('')].sort().join(''), [...make].sort().join(''))
}

// Today's sound.
assert.equal(nextSound([]), 's')
assert.equal(nextSound(['s', 'a']), 't')
// A stage that is finished waits for its quick check; a stage that was passed is left behind.
const allLetters = LESSONS.map((l) => l.sound)
assert.equal(nextSound(allLetters), null, 'the quick check is due')
assert.equal(nextSound(allLetters, 1), 'at')
assert.equal(nextSound([], 1), 'at', 'a child who knows the letters starts at the words')
assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 9].map((passed) => nextSound([], passed)), ['sh', 'bl', 'a_e', 'e-he', 'ar', 'air', 'kn', 's-cats'])
assert.equal(nextSound(every.filter((x) => x !== 'igh'), 10), 'igh', 'with every stage passed, whatever is left')
assert.equal(nextSound(every, 10), 's')

// Straight on from one letter to the next, in teaching order, to the last one.
assert.equal(soundAfter('s'), 'a')
assert.equal(soundAfter('m'), 'o')
assert.equal(soundAfter(LESSONS.at(-1).sound), null)
assert.equal(soundAfter('at'), 'an')
assert.equal(soundAfter(WORD_LESSONS.at(-1).sound), null)
assert.equal(soundAfter('sh'), 'ch')
assert.equal(soundAfter('nope'), null)

// Recordings: any that are added must exist, and none falls back by itself.
for (const [slot, url] of Object.entries(RECORDINGS)) {
  assert.match(slot, /^(sound|word|say):/)
  assert.ok(existsSync(join(PUBLIC, url)), `${slot}: no file at ${url}`)
}
assert.equal(recordingFor('sound:not-there'), null)
for (const [name, url] of Object.entries(CHEERS)) assert.ok(existsSync(join(PUBLIC, url)), `${name}: no file at ${url}`)
// The alphabet: every sound of every letter has its recording.
const alphabetSlots = ALPHABET.flatMap(({ letter, sounds }) => sounds.map(({ kind }) => soundSlot(letter, kind)))
assert.deepEqual(alphabetSlots.filter((slot) => !recordingFor(slot)), [])
assert.equal(recordingFor('sound:k'), recordingFor('sound:c:hard'))
assert.equal(recordingFor('sound:c:soft'), recordingFor('sound:s'))
// Later spellings of an alphabet sound play the alphabet's file.
assert.equal(recordingFor('sound:ck'), recordingFor('sound:c:hard'))
assert.equal(recordingFor('sound:g'), recordingFor('sound:g:hard'))
// Digraphs, vowel teams, r sounds and trigraphs: every lesson's own sound has its recording.
for (const slot of ['sound:sh', 'sound:th-voice', 'sound:oo:short', 'sound:er', 'sound:er-end', 'sound:ure', 'sound:le']) assert.ok(recordingFor(slot), `${slot}: no recording`)
assert.equal(recordingFor('sound:sc'), recordingFor('sound:sk'))
for (const slot of ['sound:bl', 'sound:st', 'sound:nch', 'sound:spl', 'sound:squ', 'sound:cl', 'sound:shr']) assert.ok(recordingFor(slot), `${slot}: no recording`)
for (const slot of ['sound:br', 'sound:cr', 'sound:dr', 'sound:fr', 'sound:gr', 'sound:pr', 'sound:scr', 'sound:thr']) assert.ok(recordingFor(slot), `${slot}: no recording`)
for (const lesson of BLEND_LESSONS) assert.ok(recordingFor(lessonSlot(lesson)), `${lesson.shown || lesson.sound}: blend with no recording`)
// Whole words: every word of a lesson is recorded, any other is left to the device's voice.
for (const lesson of [...LESSONS, ...WORD_LESSONS, ...TEAM_LESSONS, ...BLEND_LESSONS, ...MAGIC_LESSONS, ...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS, ...OTHER_LESSONS, ...PART_LESSONS]) for (const w of lesson.words || []) assert.ok(recordingFor(`word:${w.text}`), `${w.text}: word with no recording`)
for (const w of ['I', 'i', 'the', 'said', 'ice cream', 'icecream', 'splash', 'can’t', 'I’m', 'i’m']) assert.ok(recordingFor(`word:${w}`), `${w}: word with no recording`)
assert.equal(recordingFor('word:zebras'), null)
// Rule card words, the word a longer word is built on, and the beginnings and endings chosen so far.
for (const w of ['cape', 'slope', 'it is', 'is not', 'fast', 'lock', 'bow', 'back']) assert.ok(recordingFor(`word:${w}`), `${w}: word with no recording`)
for (const p of ['ing', 'es', 'ly', 'ful', 'less', 'ness', 'ment', 're', 'dis', 'mis']) assert.ok(recordingFor(`sound:${p}`), `${p}: word part with no recording`)
for (const p of ['ed-id', 'est', 'un']) assert.equal(recordingFor(`sound:${p}`), null)
// Whole lines: every reading sentence, story line and quick-check question has its recording, and its file is there.
{
  const here = dirname(fileURLToPath(import.meta.url))
  const wordFor = (w) => recordingFor(`word:${w}`)
  for (const line of [...Object.values(SENTENCES).flat(), ...STORIES.flatMap((s) => s.lines), ...Object.values(ASKS), 'Tap on', 'Try again', 'Hooray!']) assert.ok(lineFor(line), `${line}: line with no recording`)
  for (const story of STORIES) for (const line of story.lines) assert.ok(lineFor(withGap(line).start), `${line}: no recording without its last word`)
  for (const url of Object.values(LINES)) assert.ok(existsSync(join(here, '../../../../public', url)), `${url}: file missing`)
  assert.equal(new Set(Object.values(LINES)).size, Object.keys(LINES).length)
  // A line made of recordings: a question and its word, a word and its cheer, a story sentence by sentence.
  assert.deepEqual(spoken('What is the first sound in cat?', wordFor), [lineFor('What is the first sound in'), wordFor('cat')])
  assert.deepEqual(spoken('cat. Hooray!', wordFor), [wordFor('cat'), lineFor('Hooray!')])
  assert.equal(spoken(STORIES[0].lines.join(' '), wordFor).length, STORIES[0].lines.length)
  assert.deepEqual(spoken('cat', wordFor), [wordFor('cat')])
  // Anything else is left to the device's own voice.
  assert.equal(spoken('Tap on this one, as in cow', wordFor), null)
  assert.equal(spoken('What is the first sound in zebras?', wordFor), null)
}
assert.equal(soundSlot('y', 'at the end'), 'sound:y:at-the-end')

// Tracing: every stroke starts inside the picture, on or above the base line.
for (const [name, shape] of Object.entries(TRACE_LETTERS)) {
  const [x0, y0, w, h] = shape.view
  assert.equal(writingLines(shape).length, 2)
  for (const stroke of shape.strokes) {
    const [x, y] = strokeStart(shape, stroke)
    assert.ok(x > x0 + 17 && x < x0 + w - 17 && y > y0 + 17 && y < y0 + h - 17, `${name}: a stroke starts off the page`)
  }
}

// The birds game: a group for each stage, with every spelling the stage teaches
// and nothing it doesn't, and no bird that could also be right.
assert.deepEqual(BIRD_GROUPS.map((g) => [g.n, g.name]), STAGES.map((s) => [s.n, s.name]))
for (const { n, parts } of BIRD_GROUPS) {
  // How words join has no letters of its own to tap.
  const own = STAGES[n - 1].groups.flatMap((g) => g.sounds).map(lessonFor).filter((l) => !l.plain)
  const taught = n === 2
    ? own.flatMap((l) => l.words.map((w) => w.text))
    : own.flatMap((l) => l.spellings?.map((s) => s.text) || l.shown || l.sound)
  const asked = parts.flat()
  for (const { t, slot, o, like } of asked) {
    const at = `birds, group ${n}, ${t}`
    for (const text of [t, ...o]) assert.ok(taught.includes(text), `${at}: ${text} is not in this stage`)
    assert.ok(o.length >= 2 && !o.includes(t) && new Set(o).size === o.length, `${at}: the other birds`)
    if (n === 2) continue
    const makers = own.filter((l) => lessonSlot(l) === slot)
    assert.ok(makers.length, `${at}: no lesson with this sound`)
    for (const other of o) assert.ok(!makers.some((l) => (l.spellings?.map((s) => s.text) || [l.shown || l.sound]).includes(other)), `${at}: ${other} says it too`)
    // Letters with two sounds in the group must say which one is wanted.
    if (asked.some((x) => x.t === t && x.slot !== slot)) assert.ok(like, `${at}: which sound?`)
    if (like) assert.ok(like.includes(t.replace('_e', '')), `${at}: ${like}`)
  }
  if (n !== 2) for (const text of taught) assert.ok(asked.some((x) => x.t === text), `birds, group ${n}: ${text} is never asked for`)
  assert.equal(new Set(asked.map((x) => x.t + x.slot)).size, asked.length, `birds, group ${n}: a sound twice`)
  for (const part of parts) assert.ok(part.length <= 9, `birds, group ${n}: a part is too long`)
}

// The quick check: every stage up to the one asked for, each question with one right answer.
for (const { n, name } of STAGES) {
  const list = questionsFor(n)
  assert.deepEqual([...new Set(list.map((q) => q.stage))], STAGES.slice(0, n).map((x) => x.n), `check ${n}: a stage is missing`)
  assert.equal(list.length, n === 1 ? 4 : n === 2 ? 5 : n + 4, `check ${n}: how many questions`)
  for (const q of list) {
    const at = `check ${n}, ${name}, ${q.right}`
    assert.ok(ASKS[q.kind], at)
    assert.equal(new Set(q.opts).size, 3, at)
    assert.ok(q.opts.includes(q.right), at)
    if (q.kind === 'read') {
      for (const pic of q.opts) assert.ok(PICTURES[pic], `${at}: no picture of ${pic}`)
      assert.equal(PICTURES[q.right].say, q.right, `${at}: its picture says another word`)
      continue
    }
    const { say } = PICTURES[q.pic]
    const has = (text) => {
      const shape = text.replace('_e', '[a-z]+e')
      return new RegExp({ start: `^${shape}`, end: `${shape}$`, inside: shape }[q.kind]).test(say)
    }
    assert.deepEqual(q.opts.filter(has), [q.right], `${at}: ${say}`)
    // Every letter group and stage asks only for what it teaches.
    const taught = STAGES[q.stage - 1].groups.filter((g, i) => !q.group || i === q.group - 1).flatMap((g) => g.sounds).map(lessonFor).flatMap((l) => l.spellings?.map((x) => x.text) || l.shown || l.sound)
    assert.ok(taught.includes(q.right), `${at}: not taught there`)
  }
  assert.equal(passes(list, []), true)
  assert.equal(passes(list, [0, 1]), list.length > 6)
  assert.equal(passes(list, [0, 1, 2]), false)
}
assert.deepEqual(practiseFirst(questionsFor(3), [2, 5]), { stage: 1, group: 3, name: 'letter group 3' })
assert.deepEqual(practiseFirst(questionsFor(3), [5, 6]), { stage: 3, group: 0, name: 'Digraphs' })

// The everyday words: a hundred, five in a group, the owner's first. A mark for every sound, and none on a word learnt by sight.
assert.equal(EVERYDAY_WORDS.length, 100)
assert.deepEqual(EVERYDAY_GROUPS[0], ['is', 'they', 'and', 'she', 'on'])
for (const group of EVERYDAY_GROUPS) assert.equal(group.length, 5)
assert.equal(new Set(EVERYDAY_WORDS).size, EVERYDAY_WORDS.length, 'an everyday word twice')
for (const word of EVERYDAY_WORDS) {
  const bits = marksOf(word).flatMap((m) => m.bits)
  assert.equal(bits.map((b) => b.t).join(''), word, `${word}: its marks spell another word`)
  if (hasMarks(word)) for (const { t, mark } of bits) if (t.length > 1) assert.equal(mark, 'dash', `${word}: ${t}`)
}
assert.deepEqual(marksOf('down').map((m) => m.bits.map((b) => b.mark).join()), ['dot', 'dash', 'dot'])
for (const word of ['they', 'she', 'the', 'said', 'was', 'have', 'could']) assert.deepEqual([hasMarks(word), marksOf(word)], [false, [{ split: false, bits: [{ t: word, mark: '' }] }]])
for (const word of EVERYDAY_WORDS) if (hasMarks(word)) assert.ok(marksOf(word).every((m) => m.bits.every((b) => b.mark)), `${word}: a sound with no mark`)
assert.deepEqual(marksOf('like')[1], { split: true, bits: [{ t: 'i', mark: 'dash' }, { t: 'k', mark: 'dot' }, { t: 'e', mark: 'dash' }] })
for (const word of EARLY_WORDS) assert.ok(marksOf(word).every((m) => !m.split && m.bits[0].t.length === 1), `${word}: not one letter a sound`)
const flying = everydayBirds(EVERYDAY_GROUPS[0])
assert.deepEqual(flying.map((x) => x.t), EVERYDAY_GROUPS[0])
for (const { t, slot, o } of flying) {
  assert.equal(slot, `word:${t}`)
  assert.deepEqual([...o, t].sort(), [...EVERYDAY_GROUPS[0]].sort())
}

console.log('zedphonics content: all assertions passed')
