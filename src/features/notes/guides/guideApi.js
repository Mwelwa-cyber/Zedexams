/**
 * Loads one Teacher's Guide from the server: GET /api/teacher/books?guide=<noteKey>
 * (functions/teacherBooks/teacherBooksHandler.js), through the books' door
 * (utils/booksDoor.js). The guides are in the private bucket, never in this
 * repository or the site's files, and the server opens them to admins only.
 *
 * Kept apart from guideIndex.js, which plain-node tests and scripts import and
 * which must not load Firebase.
 */
import { auth, getAppCheckToken } from '../../../firebase/config'
import { askBooks } from '../../../utils/booksDoor'
import { guideKeyIsKnown } from './guideIndex'

/** One guide, or null when the note has none. Rejects when it cannot be fetched. */
export async function loadGuide(key) {
  if (!guideKeyIsKnown(key)) return null
  const user = auth.currentUser
  if (!user) throw new Error('signed-out')
  const [idToken, appCheck] = await Promise.all([user.getIdToken(), getAppCheckToken()])
  const headers = { Authorization: `Bearer ${idToken}` }
  if (appCheck) headers['X-Firebase-AppCheck'] = appCheck
  const res = await askBooks(new URLSearchParams({ guide: key }), { headers, cache: 'no-store' })
  if (!res.ok) {
    const said = await res.json().catch(() => ({}))
    throw new Error(said.reason || `guide ${res.status}`)
  }
  const guide = await res.json()
  return guide && guide.noteKey === key ? guide : null
}
