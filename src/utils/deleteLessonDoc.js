// Deletes one document from `lessons` (a note or a slide lesson).
//
// A built-in note carries the `seedKey` it was imported by. The notes import
// runs by itself and makes any built-in note it cannot find, so a deleted one
// used to come back. Its key is remembered in the same write as the delete, and
// the import skips a remembered key (features/notes/lib/seedImport.js).
//
// One helper because two layers delete these documents: Notes Studio
// (features/notes/lib/firestore.js) and the lesson lists (hooks/firestore).

import { arrayUnion, doc, getDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase/config'

export async function deleteLessonDoc(id) {
  const ref = doc(db, 'lessons', id)
  const snap = await getDoc(ref)
  const seedKey = snap.exists() ? snap.data().seedKey : null
  const batch = writeBatch(db)
  batch.delete(ref)
  if (seedKey) batch.set(doc(db, 'settings', 'notesSeedSync'), { deletedSeedKeys: arrayUnion(seedKey) }, { merge: true })
  await batch.commit()
}
