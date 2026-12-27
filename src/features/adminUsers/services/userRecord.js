// Firestore reads for the admin "Account record" card (decisions live in
// ../lib/userRecordCore.js). Admin reads only; both paths are admin-readable
// in firestore.rules:
//   payments          userId == uid   (index: userId ASC, createdAt DESC)
//                     beneficiaryUid == uid  (single-field, sorted here)
//   usageMeters/{uid}/periods/{yyyymm}, or /starter on the Free starter
// Each source loads on its own, so one failing marks only its own section.

import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { usagePeriod } from '../lib/userRecordCore'

export const PAYMENT_FETCH_LIMIT = 50

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))

export async function loadUserPayments(uid) {
  const [byUser, forUser] = await Promise.all([
    getDocs(query(collection(db, 'payments'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(PAYMENT_FETCH_LIMIT))),
    getDocs(query(collection(db, 'payments'), where('beneficiaryUid', '==', uid), limit(PAYMENT_FETCH_LIMIT))),
  ])
  return { byUser: rows(byUser), forUser: rows(forUser) }
}

/** This month's counters, or the starter's own while the teacher is on it. */
export async function loadUsage(uid, profile, now = new Date()) {
  const snap = await getDoc(doc(db, 'usageMeters', uid, 'periods', usagePeriod(now, profile)))
  return snap.exists() ? snap.data() : null
}
