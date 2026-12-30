/**
 * Lightweight sound-effects helper for quizzes, results & study-path actions.
 *
 * Strategy:
 *   1. Try to play a short MP3/WAV from /sounds/ via HTMLAudioElement.
 *   2. If the file is missing or fails to play, fall back to a tiny
 *      Web Audio synthesised tone — so the feature works even before
 *      audio assets are added.
 *
 * Browser-autoplay rules: we never call play() without a prior user
 * gesture except inside an effect that runs after the learner has
 * already navigated to the results page (which counts as a gesture in
 * most browsers). If autoplay is blocked, the play() promise rejects
 * and we swallow it — the page keeps working.
 *
 * Mute preference is stored in localStorage (key: SFX_STORAGE_KEY).
 * Default is sound ON, but kept soft (volume ≤ 0.35).
 */

const SFX_STORAGE_KEY = 'zedexams_sfx_muted'
const SFX_BASE = '/sounds'

const FILES = {
  success: `${SFX_BASE}/result-success.mp3`,
  click:   `${SFX_BASE}/soft-click.mp3`,
  warning: `${SFX_BASE}/low-score-warning.mp3`,
}

const VOLUMES = {
  success: 0.35,
  click:   0.18,
  warning: 0.30,
}

let audioCtx = null
const audioCache = {}
const fileFailed = {}
const muteListeners = new Set()

function safeGet() {
  try { return localStorage.getItem(SFX_STORAGE_KEY) === '1' } catch { return false }
}

function safeSet(value) {
  try { localStorage.setItem(SFX_STORAGE_KEY, value ? '1' : '0') } catch {}
}

export function isMuted() {
  return safeGet()
}

export function toggleMute() {
  const next = !safeGet()
  safeSet(next)
  muteListeners.forEach(fn => { try { fn(next) } catch {} })
  return next
}

export function setMuted(value) {
  const next = Boolean(value)
  safeSet(next)
  muteListeners.forEach(fn => { try { fn(next) } catch {} })
  return next
}

export function subscribeMute(fn) {
  if (typeof fn !== 'function') return () => {}
  muteListeners.add(fn)
  return () => muteListeners.delete(fn)
}

function getCtx() {
  if (audioCtx) return audioCtx
  try {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
    if (!AC) return null
    audioCtx = new AC()
    return audioCtx
  } catch {
    return null
  }
}

function fallbackTone(kind) {
  const ctx = getCtx()
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const tones =
      kind === 'success' ? [{ f: 660, d: 90 }, { f: 880, d: 130, delay: 80 }]
      : kind === 'warning' ? [{ f: 220, d: 220, wave: 'sawtooth', vol: 0.18 }]
      : [{ f: 520, d: 50, wave: 'triangle', vol: 0.10 }]

    tones.forEach(({ f, d, delay = 0, wave = 'sine', vol }) => {
      setTimeout(() => {
        try {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = wave
          osc.frequency.setValueAtTime(f, ctx.currentTime)
          const v = vol ?? VOLUMES[kind] ?? 0.15
          gain.gain.setValueAtTime(v, ctx.currentTime)
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d / 1000)
          osc.connect(gain).connect(ctx.destination)
          osc.start()
          osc.stop(ctx.currentTime + d / 1000)
        } catch { /* swallow */ }
      }, delay)
    })
  } catch { /* swallow */ }
}

function playFile(kind) {
  if (fileFailed[kind]) {
    fallbackTone(kind)
    return
  }

  try {
    let audio = audioCache[kind]
    if (!audio) {
      audio = new Audio(FILES[kind])
      audio.preload = 'auto'
      audio.volume = VOLUMES[kind] ?? 0.25
      audio.addEventListener('error', () => {
        fileFailed[kind] = true
      }, { once: true })
      audioCache[kind] = audio
    }

    try { audio.currentTime = 0 } catch {}
    const result = audio.play()
    if (result && typeof result.then === 'function') {
      result.catch(() => {
        // Autoplay blocked or file missing — fall back to a tone.
        fileFailed[kind] = true
        fallbackTone(kind)
      })
    }
  } catch {
    fileFailed[kind] = true
    fallbackTone(kind)
  }
}

function play(kind) {
  if (safeGet()) return
  if (typeof window === 'undefined') return
  try {
    playFile(kind)
  } catch {
    // Last-resort guard: never throw to caller.
  }
}

export function playSuccess() { play('success') }
export function playClick()   { play('click') }
export function playWarning() { play('warning') }

/** Prime the audio context on first user gesture (helps iOS/Safari). */
export function primeSounds() {
  const ctx = getCtx()
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }
}

// ── Quiz answer cues ─────────────────────────────────────────────────────
//
// The right / wrong / finish sounds on the quiz screens. They are MADE here
// with the Web Audio API rather than loaded from files: nothing to download,
// so they work offline and in the Android app, and they start the instant the
// answer lands. The tunes are the ones chosen from the sample page in
// December 2026 — "Kalimba up" for right, "Kalimba down" for wrong (soft and
// kind, never a buzzer at a child) and "Finish cheer" at the end. The games
// play the same right and wrong notes (features/games/lib/gameSounds).
//
// Same mute switch as everything else in this file, so muting on the quiz
// also mutes the results page and the other way round.

/**
 * One note: `freq` Hz, starting `start` s from now, lasting `dur` s. With
 * `slideTo`, the pitch glides to that frequency over the note.
 */
function note(ctx, freq, start, dur, type = 'sine', vol = 0.25, slideTo) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const t = ctx.currentTime + start
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(vol, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

/** Note lists: [freq, start, dur, type, vol, slideTo?]. */
export const QUIZ_CUES = Object.freeze({
  // Kalimba up — two quick notes climbing. Each kalimba note is three tones:
  // the note, a very short high one for the pluck, and a soft one below.
  right: [
    [659, 0, 0.3, 'sine', 0.2], [3137, 0, 0.066, 'sine', 0.09], [494, 0, 0.24, 'sine', 0.06],
    [988, 0.1, 0.45, 'sine', 0.22], [4703, 0.1, 0.099, 'sine', 0.099], [741, 0.1, 0.36, 'sine', 0.066],
  ],
  // Kalimba down — two notes stepping down, high enough for a phone's speaker.
  wrong: [
    [587, 0, 0.3, 'sine', 0.19], [2794, 0, 0.066, 'sine', 0.086], [440, 0, 0.24, 'sine', 0.057],
    [494, 0.15, 0.45, 'sine', 0.19], [2351, 0.15, 0.099, 'sine', 0.086], [370, 0.15, 0.36, 'sine', 0.057],
  ],
  // Finish cheer — a short fanfare.
  cheer: [
    [523, 0, 0.15, 'square', 0.1], [523, 0.15, 0.15, 'square', 0.1], [523, 0.3, 0.15, 'square', 0.1],
    [659, 0.45, 0.4, 'square', 0.1], [523, 0.85, 0.2, 'square', 0.1], [659, 1.05, 0.2, 'square', 0.1],
    [784, 1.25, 0.7, 'square', 0.1],
  ],
  // The rest of the sample page, each kept quiet and short. Where each one
  // plays is set by the quiz screens:
  // Ding — one bright bell: moving on to the next question.
  ding: [[1319, 0, 0.6, 'triangle', 0.2]],
  // Sparkle — quick rising notes: every 3 right answers in a row.
  sparkle: [[1047, 0, 0.25, 'triangle', 0.15], [1319, 0.07, 0.25, 'triangle', 0.15],
    [1568, 0.14, 0.25, 'triangle', 0.15], [2093, 0.21, 0.25, 'triangle', 0.15]],
  // Winning run — a full score: seven quick notes climbing to a bright one.
  // Each note is a low tone with a short high one on top, like a marimba.
  fullmarks: [
    [262, 0, 1.1, 'sine', 0.1], [1114, 0, 0.22, 'sine', 0.035],
    [330, 0.055, 1.1, 'sine', 0.1], [1402, 0.055, 0.22, 'sine', 0.035],
    [392, 0.11, 1.1, 'sine', 0.1], [1666, 0.11, 0.22, 'sine', 0.035],
    [440, 0.165, 1.1, 'sine', 0.1], [1870, 0.165, 0.22, 'sine', 0.035],
    [494, 0.22, 1.1, 'sine', 0.1], [2100, 0.22, 0.22, 'sine', 0.035],
    [523, 0.275, 1.1, 'sine', 0.1], [2223, 0.275, 0.22, 'sine', 0.035],
    [659, 0.33, 1.3, 'sine', 0.2], [2801, 0.33, 0.26, 'sine', 0.07],
  ],
  // Kind notes — under half marks: two soft notes down, then one hopeful note
  // up. Never a buzzer or a sad trombone at a child.
  kind: [
    [659, 0, 0.6, 'sine', 0.2], [3137, 0, 0.132, 'sine', 0.09], [494, 0, 0.48, 'sine', 0.06],
    [523, 0.24, 0.6, 'sine', 0.2], [2489, 0.24, 0.132, 'sine', 0.09], [392, 0.24, 0.48, 'sine', 0.06],
    [784, 0.52, 0.8, 'sine', 0.22], [3732, 0.52, 0.176, 'sine', 0.099], [588, 0.52, 0.64, 'sine', 0.066],
  ],
  // Tap — choosing an answer where no right/wrong is shown (exams, practice
  // sets that are not marked).
  tap: [[660, 0, 0.08, 'triangle', 0.15]],
  // Tick — each of the last 5 seconds on an exam clock: a soft wooden tick.
  tick: [[950, 0, 0.05, 'sine', 0.05], [1900, 0, 0.03, 'sine', 0.02]],
  // Time up — the exam clock reaching zero: two calm notes stepping down.
  timeup: [
    [784, 0, 0.5, 'sine', 0.16], [3136, 0, 0.15, 'sine', 0.032],
    [622, 0.12, 0.6, 'sine', 0.18], [2488, 0.12, 0.18, 'sine', 0.036],
  ],
  // Slide down — moving on from a question left blank.
  slide: [[500, 0, 0.45, 'sawtooth', 0.07, 180]],
})

/** Play a note list on `ctx`, `at` seconds from now. No mute check: the caller's. */
export function playNotes(ctx, notes, at = 0) {
  notes.forEach(([f, s, d, type, vol, slideTo]) => note(ctx, f, at + s, d, type, vol, slideTo))
}

/**
 * Play a cue by name (a key of QUIZ_CUES), `delay` seconds from now. Unknown
 * names, mute and missing Web Audio are all silent no-ops.
 */
export function playCue(name, delay = 0) {
  if (safeGet()) return
  const notes = QUIZ_CUES[name]
  if (!notes) return
  const ctx = getCtx()
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    playNotes(ctx, notes, Math.max(0, Number(delay) || 0))
  } catch { /* audio is a nicety — never throw into a quiz */ }
}

export function playRight() { playCue('right') }
export function playWrong() { playCue('wrong') }
export function playCheer() { playCue('cheer') }

/** Under this many per cent a finished quiz gets the kind notes, not the cheer. */
export const FAIL_BELOW = 50

/**
 * Which cue ends a quiz: Winning run when every answer was right, Kind notes
 * under half marks, the finish cheer in between. `percent` is 0–100. Leave it
 * out (or pass null) when there is no final mark, such as an unmarked practice
 * set or a result still being marked: that is never a fail, so it cheers.
 */
export function finishCue(percent) {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'cheer'
  if (percent >= 100) return 'fullmarks'
  return percent < FAIL_BELOW ? 'kind' : 'cheer'
}

/** Play the end of a quiz (see finishCue), `delay` seconds from now. */
export function playFinish(percent, delay = 0) {
  playCue(finishCue(percent), delay)
}

/**
 * Which cue a run of right answers earns: Sparkle on every third in a row
 * (3, 6, 9 …), nothing otherwise. Pure, so the three quiz screens share it.
 */
export function streakCue(streak) {
  const n = Number(streak)
  return Number.isInteger(n) && n > 0 && n % 3 === 0 ? 'sparkle' : null
}

/** Exam clock: Tick in the last 5 seconds, Time up at zero. */
export function clockCue(secondsLeft) {
  const n = Number(secondsLeft)
  if (!Number.isFinite(n)) return null
  if (n <= 0) return 'timeup'
  if (n <= 5) return 'tick'
  return null
}

/**
 * Start the audio on the learner's next tap.
 *
 * iPhone and iPad (and Chrome's autoplay rule) only let Web Audio start
 * inside a user gesture. A quiz's first sound often lands AFTER an await —
 * the daily quiz waits for the server's verdict — by which time the gesture
 * is over. So the quiz screens call this on mount: it listens for the first
 * tap or key anywhere on the page, creates/resumes the audio there, and stops
 * listening once the audio is running. If it never starts, nothing breaks;
 * the quiz is simply quiet.
 *
 * On iPhone the ring/silent switch still silences these sounds, which is the
 * behaviour a phone in a classroom should have.
 */
let unlockInstalled = false
const UNLOCK_EVENTS = ['touchend', 'click', 'keydown']
export function unlockOnFirstTap() {
  if (unlockInstalled || typeof document === 'undefined') return
  unlockInstalled = true
  const unlock = () => {
    const ctx = getCtx()
    if (!ctx) { stop(); return }
    if (ctx.state === 'running') { stop(); return }
    ctx.resume().then(() => { if (ctx.state === 'running') stop() }).catch(() => {})
  }
  function stop() {
    UNLOCK_EVENTS.forEach((e) => document.removeEventListener(e, unlock, true))
  }
  UNLOCK_EVENTS.forEach((e) => document.addEventListener(e, unlock, true))
}
