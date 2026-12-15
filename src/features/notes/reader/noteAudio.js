/**
 * One voice at a time in a note: the read-along and the tap-to-hear word
 * clips share the speaker. Whatever starts playing pauses whatever was
 * playing before it.
 */
let current = null

export function claimAudio(audio) {
  if (current && current !== audio) {
    try { current.pause() } catch { /* already gone */ }
  }
  current = audio
}

export function releaseAudio(audio) {
  if (current === audio) current = null
}
