// Surveys — the Firestore half of in-app surveys (decisions live in
// src/shared/utils/surveyCore.js).
//
//   surveys/{surveyId}                 { title, intro, audience, status,
//                                        questions[], createdAt, updatedAt,
//                                        createdBy }
//   surveyResponses/{surveyId}_{uid}   { surveyId, uid, role, answers{q1…},
//                                        createdAt }
//
// The response id carries the uid so one person answers a survey once, and
// so the pop-up can ask "have I answered this?" with a single get. The
// response holds the role and the answers and nothing else: no name, grade
// or email. The uid is kept only so the account purge can remove it
// (FIELD_QUERY_COLLECTIONS in functions/accountDeletion.js); the admin
// results page never shows it.

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { seenOrThrow } from '../../shared/utils/liveRead'
import { cleanAnswers, surveyResponseId, validateSurveyDraft } from '../../shared/utils/surveyCore'

export const SURVEY_RESPONSES_FETCH_LIMIT = 2000

/** Open surveys, for the pop-up. Never throws: no survey is the safe answer. */
export async function listActiveSurveys() {
  try {
    const snap = await getDocs(query(collection(db, 'surveys'), where('status', '==', 'active'), limit(20)))
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch {
    return []
  }
}

/**
 * Has this account already answered? Unknown (offline, denied) reads as
 * "answered" so a failed read never puts a survey in front of someone twice.
 */
export async function hasAnswered(surveyId, uid) {
  if (!surveyId || !uid) return true
  try {
    const snap = await getDoc(doc(db, 'surveyResponses', surveyResponseId(surveyId, uid)))
    return snap.exists()
  } catch {
    return true
  }
}

/** Save one person's answers. THROWS so the pop-up can say it did not send. */
export async function submitSurveyResponse({ survey, uid, role, answers }) {
  const clean = cleanAnswers(survey, answers)
  await setDoc(doc(db, 'surveyResponses', surveyResponseId(survey.id, uid)), {
    surveyId: survey.id,
    uid,
    role,
    answers: clean,
    createdAt: serverTimestamp(),
  })
  return clean
}

// ── Admin ──────────────────────────────────────────────────────────────────

/** Every survey, newest first. Admin only (rules). Throws. */
export async function listAllSurveys() {
  const snap = seenOrThrow(await getDocs(query(collection(db, 'surveys'), orderBy('createdAt', 'desc'), limit(100))))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** Create a survey from an admin draft. Returns { ok, errors, id }. */
export async function createSurvey(draft, { createdBy } = {}) {
  const { ok, errors, survey } = validateSurveyDraft(draft)
  if (!ok) return { ok, errors, id: null }
  const ref = await addDoc(collection(db, 'surveys'), {
    ...survey,
    status: 'active',
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { ok: true, errors: [], id: ref.id }
}

/** Open or close a survey. Closing stops the pop-up; answers are kept. */
export async function setSurveyStatus(surveyId, status) {
  await updateDoc(doc(db, 'surveys', surveyId), { status, updatedAt: serverTimestamp() })
}

/** All answers to one survey. Admin only (rules). Throws. */
export async function listSurveyResponses(surveyId) {
  const snap = seenOrThrow(await getDocs(query(
    collection(db, 'surveyResponses'),
    where('surveyId', '==', surveyId),
    limit(SURVEY_RESPONSES_FETCH_LIMIT),
  )))
  return snap.docs.map((d) => {
    const { role, answers, createdAt } = d.data()
    return { id: d.id, role: role || null, answers: answers || {}, createdAt: createdAt || null }
  })
}
