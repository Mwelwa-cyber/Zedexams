/**
 * Blop's voice: the recorded lines, the learner's own greeting, and the mouth
 * that goes with them. Fetched the first time Blop is about to speak.
 *
 * The recordings are in the locked Storage folder `welcome-audio/`, for anyone
 * signed in: this repository is public, so they are not in it. A line that does
 * not arrive is read by the device's own voice, and on a device with none the
 * words simply stay up long enough to be read.
 */
import { loadTalking } from '../../guidedLessons'
import { isMuted } from '../../../utils/soundEffects.js'
import { helloOf } from './helloName.js'
import { readingTime } from './welcomeCore.js'

const FOLDER = 'welcome-audio'
// Also in SAVED_CONTENT_CACHES (utils/swRecovery.js and public/boot.js).
export const BLOP_VOICE_CACHE = 'zx-blop-voices-v1'

let loading = null
let voice = null
let owner = null // whose greeting may be said

/** The lips for a recording that came without any: the letters, stretched over its length. */
export function mouthOver(mouthsOf, words, seconds) {
  const { marks, length } = mouthsOf(words)
  const letter = (v) => String.fromCharCode(97 + Math.max(0, Math.min(25, Math.round(v * 25))))
  const says = Math.max(0.3, seconds - 0.35) // a recording ends with a little quiet
  let mouth = ''
  for (let t = 0; t < seconds; t += 0.04) {
    let k = 0
    while (k < marks.length - 1 && marks[k + 1][0] <= (t / says) * length) k++
    const [wide, open] = t < says && marks.length ? marks[k].slice(1) : [0.96, 0]
    mouth += letter((wide - 0.4) / 0.8) + letter(open)
  }
  return mouth
}

async function load() {
  const [{ createTalk, createVoices, fetchPack, fromStorage, keyOf, mouthsOf, sentencesOf }, { default: welcome }] = await Promise.all([loadTalking(), import('./voices/welcome.js')])
  const recorded = createVoices([welcome], (name) => fetchPack(name, fromStorage, { folder: FOLDER, open: (api) => api.open(BLOP_VOICE_CACHE) }))
  recorded.bring()
  let greeting = null // the "Hello, Grace!" at the front of the line, as a key
  const find = (who, key) => {
    // The learner's own recording of it, or the plain hello everybody has.
    if (greeting && key === greeting) {
      const own = helloOf(owner)
      if (own && keyOf(own.words) === key) return { mouth: (own.mouth ??= mouthOver(mouthsOf, own.words, own.seconds)), coming: false, url: () => own.url }
      return recorded.find(who, 'hello')
    }
    return recorded.find(who, key)
  }
  let silent = false // this device can say nothing aloud
  let blocked = null
  const talk = createTalk({ find }, { noVoice: () => { silent = true }, blocked: () => { blocked?.() } })
  let watch = 0
  voice = {
    /** Says it, and tells `ended` when the voice has stopped or there was time to read it. */
    say(words, { uid = null, ended = () => {}, needsTap = () => {} } = {}) {
      clearInterval(watch)
      owner = uid
      greeting = words.startsWith('Hello, ') ? keyOf(sentencesOf(words)[0]) : null
      let quiet = isMuted() || silent
      blocked = () => { quiet = true; needsTap() }
      const began = performance.now()
      talk.speak('blop', words)
      watch = setInterval(() => {
        if (talk.isTalking()) return
        if ((quiet || silent) && performance.now() - began < readingTime(words)) return
        clearInterval(watch)
        ended()
      }, 100)
    },
    hush() { clearInterval(watch); talk.hush() },
    isTalking: talk.isTalking,
    mouth: talk.mouthOf('blop'),
  }
  return voice
}

/** The voice, or null when its files cannot be fetched (no internet). */
export const getVoice = () => (loading ??= load().catch(() => { loading = null; return null }))
export const hushVoice = () => voice?.hush()
/** How Blop's face is at this moment, or null when it is not talking. */
export const blopMouth = () => voice?.mouth() ?? null
