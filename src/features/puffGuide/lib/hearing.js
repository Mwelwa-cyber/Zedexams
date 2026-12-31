/**
 * The microphone beside the question box: the browser turns speech into words,
 * and the words go into the box for the teacher to read. They are never sent
 * by themselves. ZedExams gets the words only, and only once the teacher asks:
 * the sound goes to the browser's own maker, and none of it is kept here.
 *
 * The Android app has no permission for the microphone, and some browsers
 * cannot do this at all: there the button is not shown, and the microphone on
 * the phone's own keyboard does the same.
 */
import { isNativePlatform } from '../../../utils/runtime.js'

const FIRST_WORD = 9000 // so long without a word: nothing is coming
const SILENCE = 3500 // so long after the last word: the teacher is done
const LONGEST = 45000
const WHY = { 'not-allowed': 'refused', 'service-not-allowed': 'refused', 'audio-capture': 'missing', network: 'network', 'no-speech': 'nothing', aborted: '' }

const engine = () => (typeof window === 'undefined' ? null : window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null)
export const canHear = () => Boolean(engine()) && !isNativePlatform()

/**
 * Begins to listen. Only from a press.
 * @param {{onState: (state: 'starting'|'listening') => void, onWords: (words: string) => void, onEnd: (why: string) => void}} tell
 *   onWords: all that was heard so far. onEnd: once, with 'ready' or the name of a line in MIC, or '' when it was stopped with nothing to say.
 * @return {{stop: () => void, drop: () => void}} stop: the last words still come. drop: they do not.
 */
export function listen({ onState, onWords, onEnd }) {
  const ears = new (engine())()
  let words = ''
  let why = null
  let over = false
  let quiet = 0
  const end = (how) => {
    if (over) return
    over = true
    clearTimeout(quiet)
    clearTimeout(longest)
    onEnd(how ?? (words ? 'ready' : 'nothing'))
  }
  const stop = () => { try { ears.stop() } catch { end() } }
  const waitFor = (ms) => { clearTimeout(quiet); quiet = setTimeout(stop, ms) }
  const longest = setTimeout(stop, LONGEST)
  // One go at a time: with `continuous`, some phones hand over the same words again and again.
  ears.continuous = false
  ears.interimResults = true
  ears.maxAlternatives = 1
  ears.lang = 'en-ZA' // the nearest to a Zambian teacher's English that browsers have
  ears.onstart = () => { if (!over) { onState('listening'); waitFor(FIRST_WORD) } }
  ears.onresult = (e) => {
    if (over) return
    words = [...e.results].map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim()
    if (words) onWords(words)
    waitFor(SILENCE)
  }
  ears.onerror = (e) => { why = WHY[e.error] ?? 'failed' }
  ears.onend = () => end(why && !words ? why : why === '' ? '' : undefined)
  onState('starting')
  try { ears.start() } catch { end('failed') }
  return { stop, drop() { if (over) return; words = ''; over = true; clearTimeout(quiet); clearTimeout(longest); try { ears.abort() } catch { /* it had ended */ } } }
}
