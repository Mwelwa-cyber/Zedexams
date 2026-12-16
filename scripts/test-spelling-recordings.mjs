/**
 * The Grade 7 spelling recordings bundled with the site.
 *
 * Every bank word was recorded in the Mahenga voice and cut into its own file
 * under public/spelling/audio. The ways this goes wrong quietly: a word in the
 * bank with no file (the player gets a 404 and treats it as a broken clip), a
 * file named for a word the list does not know (never played), a URL the
 * player refuses (not https), and an admin-voiced recording being overwritten
 * by the bundled one.
 *
 * Run: npm run test:spelling-recordings
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SPELLING_BANK } from '../src/data/spellingBank.js'
import { SPELLING_COACH } from '../src/data/spellingCoach.js'
import { bundledAudioUrl, RECORDED_SPELLING_WORDS, SPELLING_AUDIO_PATH } from '../src/data/spellingRecordings.js'
import { loadWordPack, mergeIntoPack, toPackQuestions } from '../src/features/games/lib/spellingPack.js'

const require = createRequire(import.meta.url)
const { isPlayableAudioUrl } = require('../functions/spelling/spellingAudioCore.js')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const audioDir = join(root, 'public', SPELLING_AUDIO_PATH)
const ORIGIN = 'https://zedexams.com'

let passed = 0
const t = async (name, fn) => { await fn(); passed += 1; console.log('  ok ', name) }

await t('every bank word is on the recorded list', () => {
  const missing = SPELLING_BANK.map((r) => r.word.toLowerCase()).filter((w) => !RECORDED_SPELLING_WORDS.has(w))
  assert.deepEqual(missing, [])
})

await t('every listed word has a real MP3 file, and no file is unlisted', () => {
  const files = readdirSync(audioDir).filter((f) => f.endsWith('.mp3'))
  const names = new Set(files.map((f) => f.slice(0, -4)))
  assert.deepEqual([...RECORDED_SPELLING_WORDS].filter((w) => !names.has(w)), [], 'listed word with no file')
  assert.deepEqual([...names].filter((w) => !RECORDED_SPELLING_WORDS.has(w)), [], 'file with no listed word')
  for (const f of files) {
    const size = statSync(join(audioDir, f)).size
    assert.ok(size > 1500 && size < 40000, `${f} is ${size} bytes — a cut gone wrong is empty or holds several words`)
    const head = readFileSync(join(audioDir, f)).subarray(0, 3)
    const isMp3 = head.toString('latin1') === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    assert.ok(isMp3, `${f} is not an MP3`)
  }
})

await t('the URL is absolute https, so the player will play it', () => {
  const url = bundledAudioUrl('Wednesday', { origin: ORIGIN })
  assert.equal(url, 'https://zedexams.com/spelling/audio/wednesday.mp3')
  assert.ok(isPlayableAudioUrl(url))
  assert.equal(bundledAudioUrl('separate', { origin: 'https://localhost/' }), 'https://localhost/spelling/audio/separate.mp3')
})

await t('no recording means an empty string, never a guessed path', () => {
  assert.equal(bundledAudioUrl('notaword', { origin: ORIGIN }), '')
  assert.equal(bundledAudioUrl('', { origin: ORIGIN }), '')
  assert.equal(bundledAudioUrl('separate', { origin: 'http://localhost:5173' }), '', 'plain http would be refused by the player')
  assert.equal(bundledAudioUrl('separate', { origin: '' }), '')
})

await t('the pack carries the bundled recording for every bank word', () => {
  const rows = toPackQuestions(SPELLING_BANK, SPELLING_COACH, { audioFor: (w) => bundledAudioUrl(w, { origin: ORIGIN }) })
  assert.ok(rows.every((r) => isPlayableAudioUrl(r.audio)))
  assert.equal(rows.find((r) => r.answer === 'SEPARATE').audio, `${ORIGIN}/spelling/audio/separate.mp3`)
})

await t('an admin-voiced word keeps its own file; an unvoiced edit keeps the bundled one', () => {
  const rows = toPackQuestions(SPELLING_BANK, SPELLING_COACH, { audioFor: (w) => bundledAudioUrl(w, { origin: ORIGIN }) })
  const merged = mergeIntoPack(rows, [
    { word: 'separate', contextSentence: 'Keep the eggs ___.', audio: 'https://storage.example/admin/separate.mp3' },
    { word: 'straight', contextSentence: 'Stand up ___.' },
    { word: 'zambezi', contextSentence: 'The ___ is a river.' },
  ])
  const by = (a) => merged.find((r) => r.answer === a)
  assert.equal(by('SEPARATE').audio, 'https://storage.example/admin/separate.mp3')
  assert.equal(by('STRAIGHT').audio, `${ORIGIN}/spelling/audio/straight.mp3`)
  assert.equal(by('ZAMBEZI').audio, '', 'a new word with no recording falls back as before')
})

await t('loadWordPack wires the recordings in from the page origin', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', { value: { origin: ORIGIN }, configurable: true })
  try {
    const rows = await loadWordPack('grade7-spelling')
    assert.equal(rows.length, SPELLING_BANK.length)
    assert.ok(rows.every((r) => isPlayableAudioUrl(r.audio)))
  } finally {
    if (had) Object.defineProperty(globalThis, 'location', had)
    else delete globalThis.location
  }
})

console.log(`\n${passed} spelling recording checks passed`)
