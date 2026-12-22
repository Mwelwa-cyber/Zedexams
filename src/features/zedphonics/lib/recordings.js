/**
 * The voice slots. Every sound and word Zedphonics can say has an id
 * (`sound:t`, `sound:a:short`, `word:sat`). To give one a voice, add a
 * line here pointing at its file; no screen changes.
 *
 *   'sound:t': '/sounds/zedphonics/t.mp3',
 *
 * Until then a single letter sound stays SILENT and the screen says a recording
 * is to come. It must never fall back to the device voice: speech engines read
 * "t" as "tee" and "s" as "ess", which teaches the wrong thing.
 */
export const RECORDINGS = Object.freeze({})

export const recordingFor = (slot) => RECORDINGS[slot] || null
