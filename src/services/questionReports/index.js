// "Report a mistake" — the Firestore half (decisions live in
// src/shared/utils/questionReportCore.js; firestore.rules enforces them).
//
//   questionReports/{uid}__{path}   one learner's report on one question
//   questionReportQuota/{uid}       { day, count } — today's reports, max 20
//
// A report and its quota bump go in ONE batch: the rules check, with
// get/getAfter, that the quota moved by exactly one in the same write.

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { seenOrThrow } from '../../shared/utils/liveRead'
import { buildReport, nextQuota, reportIdFor } from '../../shared/utils/questionReportCore'

export const QUESTION_REPORTS_FETCH_LIMIT = 500

export const REPORT_RESULT = Object.freeze({
  SENT: 'sent',
  ALREADY: 'already',
  LIMIT: 'limit',
  FAILED: 'failed',
})

/**
 * Has this learner already reported this question? Unknown (offline, denied)
 * reads as "no" — the create rule refuses a duplicate anyway, and a learner
 * who cannot reach the server is told so when they send.
 */
export async function hasReported(uid, questionPath) {
  if (!uid || !questionPath) return false
  try {
    const snap = await getDoc(doc(db, 'questionReports', reportIdFor(uid, questionPath)))
    return snap.exists()
  } catch {
    return false
  }
}

/**
 * Send one report. Resolves to a REPORT_RESULT and never rejects, so the
 * sheet decides what to say.
 */
export async function submitQuestionReport({ uid, ...fields }) {
  if (!uid || !fields.questionPath) return REPORT_RESULT.FAILED
  const reportRef = doc(db, 'questionReports', reportIdFor(uid, fields.questionPath))
  const quotaRef = doc(db, 'questionReportQuota', uid)
  try {
    const [existing, quotaSnap] = await Promise.all([getDoc(reportRef), getDoc(quotaRef)])
    if (existing.exists()) return REPORT_RESULT.ALREADY
    const quota = nextQuota(quotaSnap.exists() ? quotaSnap.data() : null, Date.now())
    if (!quota) return REPORT_RESULT.LIMIT
    const batch = writeBatch(db)
    batch.set(reportRef, { ...buildReport({ uid, ...fields }), createdAt: serverTimestamp() })
    batch.set(quotaRef, quota)
    await batch.commit()
    return REPORT_RESULT.SENT
  } catch {
    return REPORT_RESULT.FAILED
  }
}

/** The newest reports, for the admin page. Throws, so the page can say it failed. */
export async function listQuestionReports() {
  const snap = seenOrThrow(await getDocs(query(
    collection(db, 'questionReports'),
    orderBy('createdAt', 'desc'),
    limit(QUESTION_REPORTS_FETCH_LIMIT),
  )))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** The question as it is NOW, so the admin sees the live text and answer key. */
export async function loadReportedQuestion(questionPath) {
  if (!questionPath) return null
  try {
    const snap = await getDoc(doc(db, ...String(questionPath).split('/')))
    return snap.exists() ? { id: snap.id, ...snap.data() } : null
  } catch {
    return null
  }
}

/** Mark every report on one question fixed, dismissed or open again. */
export async function setReportsStatus(reportIds, status, adminUid) {
  const batch = writeBatch(db)
  for (const id of reportIds) {
    batch.update(doc(db, 'questionReports', id), {
      status,
      resolvedAt: status === 'open' ? null : serverTimestamp(),
      resolvedBy: adminUid,
    })
  }
  await batch.commit()
}
