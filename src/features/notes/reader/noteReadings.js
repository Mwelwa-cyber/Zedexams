/**
 * Note readings — which notes have a recorded "Listen" reading.
 *
 * A reading is made ONCE per note (ElevenLabs credits are spent at
 * recording time, never per learner) and shipped as two files: the
 * audio and its word timings. Shipped readings are listed here, keyed by
 * the learner note's `seedKey` — the same key the Teacher's Guides use —
 * so a reading shows on the published note without a re-import.
 *
 * A note document may also carry its own `reading` field
 * ({ audio, words, voice, part, seconds }). Its URLs are only accepted
 * from this site or the project's Storage bucket.
 *
 * Why a shipped reading is ALSO written onto the note (2026-12): the
 * Android app carries its own copy of this list and of public/notes/audio,
 * so a reading recorded after an app build was missing from that app until
 * the next Play release. The Grade-7 import now stores each shipped
 * reading on its note as full site addresses (webReadingFor), and the app
 * plays those from zedexams.com. A reading the app already carries is
 * still played from its own copy, so it keeps working offline.
 *
 * Word clips are the short recordings played when a learner taps a
 * purple word (its meaning) or a tap-to-explore card (what that part
 * does). Same rule: recorded once, listed here or on the note's
 * `wordClips` field ({ [clipKey]: url }). A word with no clip plays
 * nothing.
 */
import { normalizeKeyword, plainInline } from './readerCore.js'
import { bundledNotePath } from '../lib/noteImageCore.js'

export const NOTE_READINGS = Object.freeze({
  // 1.1 The Digestive System, read whole in Chinasa's voice: the opening,
  // every organ card, helper organs, the journey of food and the two-jobs
  // tip (it stops before the labelling activity and the checks).
  g7sci_n_1_1: Object.freeze({
    voice: 'Chinasa',
    part: 'the whole note',
    seconds: 174,
    audio: '/notes/audio/g7sci_n_1_1-chinasa.mp3',
    words: '/notes/audio/g7sci_n_1_1-chinasa.words.json',
  }),
  // 4.1 The Flower, read in Mahenga's own (cloned) voice: from the opening
  // to the end of the "take a flower apart" activity (it stops before
  // Words to know and the checks).
  g7sci_n_4_1: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 696,
    audio: '/notes/audio/g7sci_n_4_1-mahenga.mp3',
    words: '/notes/audio/g7sci_n_4_1-mahenga.words.json',
  }),
  // 2.1 Diseases, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_2_1: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 603,
    audio: '/notes/audio/g7sci_n_2_1-mahenga.mp3',
    words: '/notes/audio/g7sci_n_2_1-mahenga.words.json',
  }),
  // 2.2 Fruits, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_2_2: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 540,
    audio: '/notes/audio/g7sci_n_2_2-mahenga.mp3',
    words: '/notes/audio/g7sci_n_2_2-mahenga.words.json',
  }),
  // 3.1 Separating Substances, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_3_1: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 465,
    audio: '/notes/audio/g7sci_n_3_1-mahenga.mp3',
    words: '/notes/audio/g7sci_n_3_1-mahenga.words.json',
  }),
  // 3.2 Water Supply Systems, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_3_2: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 419,
    audio: '/notes/audio/g7sci_n_3_2-mahenga.mp3',
    words: '/notes/audio/g7sci_n_3_2-mahenga.words.json',
  }),
  // 4.2 Pollination and Fertilisation, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_4_2: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 663,
    audio: '/notes/audio/g7sci_n_4_2-mahenga.mp3',
    words: '/notes/audio/g7sci_n_4_2-mahenga.words.json',
  }),
  // 4.3 Fruits and Seeds, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_4_3: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 700,
    audio: '/notes/audio/g7sci_n_4_3-mahenga.mp3',
    words: '/notes/audio/g7sci_n_4_3-mahenga.words.json',
  }),
  // 4.4 Seed Dispersal, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_4_4: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 638,
    audio: '/notes/audio/g7sci_n_4_4-mahenga.mp3',
    words: '/notes/audio/g7sci_n_4_4-mahenga.words.json',
  }),
  // 4.5 Propagation, read in Mahenga's voice from the opening to just before Words
  // to know.
  g7sci_n_4_5: Object.freeze({
    voice: 'Mahenga',
    part: 'the whole note',
    seconds: 787,
    audio: '/notes/audio/g7sci_n_4_5-mahenga.mp3',
    words: '/notes/audio/g7sci_n_4_5-mahenga.words.json',
  }),
})

const STORAGE_PREFIXES = [
  'https://firebasestorage.googleapis.com/v0/b/examsprepzambia',
  'https://storage.googleapis.com/examsprepzambia',
]

function sitePath(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')
}

/** A reading URL the player may load: a same-site path, the project's
 * own Storage bucket, or (with `origin`) a committed /notes/ file on the
 * live site. */
export function isReadingUrl(url, origin) {
  if (typeof url !== 'string' || !url) return false
  if (sitePath(url)) return true
  if (STORAGE_PREFIXES.some((p) => url.startsWith(p))) return true
  const path = origin ? bundledNotePath(url, origin) : null
  return Boolean(path && sitePath(path))
}

function clean(r, origin) {
  if (!r || !isReadingUrl(r.audio, origin) || !isReadingUrl(r.words, origin)) return null
  return {
    voice: typeof r.voice === 'string' && r.voice.trim() ? r.voice.trim() : null,
    part: typeof r.part === 'string' && r.part.trim() ? r.part.trim() : null,
    seconds: Number.isFinite(r.seconds) && r.seconds > 0 ? Math.round(r.seconds) : null,
    audio: r.audio,
    words: r.words,
  }
}

function siteBase(origin) {
  return typeof origin === 'string' && /^https:\/\/[^/]+$/i.test(origin.replace(/\/+$/, ''))
    ? origin.replace(/\/+$/, '')
    : null
}

/** Where to load a committed /notes/ file from: the website uses its own
 * path; the app uses the live site (its copy may predate the file). */
function placeUrl(url, { native, origin }) {
  const path = origin ? bundledNotePath(url, origin) : null
  if (!path) return url
  const base = siteBase(origin)
  return native && base ? `${base}${path}` : path
}

/**
 * The reading for a note, or null when it has none.
 *   options.native  true inside the Android app
 *   options.origin  the live site ("https://zedexams.com"), which lets a
 *                   note carry its reading as full site addresses
 */
export function readingForNote(note, { native = false, origin } = {}) {
  if (!note) return null
  const shipped = clean(NOTE_READINGS[note.seedKey])
  const own = clean(note.reading, origin)
  if (own) {
    // The import's site copy of a reading this build already carries:
    // play the build's own file (no download, works offline).
    const ownPath = origin ? bundledNotePath(own.audio, origin) : null
    if (shipped && ownPath && ownPath === shipped.audio) return shipped
    return { ...own, audio: placeUrl(own.audio, { native, origin }), words: placeUrl(own.words, { native, origin }) }
  }
  return shipped || null
}

/**
 * The shipped reading for `seedKey` with full site addresses, as the
 * Grade-7 import stores it on the note. Null when the note has none.
 */
export function webReadingFor(seedKey, origin) {
  const r = clean(NOTE_READINGS[seedKey])
  const base = siteBase(origin)
  if (!r || !base) return null
  const full = (u) => (sitePath(u) ? `${base}${u}` : u)
  const out = { audio: full(r.audio), words: full(r.words) }
  if (r.voice) out.voice = r.voice
  if (r.part) out.part = r.part
  if (r.seconds) out.seconds = r.seconds
  return out
}

/** "1 min", "3 min" — rounded up, never "0 min". */
export function readingLength(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  return `${Math.max(1, Math.round(seconds / 60))} min`
}

// Word clips per note, keyed by seedKey, then clipKey → audio URL.
// None are recorded yet.
export const NOTE_WORD_CLIPS = Object.freeze({})

/** The key a clip is stored under: "word:digestion", "tap:mouth". */
export function clipKey(kind, raw) {
  const k = normalizeKeyword(raw)
  return k ? `${kind}:${k}` : ''
}

/** The recorded clip for a tapped word or card, or null. */
export function wordClipFor(note, key) {
  if (!note || !key) return null
  const own = note.wordClips && typeof note.wordClips === 'object' ? note.wordClips[key] : null
  if (isReadingUrl(own)) return own
  const shipped = NOTE_WORD_CLIPS[note.seedKey]?.[key]
  return isReadingUrl(shipped) ? shipped : null
}

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu

function speakable(text) {
  return plainInline(String(text ?? '')).replace(EMOJI, '').replace(/\s+/g, ' ').trim()
}

function sentence(text) {
  const t = speakable(text)
  return t && !/[.!?]$/.test(t) ? `${t}.` : t
}

/**
 * What each clip of a note would say: a purple word's name, meaning and
 * how it is used; a tap-to-explore card's name and what it does. This is
 * the script a recording is made from, and its length is what the
 * recording costs.
 */
export function wordClipScripts(blocks) {
  const out = []
  const seen = new Set()
  const add = (key, parts) => {
    const text = parts.map(sentence).filter(Boolean).join(' ')
    if (!key || !text || seen.has(key)) return
    seen.add(key)
    out.push({ key, text })
  }
  for (const b of blocks || []) {
    if (b?.type === 'glossary') {
      for (const e of b.entries || []) {
        if (e?.word) add(clipKey('word', e.word), [e.word, e.meaning, e.how])
      }
    }
    if (b?.type === 'tapexplore') {
      for (const it of b.items || []) {
        if (it?.name || it?.key) add(clipKey('tap', it.key || it.name), [it.name, it.role])
      }
    }
  }
  return out
}
