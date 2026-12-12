/**
 * "Make a copy" of a saved assessment paper.
 *
 * The copy is made on the server (functions/assessmentCopy/) because it must
 * OWN its pictures: the storage-cleanup triggers delete a deleted question's
 * images, so a copy that shared the original's files would lose them when the
 * original was deleted. Resolves to the new paper's id.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const functions = getFunctions(app, 'us-central1')
const duplicateCallable = httpsCallable(functions, 'duplicateAssessment', { timeout: 125000 })

export function copyErrorMessage(error) {
  const code = String(error?.code || '')
  if (code.includes('not-found')) return 'That paper could not be found. It may have been deleted.'
  if (code.includes('permission-denied')) return 'Only teacher accounts can copy papers.'
  if (code.includes('unauthenticated')) return 'Please sign in again to copy this paper.'
  return error?.message || 'The copy could not be made. Your paper is unchanged — please try again.'
}

export async function duplicateAssessment(assessmentId) {
  try {
    const res = await duplicateCallable({ assessmentId })
    const id = res?.data?.assessmentId
    if (!id) throw new Error('The copy could not be made. Your paper is unchanged — please try again.')
    return id
  } catch (err) {
    throw new Error(copyErrorMessage(err))
  }
}
