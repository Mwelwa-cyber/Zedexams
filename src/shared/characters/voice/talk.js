/**
 * The friends' voices, and the mouth that goes with every word.
 *
 * A recorded line plays its recording (services/friendVoices.js) and the lips follow
 * the mouth that was measured with it. A line without one, or whose recording
 * could not be fetched, is read by the device's own voice: it tells us when a
 * sentence starts, on many phones also when each word does, and the mouth is
 * set to that. With the sound off, or on a device with no voice, the lips
 * still move for a moment while the words stand on the screen.
 */
import { isMuted } from '../../../utils/soundEffects.js'
import { deviceVoiceUsable } from '../../../utils/deviceVoice.js'
import { recordingsOf, sentencesOf } from './linesCore.js'
import { mouthsOf, SHAPES } from './mouths.js'

const BREAK = 0.32 // between two sentences, when nobody is speaking aloud
const MOMENT = 2.6 // how long the lips move for a line that makes no sound
const LATE = 1600 // a device voice that has not started by now is not coming
const PATIENCE = 4000 // how long a line waits for its recording on a slow network
const SLOW = 1500 // from here on somebody who waits for a recording is told why
// A hundredth of a second of nothing. A phone lets an <audio> play later only when a tap has started it,
// and a recording that is still on its way comes too late for the tap that asked for it.
const NOTHING = `data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACA${'gICA'.repeat(26)}gA==`
const STUCK = 6000 // a recording that has not started playing by now is not going to
const TONES = { blop: { pitch: 1.15, rate: 0.95 }, puff: { pitch: 0.85, rate: 0.88 }, zing: { pitch: 1.4, rate: 1 } }
const ODD = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i

const clock = () => performance.now() / 1000
const engine = () => (deviceVoiceUsable() ? window.speechSynthesis : null)

function deviceVoice() {
  const score = (v) => (/^en[-_](GB|ZA)/i.test(v.lang) ? 3 : /^en[-_](US|AU|IE)/i.test(v.lang) ? 2 : 1) + (/natural|enhanced|premium|google|siri/i.test(v.name) ? 3 : 0) + (v.default ? 1 : 0)
  return engine().getVoices().filter((v) => /^en/i.test(v.lang) && !ODD.test(v.name)).sort((a, b) => score(b) - score(a))[0] ?? null
}

/**
 * @param {{find: Function, coming?: () => boolean}} voices  the recordings. coming: the list of them is still on its way
 * @param {{noVoice?: Function, blocked?: Function, muted?: () => boolean, patience?: number, late?: Function, heard?: Function, unheard?: Function}} tell
 *   muted: whether the sound is off; learners have one switch for all sounds, Puff's guide for teachers has its own.
 *   noVoice: a line has no recording here and the device cannot say it either. Never while its recording may still come.
 *     Once; with `heard`, each time until something is heard.
 *   blocked: when the browser wants a tap before it makes a sound.
 *   patience: how long a line waits for its recording before the device reads it, in milliseconds.
 *   late: a line has waited for a while. heard: a line is heard now. unheard: a line will not be, so that it has to be read.
 */
export function createTalk(voices, { noVoice = () => {}, blocked = () => {}, muted = isMuted, patience = PATIENCE, late = () => {}, heard = null, unheard = () => {} } = {}) {
  let line = null // what is being said, or null
  let speaker = null // who spoke last: only that friend's lips move
  let pace = 1 // how much slower this device speaks than we think
  let told = false
  let player = null // one for all recordings: a phone lets it go on once a tap has started it

  let started = false // whether a tap has started the player

  function cannotSpeak(coming) {
    unheard()
    if (coming?.() || (told && !heard)) return
    told = true
    noVoice()
  }

  function hush() {
    const was = line
    line = null
    clearTimeout(was?.timer)
    was?.clip?.pause()
    if (was?.aloud) try { engine()?.cancel() } catch { /* nothing to stop */ }
  }

  function quietly(mine) {
    mine.aloud = false
    mine.silent = true
    mine.part = 0
    mine.began = clock()
    mine.until = mine.began + MOMENT
  }

  /* ── The recordings ──────────────────────────────────────────── */

  /** While the tap is still counted, so that the recording may play when it comes. */
  function startPlayer() {
    if (started) return
    player.onended = player.onerror = player.onplaying = null
    player.src = NOTHING
    player.play()?.then?.(() => { started = true }, () => { /* there was no tap: `blocked` tells when the recording is here */ })
  }

  function playLine(who, words, wait, recorded) {
    player ??= new window.Audio()
    const lookUp = () => recordingsOf(voices.find, who, sentencesOf(words))
    const mine = { who, clip: player, mouth: '', list: lookUp(), n: 0, asked: false, late: false }
    line = mine
    const isMine = () => line === mine
    const after = (ms, what) => { clearTimeout(mine.timer); mine.timer = setTimeout(what, ms) }
    const next = (n, asked = clock()) => {
      if (!isMine()) return
      const list = mine.list ??= lookUp()
      if (n === list?.length) { line = null; return }
      mine.n = n
      const said = list?.[n].line
      const rest = list ? list.slice(n).map((c) => c.words).join(' ') : words
      const coming = () => Boolean(said ? said.coming : voices.coming?.())
      const instead = () => {
        if (!isMine()) return
        if (recorded) { quietLine(who, rest); cannotSpeak(coming) } else byDevice(who, rest, 0, coming)
      }
      const url = said?.url()
      if (!url) {
        const waited = (clock() - asked) * 1000
        if (!coming() || waited >= patience) { instead(); return }
        if (!mine.asked) { mine.asked = true; startPlayer() }
        if (waited > SLOW && !mine.late) { mine.late = true; late() }
        after(120, () => next(n, asked))
        return
      }
      mine.mouth = said.mouth
      player.onended = () => { if (isMine()) { mine.mouth = ''; if (n + 1 === mine.list.length) { clearTimeout(mine.timer); line = null } else after(130, () => next(n + 1)) } }
      player.onerror = instead
      player.onplaying = () => { if (isMine()) { clearTimeout(mine.timer); started = true; heard?.() } }
      player.src = url
      after(STUCK, instead)
      player.play()?.catch?.((e) => {
        if (!isMine() || e.name === 'AbortError') return
        if (e.name !== 'NotAllowedError') { instead(); return }
        clearTimeout(mine.timer)
        quietLine(who, rest)
        unheard()
        blocked()
      })
    }
    if (!wait) { next(0); return }
    if (!mine.list?.[0].line.url()) { mine.asked = true; startPlayer() }
    after(wait, () => next(0))
  }

  /* ── The device's own voice ──────────────────────────────────── */

  const partsOf = (words) => sentencesOf(words).map((text) => ({ text, ...mouthsOf(text) })).filter((p) => p.marks.length)
  function newLine(who, words) {
    hush()
    line = { who, parts: partsOf(words), part: 0, began: null, aloud: false, silent: false }
    return line
  }
  const quietLine = (who, words) => quietly(newLine(who, words))

  function byDevice(who, words, wait = 0, coming = null) {
    const busy = line?.aloud
    const mine = newLine(who, words)
    const voice = engine()
    if (!voice) { quietly(mine); cannotSpeak(coming); return }
    mine.aloud = true
    const start = () => {
      if (line !== mine) return
      const chosen = deviceVoice()
      // Kept in the line: some browsers forget an utterance nobody holds, and never say that it ended.
      mine.said = mine.parts.map((part, i) => {
        const u = new window.SpeechSynthesisUtterance(part.text)
        if (chosen) u.voice = chosen
        u.lang = chosen?.lang ?? 'en-GB'
        Object.assign(u, TONES[who])
        const isMine = () => line === mine
        u.onstart = () => { if (isMine()) { clearTimeout(mine.timer); mine.silent = false; mine.part = i; mine.began = clock(); mine.heard = false; heard?.() } }
        u.onboundary = (e) => {
          if (!isMine() || (e.name && e.name !== 'word')) return
          const word = part.words.filter(([place]) => place <= e.charIndex).pop()
          if (!word) return
          mine.heard ||= e.charIndex > 0
          mine.began = clock() - word[1] * pace
        }
        u.onend = () => {
          if (!isMine()) return
          if (!mine.heard && !mine.silent && mine.began && part.length > 0.8) pace = Math.min(1.7, Math.max(0.6, pace * 0.4 + ((clock() - mine.began) / part.length) * 0.6))
          mine.began = null
          if (i === mine.parts.length - 1) line = null
        }
        u.onerror = (e) => {
          if (!isMine() || e.error === 'canceled' || e.error === 'interrupted') return
          quietly(mine)
          if (e.error === 'not-allowed') { unheard(); blocked() } else cannotSpeak(coming)
        }
        return u
      })
      mine.timer = setTimeout(() => { if (line === mine && !mine.began) { quietly(mine); cannotSpeak(coming) } }, LATE)
      try { mine.said.forEach((u) => voice.speak(u)) } catch { quietly(mine); cannotSpeak(coming) }
    }
    // Straight from the tap where we can: a phone may not speak otherwise.
    if (wait || busy) mine.timer = setTimeout(start, Math.max(wait, busy ? 60 : 0))
    else start()
  }

  const isRecorded = (who, words) => Boolean(recordingsOf(voices.find, who, sentencesOf(words)))
  /**
   * The friend says it. `wait` leaves room for the answer sound first, in milliseconds.
   * `recorded`: in its own voice or not at all, never in the device's.
   */
  function speak(who, words, wait = 0, { recorded = false } = {}) {
    hush()
    if (!partsOf(words).length) return
    speaker = who
    if (muted()) { quietLine(who, words); return }
    if (isRecorded(who, words) || (!recorded && voices.coming?.())) playLine(who, words, wait, recorded)
    else if (recorded) quietLine(who, words)
    else byDevice(who, words, wait)
  }

  /* ── The mouth, picture by picture ───────────────────────────── */

  const now = { share: 0, wide: 0.96, open: 0, beat: 0, at: 0, blinkAt: 0 }
  const follow = (from, to, dt, slow) => from + (to - from) * (1 - Math.exp(-dt / slow))

  function wanted(time) {
    if (!line) return null
    if (line.clip) {
      const k = Math.floor(line.clip.currentTime * 25) * 2
      if (!line.clip.currentTime || k + 1 >= line.mouth.length) return SHAPES.rest
      return [0.4 + ((line.mouth.charCodeAt(k) - 97) / 25) * 0.8, (line.mouth.charCodeAt(k + 1) - 97) / 25]
    }
    if (line.began === null) return SHAPES.rest
    let t = (time - line.began) / (line.silent ? 1 : pace)
    let part = line.parts[line.part]
    if (line.silent) {
      while (t > part.length + BREAK && line.part < line.parts.length - 1) { t -= part.length + BREAK; line.began += part.length + BREAK; part = line.parts[++line.part] }
      if ((t > part.length + 0.05 && line.part === line.parts.length - 1) || time > line.until) { line = null; return null }
      if (t > part.length) return SHAPES.rest
    } else if (t > part.length) {
      // The voice is still going: carry on with the last word's shapes until it ends.
      const tail = Math.min(0.7, part.length)
      t = part.length - tail + ((t - part.length) % tail)
    }
    let k = 0
    while (k < part.marks.length - 1 && part.marks[k + 1][0] <= t) k++
    return part.marks[k].slice(1)
  }

  /**
   * How the speaking friend's face is at this moment, or null when it is not talking:
   *   share  how much of its own mouth is replaced, 0 to 1
   *   wide, open  the mouth
   *   nod, lean, brow, feeler  small movements of the body that go with the words
   *   blink  true while the eyes are shut
   */
  function mouth() {
    const time = clock()
    const dt = Math.min(0.1, Math.max(0.001, time - now.at))
    const paused = time - now.at > 0.5
    now.at = time
    const to = wanted(time)
    if (paused) { now.share = 0; now.open = 0; now.blinkAt = time + 1.4 }
    now.share = follow(now.share, to ? 1 : 0, dt, to ? 0.05 : 0.09)
    if (!to && now.share < 0.02) { now.share = 0; now.open = 0; now.beat = 0; return null }
    const [wide, open] = to ?? SHAPES.rest
    now.wide = follow(now.wide, wide, dt, 0.035)
    now.open = follow(now.open, open, dt, open < 0.05 ? 0.02 : 0.034)
    now.beat = follow(now.beat, open, dt, 0.13)
    if (time > now.blinkAt + 0.13) now.blinkAt = time + 2.2 + Math.random() * 1.8
    const s = now.share
    return {
      share: s, wide: now.wide, open: now.open,
      nod: s * (now.beat - 0.3), lean: s * Math.sin(time * 2.1), brow: s * now.beat, feeler: s * Math.sin(time * 4.3),
      blink: time > now.blinkAt,
    }
  }

  return {
    speak,
    hush,
    isRecorded,
    /** Called from a tap, for a recording that comes later than the tap does. */
    ready() {
      if (muted() || line) return
      player ??= new window.Audio()
      startPlayer()
    },
    /** True until the line has ended. A silent one ends by the clock, whether or not a face is asking. */
    isTalking() {
      if (line?.silent) wanted(clock())
      return Boolean(line)
    },
    /** How much of the line has been said, from 0 to 1. Null when it is not said aloud. */
    said() {
      if (!line || line.silent) return null
      const long = (all) => all.reduce((n, p) => n + (p.words.length ?? 0), 0)
      if (line.clip) {
        const { list, n } = line
        if (!list) return 0
        const part = line.mouth ? Math.min(1, (line.clip.currentTime * 50) / line.mouth.length) : 0
        return (long(list.slice(0, n)) + part * list[n].words.length) / long(list)
      }
      const time = (all) => all.reduce((n, p) => n + p.length, 0)
      const part = line.parts[line.part]
      const t = line.began === null ? 0 : Math.min(part.length, (clock() - line.began) / pace)
      return (time(line.parts.slice(0, line.part)) + t) / time(line.parts)
    },
    /** The mouth of one friend: null while another one speaks. */
    mouthOf: (who) => () => (who === speaker ? mouth() : null),
    destroy() { hush(); player?.removeAttribute('src') },
  }
}
