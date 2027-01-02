import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'

/**
 * Gives a teacher extra papers. Only the server can: it checks who is asking,
 * keeps the count and writes the activity log. `giftId` is made once for each
 * time the window is opened, so a second press cannot give twice.
 *
 * @returns {Promise<{given: boolean, left: number, gifts: object}>}
 */
export async function giveTeacherGift({ uid, tool, count, giftId }) {
  const call = httpsCallable(getFunctions(app, regionFor('adminGiveTeacherGift')), 'adminGiveTeacherGift')
  return (await call({ uid, tool, count, giftId })).data
}
