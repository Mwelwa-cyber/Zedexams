/**
 * The Word Power words that have recordings bundled with the site.
 *
 * Each word below has two files under public/vocabulary/audio, spoken in the
 * Mahenga voice (ElevenLabs) the same way as the spelling recordings:
 *
 *   <word>.mp3           the word on its own
 *   <word>-sentence.mp3  the bank's example sentence for that word
 *
 * The files ship with the site, so a learner hears them with no Firestore
 * read and no speech call, and the Android app plays them from its own copy.
 *
 * WHY A LIST AND NOT "EVERY BANK WORD". A word added to the bank later has no
 * file until somebody records it, and a sentence edited in the bank no longer
 * matches its recording. The list makes "no recording" an empty string, and
 * the game falls back to the device voice.
 *
 * IF YOU CHANGE A SENTENCE in src/data/vocabularyBank.js, take the word off
 * this list (or record the new sentence): otherwise the learner reads one
 * sentence and hears another. scripts/test-vocabulary-recordings.mjs holds the
 * exact text that was recorded and fails when the bank no longer matches it.
 *
 * 50 words, lowercase, sorted.
 */
export const RECORDED_VOCABULARY_WORDS = new Set([
  'abundant', 'accurate', 'ancient', 'anxious', 'appreciate', 'cautious',
  'celebrate', 'cheerful', 'compare', 'conserve', 'courageous', 'curious',
  'diligent', 'drought', 'encourage', 'enormous', 'erosion', 'essential',
  'examine', 'famine', 'fertile', 'fragile', 'frequent', 'furious', 'gather',
  'generous', 'gradual', 'grateful', 'harvest', 'honest', 'hospitable', 'humble',
  'ignore', 'mature', 'migrate', 'obedient', 'obvious', 'patient', 'permanent',
  'pollution', 'predict', 'punctual', 'rapid', 'reluctant', 'rescue', 'scarce',
  'stubborn', 'temporary', 'tiny', 'vast',
])

export const VOCABULARY_AUDIO_PATH = '/vocabulary/audio/'

function currentOrigin() {
  try {
    return globalThis.location?.origin || ''
  } catch {
    return ''
  }
}

function recordedUrl(word, suffix, origin) {
  const slug = String(word || '').trim().toLowerCase()
  if (!slug || !RECORDED_VOCABULARY_WORDS.has(slug)) return ''
  const base = String(origin || '').replace(/\/+$/, '')
  // An absolute https address only: that is what the speech ladder accepts
  // (isPlayableAudioUrl), and the Android app serves the site from
  // https://localhost, so its own copy of the file qualifies.
  if (!/^https:\/\/[^/]+$/i.test(base)) return ''
  return `${base}${VOCABULARY_AUDIO_PATH}${slug}${suffix}.mp3`
}

/** The recording of the word on its own, or '' when there is none. */
export function vocabularyAudioUrl(word, { origin = currentOrigin() } = {}) {
  return recordedUrl(word, '', origin)
}

/** The recording of the word's example sentence, or '' when there is none. */
export function vocabularySentenceAudioUrl(word, { origin = currentOrigin() } = {}) {
  return recordedUrl(word, '-sentence', origin)
}
