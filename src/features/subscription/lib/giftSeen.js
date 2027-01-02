import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'

/**
 * The teacher has been told about every gift up to this moment. On the account,
 * so another phone does not say it again; offline it is sent later.
 */
export function saveGiftsSeen(uid, upTo) {
  return updateDoc(doc(db, 'users', uid), { teacherGiftsSeenAt: upTo })
}
