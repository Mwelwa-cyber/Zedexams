// src/features/notes/lib/saveNoteOffline.js
//
// Save one note on this device, words and pictures. Used by the reader's Save
// button, the Save button on a Notes row and Download all notes, so all three
// mean the same thing by "saved".

import { downloadForOffline } from '../../../offline/contentCache.js'
import { fetchNoteForCache } from '../hooks/useOfflineNote'
import { saveNotePictures } from './notePictures'

/**
 * Resolves once the note and all its pictures are on the device (in the Android
 * app: the note, and the pictures the installed build holds). Rejects
 * otherwise, and the note is then not marked as saved; the pictures that did
 * arrive are kept, so trying again only fetches the rest.
 */
export async function saveNoteOffline(id) {
  const note = await fetchNoteForCache(id)
  if (!note) throw new Error('Nothing to save for offline')
  const { failed, total } = await saveNotePictures(note.blocks)
  if (failed > 0) throw new Error(`${failed} of ${total} pictures could not be saved`)
  await downloadForOffline({ type: 'note', id, fetcher: async () => note })
}
