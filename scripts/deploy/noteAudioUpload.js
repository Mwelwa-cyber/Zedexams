/**
 * noteAudioUpload — which Listen recordings the deploy must upload.
 *
 * The recordings are committed under public/notes/audio/ and served to the
 * app from the LOCKED Storage folder `note-audio/` (storage.rules), never
 * from the public site (src/features/notes/reader/noteAudioStore.js). The
 * deploy copies each committed file there when Storage does not already hold
 * the same bytes. Pure: no network, no Firebase. Tested by
 * test:note-audio-upload.
 */

export const NOTE_AUDIO_FOLDER = 'note-audio'

// The only names that may be uploaded: what readers/noteReadings.js can
// reference (letters, digits, _ . -), as an .mp3 or its .words.json.
const NAME = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:mp3|words\.json)$/

/** Is this a committed recording or timings file the deploy may upload? */
export function isNoteAudioFile(name) {
  return typeof name === 'string' && NAME.test(name) && !name.includes('..')
}

export function contentTypeFor(name) {
  return name.endsWith('.mp3') ? 'audio/mpeg' : 'application/json'
}

/**
 * @param {{ name: string, size: number, md5: string }[]} local  committed files
 *   (md5 base64, as Cloud Storage reports md5Hash)
 * @param {Map<string, { size: number, md5: string } | null>} remote  what
 *   Storage holds at note-audio/<name> (null or missing = nothing there)
 * @returns {{ upload: string[], same: string[], skipped: string[] }}
 */
export function planNoteAudioUploads(local, remote) {
  const upload = []
  const same = []
  const skipped = []
  for (const f of local || []) {
    if (!isNoteAudioFile(f?.name)) {
      if (f?.name) skipped.push(f.name)
      continue
    }
    const r = remote?.get?.(f.name) || null
    if (r && Number(r.size) === Number(f.size) && r.md5 === f.md5) same.push(f.name)
    else upload.push(f.name)
  }
  return { upload, same, skipped }
}
