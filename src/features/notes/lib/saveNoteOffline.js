// src/features/notes/lib/saveNoteOffline.js
//
// Save one note on this device: words, pictures and its quiz. Used by the reader's Save
// button, the Save button on a Notes row and Download all notes, so all three
// mean the same thing by "saved".

import { downloadForOffline } from '../../../offline/contentCache.js'
import { fetchNoteForCache } from '../hooks/useOfflineNote'
import { saveNotePictures } from './notePictures'
import { endQuizOf } from './readingResume'

/**
 * Reading the note's quiz once puts it on the device, so it opens there later.
 * Who may take it is decided when it opens, as always. A note without its quiz
 * is still worth keeping, so a failure here stops nothing.
 */
async function keepQuiz(blocks) {
  const quizId = endQuizOf(blocks)?.quizId
  if (!quizId) return
  await Promise.all([
    import('../../../hooks/firestore/learnerData').then((m) => m.getQuizById(quizId)),
    import('../../../hooks/firestore/authoringData').then((m) => m.getQuestions(quizId)),
  ]).catch(() => {})
}

/**
 * Resolves once the note and all its pictures are on the device. Rejects
 * otherwise, and the note is then not marked as saved; the pictures that did
 * arrive are kept, so trying again only fetches the rest.
 */
export async function saveNoteOffline(id) {
  const note = await fetchNoteForCache(id)
  if (!note) throw new Error('Nothing to save for offline')
  const { failed, total, full } = await saveNotePictures(note.blocks)
  if (failed > 0) {
    const err = new Error(`${failed} of ${total} pictures could not be saved`)
    if (full) err.name = 'QuotaExceededError'
    throw err
  }
  await keepQuiz(note.blocks)
  await downloadForOffline({ type: 'note', id, fetcher: async () => note })
}
