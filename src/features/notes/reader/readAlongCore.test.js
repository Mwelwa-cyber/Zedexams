// node src/features/notes/reader/readAlongCore.test.js
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  activeWordIndex,
  alignWords,
  blockTexts,
  containsPhrase,
  textNorms,
  upcomingPhrases,
  captionRange,
  normalizeWord,
  parseReadingWords,
  spokenNorm,
  tokenizeText,
  wordsMatch,
  sectionStarts,
  backToSentence,
  startForSection,
  spokenIndexForPageWord,
} from './readAlongCore.js'
import {
  NOTE_READINGS,
  clipKey,
  isReadingUrl,
  readingForNote,
  storagePathFor,
  webReadingFor,
  readingLength,
  wordClipFor,
  wordClipScripts,
} from './noteReadings.js'
import { assignRevealSteps, plainInline } from './readerCore.js'

let passed = 0
const test = (name, fn) => {
  try { fn(); passed += 1 } catch (err) { console.error(`✗ ${name}`); throw err }
}

const words = (list) => list.map(([text, start, end]) => ({ text, start, end }))

test('tokenizeText keeps offsets and drops punctuation', () => {
  const t = tokenizeText('1.1 The food’s journey, top-to-bottom!')
  assert.deepEqual(t.map((x) => x.norm), ['1.1', 'the', 'foods', 'journey', 'top-to-bottom'])
  assert.deepEqual([t[2].start, t[2].end], [8, 14])
})

test('normalizeWord strips accents and case', () => {
  assert.equal(normalizeWord('Café'), 'cafe')
  assert.equal(spokenNorm('System.'), 'system')
  assert.equal(spokenNorm('...'), '')
})

test('wordsMatch allows short stem differences only on longer words', () => {
  assert.equal(wordsMatch('chew', 'chewing'), true)
  assert.equal(wordsMatch('the', 'them'), false)
  assert.equal(wordsMatch('food', 'foods'), true)
  assert.equal(wordsMatch('', 'a'), false)
})

test('alignWords follows the page in order and skips reworded words', () => {
  const spoken = ['starts', 'in', 'the', 'mouth', 'when', 'you', 'chew', 'and', 'is', 'completed']
  const written = ['starts', 'in', 'the', 'mouth', 'chewing', 'and', 'is', 'completed']
  const map = alignWords(spoken, written)
  assert.deepEqual(map, [0, 1, 2, 3, -1, -1, 4, 5, 6, 7])
})

test('alignWords keeps a long word that sits between words the page leaves out', () => {
  // Chinasa: "It has two parts: the duodenum, where food mixes"
  // Card: "2 parts: ① Duodenum — food mixes"
  const spoken = textNorms('It has two parts: the duodenum, where food mixes')
  const written = textNorms('2 parts: ① Duodenum — food mixes')
  const map = alignWords(spoken, written)
  assert.equal(written[map[spoken.indexOf('duodenum')]], 'duodenum')
  assert.equal(map[spoken.indexOf('mixes')], written.indexOf('mixes'))
})

test('alignWords ignores a stray skip forward that the next word does not confirm', () => {
  const spoken = ['teeth', 'mash', 'the', 'food']
  const written = ['helper', 'organs', 'are', 'the', 'liver', 'and', 'the', 'pancreas']
  assert.deepEqual(alignWords(spoken, written), [-1, -1, -1, -1])
})

test('alignWords does not look beyond its window', () => {
  const written = Array.from({ length: 30 }, (_, i) => `w${i}`)
  assert.deepEqual(alignWords(['w25', 'w26'], written, { lookahead: 12 }), [-1, -1])
  assert.deepEqual(alignWords(['w25', 'w26', 'w27'], written), [25, 26, 27])
  assert.deepEqual(alignWords(['w5', 'w6'], written, { lookahead: 12 }), [5, 6])
})

test('alignWords finds a part shown earlier on the page, on three words in a row', () => {
  const written = ['the', 'food', 'tube', 'mouth', 'gullet', 'digestion', 'is', 'breaking', 'down']
  // Never on a little word: "the" stays unlit, "food tube mouth" re-anchors.
  assert.deepEqual(alignWords(['digestion', 'is', 'breaking', 'the', 'food', 'tube', 'mouth'], written), [5, 6, 7, -1, 1, 2, 3])
  assert.deepEqual(alignWords(['digestion', 'is', 'breaking', 'the', 'food', 'pipe'], written), [5, 6, 7, -1, -1, -1])
})

test('activeWordIndex finds the last word started', () => {
  const w = words([['a', 0.5, 0.9], ['b', 1, 1.4], ['c', 2, 2.5]])
  assert.equal(activeWordIndex(w, 0.1), -1)
  assert.equal(activeWordIndex(w, 0.5), 0)
  assert.equal(activeWordIndex(w, 1.7), 1)
  assert.equal(activeWordIndex(w, 9), 2)
  assert.equal(activeWordIndex([], 1), -1)
  assert.equal(activeWordIndex(w, Number.NaN), -1)
})

test('captionRange gives the sentence, or a window of a long one', () => {
  const w = words([['One', 0, 1], ['two.', 1, 2], ['Three', 2, 3], ['four', 3, 4], ['five!', 4, 5]])
  assert.deepEqual(captionRange(w, 3), [2, 5])
  assert.deepEqual(captionRange(w, 0), [0, 2])
  const long = words(Array.from({ length: 40 }, (_, i) => [`w${i}`, i, i + 0.5]))
  const [a, b] = captionRange(long, 20, 14)
  assert.equal(b - a, 14)
  assert.ok(a <= 20 && 20 < b)
  assert.deepEqual(captionRange(long, -1), [0, 0])
})

test('parseReadingWords keeps only sane timings, in order', () => {
  assert.equal(parseReadingWords(null), null)
  assert.equal(parseReadingWords({ words: [] }), null)
  const w = parseReadingWords({ words: [
    { text: 'b', start: 2, end: 3 }, { text: 'a', start: 1, end: 1.5 },
    { text: '', start: 4, end: 5 }, { text: 'x', start: 6, end: 5 }, { text: 'y', start: 'no', end: 1 },
  ] })
  assert.deepEqual(w.map((x) => x.text), ['a', 'b'])
})

test('readingForNote: shipped readings by seedKey, and only safe URLs from a note', () => {
  assert.equal(readingForNote(null), null)
  assert.equal(readingForNote({ seedKey: 'no_such_note' }), null)
  const r = readingForNote({ seedKey: 'g7sci_n_1_1' })
  assert.equal(r.voice, 'Chinasa')
  // A shipped reading plays from the locked Storage folder, never the site.
  assert.equal(r.audio, null)
  assert.equal(r.words, null)
  assert.equal(r.audioPath, 'note-audio/g7sci_n_1_1-chinasa.mp3')
  assert.equal(r.wordsPath, 'note-audio/g7sci_n_1_1-chinasa.words.json')
  assert.equal(r.mb, 1)
  assert.equal(readingForNote({ reading: { audio: 'https://evil.example/a.mp3', words: '/w.json' } }), null)
  assert.equal(readingForNote({ reading: { audio: '//evil.example/a.mp3', words: '/w.json' } }), null)
  const own = readingForNote({
    seedKey: 'g7sci_n_1_1',
    reading: {
      audio: 'https://firebasestorage.googleapis.com/v0/b/examsprepzambia.firebasestorage.app/o/a.mp3',
      words: '/w.json',
      seconds: 61.2,
    },
  })
  assert.equal(own.words, '/w.json')
  assert.equal(own.seconds, 61)
  assert.equal(isReadingUrl('javascript:alert(1)'), false)
  assert.equal(readingLength(51), '1 min')
  assert.equal(readingLength(10), '1 min')
  assert.equal(readingLength(0), null)
})

test('storagePathFor: committed /notes/audio/ files only', () => {
  assert.equal(storagePathFor('/notes/audio/a-b.mp3'), 'note-audio/a-b.mp3')
  assert.equal(storagePathFor('https://zedexams.com/notes/audio/a.words.json'), 'note-audio/a.words.json')
  assert.equal(storagePathFor('/notes/other/a.mp3'), null)
  assert.equal(storagePathFor('/notes/audio/../x.mp3'), null)
  assert.equal(storagePathFor(null), null)
})

test('readings stored on the note as site addresses: always the locked Storage copy', () => {
  const SITE = 'https://zedexams.com'
  const web = webReadingFor('g7sci_n_1_1', SITE)
  assert.equal(web.audio, `${SITE}${NOTE_READINGS.g7sci_n_1_1.audio}`)
  assert.equal(web.voice, 'Chinasa')
  assert.equal(webReadingFor('no_such_note', SITE), null)
  assert.equal(webReadingFor('g7sci_n_1_1', 'not a site'), null)
  // The import's site copy of a reading this build lists: Storage, with
  // the build's own details.
  const carried = readingForNote({ seedKey: 'g7sci_n_1_1', reading: web }, { native: true, origin: SITE })
  assert.equal(carried.audio, null)
  assert.equal(carried.audioPath, 'note-audio/g7sci_n_1_1-chinasa.mp3')
  assert.equal(carried.mb, 1)
  // A reading newer than the build: still the Storage copy, in the app …
  const newer = { audio: `${SITE}/notes/audio/new.mp3`, words: `${SITE}/notes/audio/new.words.json`, seconds: 30 }
  const app = readingForNote({ seedKey: 'not_in_this_build', reading: newer }, { native: true, origin: SITE })
  assert.equal(app.audio, null)
  assert.equal(app.audioPath, 'note-audio/new.mp3')
  assert.equal(app.wordsPath, 'note-audio/new.words.json')
  assert.equal(app.seconds, 30)
  // … and on the website.
  const site = readingForNote({ seedKey: 'not_in_this_build', reading: newer }, { origin: SITE })
  assert.equal(site.audioPath, 'note-audio/new.mp3')
  // Without an origin a site address is not trusted, and other hosts never are.
  assert.equal(readingForNote({ reading: newer }), null)
  assert.equal(readingForNote({ reading: { audio: 'https://evil.example/notes/a.mp3', words: '/w.json' } }, { origin: SITE }), null)
  assert.equal(readingForNote({ reading: { audio: `${SITE}/other/a.mp3`, words: '/w.json' } }, { origin: SITE }), null)
})

test('word clips: keyed by kind and word, only safe URLs, nothing when missing', () => {
  assert.equal(clipKey('word', '  Alimentary  Canal '), 'word:alimentary canal')
  assert.equal(clipKey('tap', ''), '')
  const note = { seedKey: 'x', wordClips: { 'word:gut': '/notes/audio/x/gut.mp3', 'word:bad': 'https://evil.example/a.mp3' } }
  assert.equal(wordClipFor(note, 'word:gut'), '/notes/audio/x/gut.mp3')
  assert.equal(wordClipFor(note, 'word:bad'), null)
  assert.equal(wordClipFor(note, 'word:missing'), null)
  assert.equal(wordClipFor(null, 'word:gut'), null)
})

test('wordClipScripts: what each tapped word or card would say', () => {
  const scripts = wordClipScripts([
    { type: 'glossary', entries: [
      { word: 'digestion', meaning: 'Breaking food into tiny bits 🍽️', how: 'The body turns food into **nutrients**.' },
      { word: 'Digestion', meaning: 'duplicate' },
    ] },
    { type: 'tapexplore', items: [{ key: 'mouth', name: 'Mouth', role: 'Teeth mash the food' }] },
    { type: 'paragraph', text: 'ignored' },
  ])
  assert.deepEqual(scripts, [
    { key: 'word:digestion', text: 'digestion. Breaking food into tiny bits. The body turns food into nutrients.' },
    { key: 'tap:mouth', text: 'Mouth. Teeth mash the food.' },
  ])
})

// The shipped reading lines up with the note it belongs to.
const seed = JSON.parse(readFileSync(new URL('../seed/grade7Seed.json', import.meta.url), 'utf8'))
const publicDir = new URL('../../../../public', import.meta.url)
for (const [key, reading] of Object.entries(NOTE_READINGS)) {
  test(`${key}: the reading's files exist and match the note's own words`, () => {
    const note = seed.notes.find((n) => n.seedKey === key)
    assert.ok(note, `no seeded note ${key}`)
    const audio = readFileSync(new URL(`.${reading.audio}`, `${publicDir.href}/`))
    // About 48 kbit/s: well under 10 kB a second of reading.
    assert.ok(audio.length > 1000 && audio.length < reading.seconds * 10_000, 'audio file missing or too big')
    const timing = JSON.parse(readFileSync(new URL(`.${reading.words}`, `${publicDir.href}/`), 'utf8'))
    const spokenWords = parseReadingWords(timing)
    assert.ok(spokenWords, 'no usable word timings')
    assert.ok(Math.abs(spokenWords.at(-1).end - reading.seconds) < 3, 'length does not match the timings')

    // Title, then the note's readable text in block order.
    const texts = [note.title]
    for (const b of note.blocks) if (b.type !== 'glossary') texts.push(...blockTexts(b, plainInline))
    const written = texts.flatMap((t) => tokenizeText(plainInline(t)).map((x) => x.norm))
    const map = alignWords(spokenWords.map((w) => spokenNorm(w.text)), written)
    const matched = map.filter((k) => k >= 0).length
    assert.ok(matched / map.length > 0.7, `only ${matched}/${map.length} spoken words found in the note`)
    // The highlight only moves forward, apart from a short step back
    // inside a table the voice reads row by row (its header words).
    const hops = []
    map.filter((k) => k >= 0).forEach((k, i, a) => { if (i > 0 && k <= a[i - 1]) hops.push(a[i - 1] - k) })
    assert.ok(hops.length <= 3 && hops.every((d) => d < 80), `highlight would jump backwards: ${hops.join(', ')}`)
  })
}


test('containsPhrase / upcomingPhrases / blockTexts: find words that live in a hidden part', () => {
  const tokens = textNorms('Putting food in the mouth is called ingestion.')
  assert.equal(containsPhrase(tokens, ['food', 'in', 'the']), true)
  assert.equal(containsPhrase(tokens, ['food', 'the', 'mouth']), false)
  assert.equal(containsPhrase(tokens, []), false)
  assert.deepEqual(upcomingPhrases(['a', 'b', 'c', 'd', 'e'], 1, 3, 3), [['b', 'c', 'd'], ['c', 'd', 'e']])
  const card = { type: 'tapexplore', items: [{ key: 'mouth', url: '/x/mouth.jpg', name: 'Mouth', role: 'Teeth **mash** the food' }] }
  const texts = blockTexts(card, (s) => s.replace(/\*\*/g, ''))
  assert.deepEqual(texts, ['Mouth', 'Teeth mash the food'])
})

test('the real 1.1 recording runs into the hidden food-tube section and the mouth card', () => {
  const note = seed.notes.find((n) => n.seedKey === 'g7sci_n_1_1')
  const timing = JSON.parse(readFileSync(new URL('./notes/audio/g7sci_n_1_1-chinasa.words.json', `${publicDir.href}/`), 'utf8'))
  const spoken = timing.words.map((w) => spokenNorm(w.text))
  const mouth = note.blocks.find((b) => b.type === 'tapexplore').items.find((it) => it.key === 'mouth')
  const card = textNorms(blockTexts(mouth, plainInline).join(' '))
  const at = spoken.indexOf('putting')
  assert.ok(at > 0)
  assert.ok(upcomingPhrases(spoken, at).some((p) => containsPhrase(card, p)))
})

test('sectionStarts finds where each section begins, on two words in a row', () => {
  const entries = [
    { step: 0, words: ['digestion', 'breaks', 'food'] },
    { step: 1, words: ['the', 'organs', 'of', 'digestion'] },
    { step: 2, words: ['helper', 'organs', 'help'] },
  ]
  const spoken = ['digestion', 'breaks', 'food', 'now', 'the', 'organs', 'of', 'digestion', 'helper', 'organs', 'help']
  assert.deepEqual(sectionStarts(spoken, entries), [0, 4, 8])
  assert.equal(startForSection([0, 4, 8], 2), 8)
  assert.equal(startForSection([0, 4, -1], 2), 4)
  assert.equal(startForSection([0, 4, 8], 0), 0)
})

test('backToSentence steps back over a little word that opens the sentence', () => {
  const w = ['tip.', 'The', 'journey', 'of', 'food.'].map((text) => ({ text }))
  assert.equal(backToSentence(w, 2), 1)
  assert.equal(backToSentence(w, 1), 1)
  const h = ['juice.', 'Helper', 'organs.'].map((text) => ({ text }))
  assert.equal(backToSentence(h, 1), 1)
  const long = ['a', 'b', 'c', 'd', 'e', 'f'].map((text) => ({ text }))
  assert.equal(backToSentence(long, 5), 5)
})

test('spokenIndexForPageWord picks the tapped word, or the next word read soon after', () => {
  assert.equal(spokenIndexForPageWord([0, 1, -1, 3], 1), 1)
  assert.equal(spokenIndexForPageWord([0, 1, -1, 5], 3), 3)
  assert.equal(spokenIndexForPageWord([0, 1, 40], 3), -1)
  assert.equal(spokenIndexForPageWord([0, 1], -1), -1)
})

test('the real 1.1 recording: every section it reads has a start, in order', () => {
  const note = seed.notes.find((n) => n.seedKey === 'g7sci_n_1_1')
  const timing = JSON.parse(readFileSync(new URL('./notes/audio/g7sci_n_1_1-chinasa.words.json', `${publicDir.href}/`), 'utf8'))
  const spoken = timing.words.map((w) => spokenNorm(w.text))
  const { steps } = assignRevealSteps(note.blocks)
  const entries = note.blocks.map((b, i) => (b.type === 'glossary' ? null : {
    step: steps[i],
    words: textNorms(blockTexts(b, plainInline).join(' ')),
  })).filter(Boolean)
  const starts = sectionStarts(spoken, entries)
  // Organs part starts at "The food tube", Helper organs at "Helper".
  assert.equal(spoken[starts[1] + 1], 'food')
  assert.equal(spoken[starts[2]], 'helper')
  const reached = starts.filter((i) => i >= 0)
  assert.ok(reached.length >= 4)
  assert.deepEqual(reached, [...reached].sort((a, b) => a - b))
})
console.log(`readAlongCore: ${passed} passed`)
