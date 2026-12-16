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
 * ({ audio, words, voice, part, seconds }) for readings stored in
 * Firebase Storage. Its URLs are only accepted from this site or the
 * project's Storage bucket.
 *
 * Word clips are the short recordings played when a learner taps a
 * purple word (its meaning) or a tap-to-explore card (what that part
 * does). Same rule: recorded once, listed here or on the note's
 * `wordClips` field ({ [clipKey]: url }). A word with no clip plays
 * nothing.
 */
import { normalizeKeyword, plainInline } from './readerCore.js'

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
})

const STORAGE_PREFIXES = [
  'https://firebasestorage.googleapis.com/v0/b/examsprepzambia',
  'https://storage.googleapis.com/examsprepzambia',
]

/** A reading URL the player may load: a same-site path or the project's
 * own Storage bucket. */
export function isReadingUrl(url) {
  if (typeof url !== 'string' || !url) return false
  if (url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) return true
  return STORAGE_PREFIXES.some((p) => url.startsWith(p))
}

function clean(r) {
  if (!r || !isReadingUrl(r.audio) || !isReadingUrl(r.words)) return null
  return {
    voice: typeof r.voice === 'string' && r.voice.trim() ? r.voice.trim() : null,
    part: typeof r.part === 'string' && r.part.trim() ? r.part.trim() : null,
    seconds: Number.isFinite(r.seconds) && r.seconds > 0 ? Math.round(r.seconds) : null,
    audio: r.audio,
    words: r.words,
  }
}

/** The reading for a note, or null when it has none. */
export function readingForNote(note) {
  if (!note) return null
  return clean(note.reading) || clean(NOTE_READINGS[note.seedKey]) || null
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
