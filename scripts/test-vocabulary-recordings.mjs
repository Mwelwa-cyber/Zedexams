/**
 * The Word Power recordings bundled with the site.
 *
 * Every Grade 7 vocabulary word and its example sentence were recorded in the
 * Mahenga voice and cut into their own files under public/vocabulary/audio.
 * The ways this goes wrong quietly: a word with no file (the player gets a
 * 404 and falls back to the device voice), a file the list does not know
 * (never played), a URL the player refuses (not https), and a sentence edited
 * in the bank after it was recorded (the learner reads one sentence and hears
 * another).
 *
 * Run: npm run test:vocabulary-recordings
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOCABULARY_BANK } from '../src/data/vocabularyBank.js'
import {
  RECORDED_VOCABULARY_WORDS,
  VOCABULARY_AUDIO_PATH,
  vocabularyAudioUrl,
  vocabularySentenceAudioUrl,
} from '../src/data/vocabularyRecordings.js'

const require = createRequire(import.meta.url)
const { isPlayableAudioUrl } = require('../functions/spelling/spellingAudioCore.js')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const audioDir = join(root, 'public', VOCABULARY_AUDIO_PATH)
const ORIGIN = 'https://zedexams.com'

// The exact text each sentence file says. Change a sentence in the bank and
// this fails: record the new sentence, or take the word off the recorded list.
const RECORDED_SENTENCES = {
  abundant: "Fish are abundant in Lake Bangweulu during the rainy season.",
  accurate: "Use a ruler so that your measurements are accurate.",
  ancient: "We saw ancient rock paintings at Nachikufu Cave.",
  anxious: "Mutale felt anxious on the morning of the Grade 7 examination.",
  appreciate: "I appreciate the help my brother gives me with fractions.",
  cautious: "Be cautious when you cross the busy road near the market.",
  celebrate: "We celebrate Independence Day on 24 October.",
  cheerful: "Our cheerful driver sang all the way to Kabwe.",
  compare: "Compare the prices at both shops before you buy the shoes.",
  conserve: "We conserve water by closing the tap while we brush our teeth.",
  courageous: "The courageous girl pulled her little brother out of the river.",
  curious: "The curious boy asked how the radio made sound.",
  diligent: "The diligent learner finished all her homework before playing.",
  drought: "The drought dried up the maize fields in Southern Province.",
  encourage: "Our coach would encourage us even when we lost a match.",
  enormous: "An enormous elephant crossed the road in South Luangwa.",
  erosion: "Planting trees on the hill stopped the erosion of the soil.",
  essential: "Clean water is essential for good health.",
  examine: "The nurse will examine your arm to see if it is broken.",
  famine: "After the poor harvest, the village faced a famine.",
  fertile: "The fertile soil near the river gives a big maize crop.",
  fragile: "Carry the tray of eggs carefully because the eggs are fragile.",
  frequent: "Power cuts were frequent in our area last dry season.",
  furious: "The farmer was furious when the goats ate his cabbages.",
  gather: "The villagers gather under the big tree for meetings.",
  generous: "Our generous neighbour shared her mangoes with the whole street.",
  gradual: "There was a gradual rise in the river after a week of rain.",
  grateful: "We were grateful to the teacher who stayed late to help us.",
  harvest: "The whole family helps with the groundnut harvest in April.",
  honest: "The honest girl returned the purse she found at the bus station.",
  hospitable: "Our hospitable aunt cooked nshima and chicken for every guest.",
  humble: "Even after winning the prize, Chanda stayed humble.",
  ignore: "Do not ignore the warning signs near the electric pylon.",
  mature: "The prefect was very mature for a Grade 7 learner.",
  migrate: "Every November, millions of bats migrate to Kasanka National Park.",
  obedient: "The obedient puppy sat down when Bwalya called it.",
  obvious: "It was obvious that it would rain because the sky was black.",
  patient: "Be patient in the queue at the bank; your turn will come.",
  permanent: "Write the name in permanent ink so it will not wash off.",
  pollution: "Plastic bags thrown in the Kafue River cause pollution.",
  predict: "The weather office can predict when the rains will start.",
  punctual: "A punctual learner is at school before the bell rings.",
  rapid: "The town had rapid growth after the new mine opened.",
  reluctant: "Mwila was reluctant to go to the clinic for her injection.",
  rescue: "Fishermen helped to rescue the people when the boat sank.",
  scarce: "Mealie-meal was scarce in the shops last month.",
  stubborn: "The stubborn donkey would not move across the bridge.",
  temporary: "The class used a temporary shelter while the new block was built.",
  tiny: "A tiny ant carried a crumb many times its size.",
  vast: "The Barotse Plain is a vast area of grassland.",
}

let passed = 0
const t = async (name, fn) => { await fn(); passed += 1; console.log('  ok ', name) }

await t('every bank word is on the recorded list, and the list holds only bank words', () => {
  const bank = VOCABULARY_BANK.map((e) => e.word.toLowerCase())
  assert.deepEqual(bank.filter((w) => !RECORDED_VOCABULARY_WORDS.has(w)), [])
  assert.deepEqual([...RECORDED_VOCABULARY_WORDS].filter((w) => !bank.includes(w)), [])
})

await t('every recorded sentence is still the sentence in the bank', () => {
  for (const entry of VOCABULARY_BANK) {
    const word = entry.word.toLowerCase()
    if (!RECORDED_VOCABULARY_WORDS.has(word)) continue
    assert.equal(entry.sentence, RECORDED_SENTENCES[word], `the sentence for "${word}" changed after it was recorded`)
  }
  assert.equal(Object.keys(RECORDED_SENTENCES).length, RECORDED_VOCABULARY_WORDS.size)
})

await t('every listed word has a word file and a sentence file, and no file is unlisted', () => {
  const files = readdirSync(audioDir).filter((f) => f.endsWith('.mp3'))
  const names = new Set(files.map((f) => f.slice(0, -4)))
  const expected = new Set([...RECORDED_VOCABULARY_WORDS].flatMap((w) => [w, `${w}-sentence`]))
  assert.deepEqual([...expected].filter((n) => !names.has(n)), [], 'listed recording with no file')
  assert.deepEqual([...names].filter((n) => !expected.has(n)), [], 'file with no listed recording')
  for (const f of files) {
    const size = statSync(join(audioDir, f)).size
    assert.ok(size > 1500 && size < 40000, `${f} is ${size} bytes — a cut gone wrong is empty or holds several clips`)
    const head = readFileSync(join(audioDir, f)).subarray(0, 3)
    const isMp3 = head.toString('latin1') === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    assert.ok(isMp3, `${f} is not an MP3`)
  }
})

await t('a sentence file is longer than its word file', () => {
  for (const w of RECORDED_VOCABULARY_WORDS) {
    const word = statSync(join(audioDir, `${w}.mp3`)).size
    const sentence = statSync(join(audioDir, `${w}-sentence.mp3`)).size
    assert.ok(sentence > word, `${w}: the sentence file is not longer than the word file — the two may be swapped`)
  }
})

await t('the URLs are absolute https, so the player will play them', () => {
  const word = vocabularyAudioUrl('Drought', { origin: ORIGIN })
  const sentence = vocabularySentenceAudioUrl('drought', { origin: ORIGIN })
  assert.equal(word, 'https://zedexams.com/vocabulary/audio/drought.mp3')
  assert.equal(sentence, 'https://zedexams.com/vocabulary/audio/drought-sentence.mp3')
  assert.ok(isPlayableAudioUrl(word))
  assert.ok(isPlayableAudioUrl(sentence))
  assert.equal(vocabularyAudioUrl('vast', { origin: 'https://localhost/' }), 'https://localhost/vocabulary/audio/vast.mp3')
})

await t('no recording means an empty string, never a guessed path', () => {
  for (const fn of [vocabularyAudioUrl, vocabularySentenceAudioUrl]) {
    assert.equal(fn('notaword', { origin: ORIGIN }), '')
    assert.equal(fn('', { origin: ORIGIN }), '')
    assert.equal(fn('vast', { origin: 'http://localhost:5173' }), '', 'plain http would be refused by the player')
    assert.equal(fn('vast', { origin: '' }), '')
  }
})

console.log(`\n${passed} vocabulary recording checks passed`)
