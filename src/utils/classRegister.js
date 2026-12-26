/**
 * classRegister — Firestore data access for the teacher Class Register
 * (classRegisters/{classId}).
 *
 * A register is one official class, wholly owned by the teacher: a roster
 * subcollection of learners (classRoster.js) plus marking records. Roster
 * entries are names the teacher typed, pasted or uploaded — no learner
 * account is involved, and none can be linked to one. Writes are direct and
 * gated by Firestore rules on teacherUid == request.auth.uid — except the
 * permanent delete, which runs server-side (deleteClassRegister) so the
 * attendance subcollections go with the class.
 *
 * Validation goes through src/shared/schemas/classRegister.js so a bad payload is
 * caught client-side with a named error rather than an opaque rule rejection.
 */

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../firebase/config'
import { getDocsPreferCache } from '../hooks/firestore/fastRead.js'
import { capture } from './analytics'
import { seenOrThrow } from '../shared/utils/liveRead.js'
import {
  classRegisterWriteSchema,
  classRegisterUpdateSchema,
  coerceClassRegister,
} from '../shared/schemas/classRegister'

const COLLECTION = 'classRegisters'

const deleteClassRegisterCallable = httpsCallable(
  getFunctions(app, 'us-central1'), 'deleteClassRegister', { timeout: 120_000 },
)

/**
 * How long the Class List waits on the server before showing the copy of the
 * list this device already has. See getDocsPreferCache (fastRead.js).
 */
export const CLASS_LIST_CACHE_WAIT_MS = 1500

/**
 * List the registers a teacher owns (active by default, newest first).
 *
 * `preferCache` is for the read-only Class List only: when the server has not
 * answered within `CLASS_LIST_CACHE_WAIT_MS` and this device already holds the
 * list, the cached list is returned instead of waiting. A plain getDocs waits
 * for the server whenever the SDK thinks it is online, and on a stalled
 * connection it only falls back to the cache after Firestore's own 10-second
 * watchdog — which is the ten seconds of skeleton bars a teacher saw. Editors
 * and anything that writes back must keep the default (server first).
 */
export async function listTeacherRegisters(teacherUid, { status = 'active', limit = 100, preferCache = false } = {}) {
  const filters = [where('teacherUid', '==', teacherUid)]
  if (status) filters.push(where('status', '==', status))
  const q = query(
    collection(db, COLLECTION),
    ...filters,
    orderBy('updatedAt', 'desc'),
    fsLimit(limit),
  )
  const snap = preferCache
    ? await getDocsPreferCache(q, { waitMs: CLASS_LIST_CACHE_WAIT_MS })
    : await getDocs(q)
  // Nothing on this phone is not "no classes": throw, so the page says it could not look.
  return seenOrThrow(snap).docs.map((d) => ({ id: d.id, ...coerceClassRegister(d.data()) }))
}

/**
 * One class, from the server.
 *
 * `onSaved` is for the page that SHOWS a class: when the server has not
 * answered within `CLASS_LIST_CACHE_WAIT_MS` it is handed the copy saved on
 * this device, and the promise still brings the server's answer when it comes.
 * The class editor must not pass it: it writes the whole form back.
 */
export async function getRegister(classId, { onSaved = null } = {}) {
  const ref = doc(db, COLLECTION, classId)
  const read = (snap) => (snap.exists() ? { id: snap.id, ...coerceClassRegister(snap.data()) } : null)
  let answered = false
  const timer = onSaved && setTimeout(() => {
    getDocFromCache(ref)
      .then((snap) => { if (!answered && snap.exists()) onSaved(read(snap)) })
      .catch(() => {}) // not saved on this device: keep waiting for the server
  }, CLASS_LIST_CACHE_WAIT_MS)
  try {
    return read(await getDoc(ref))
  } finally {
    answered = true
    if (timer) clearTimeout(timer)
  }
}

/**
 * Create a class register. The teacherUid + status:'active' + learnerCount:0
 * are stamped here; the schema validates the rest before the write.
 */
export async function createRegister({ teacherUid, fields }) {
  const payload = classRegisterWriteSchema.parse({
    className: fields.className,
    grade: fields.grade,
    stream: fields.stream ?? null,
    // Deprecated on the class (§13, §7) — a new class writes neither, and the
    // empty/null default is what the schema already expects. Passed through
    // only so an EDIT of an older class can hand back the value it arrived
    // with instead of dropping it. See ClassRegisterEditor.
    term: fields.term ?? '',
    year: fields.year,
    school: fields.school ?? null,
    classTeacherName: fields.classTeacherName ?? null,
    classTeacherUid: fields.classTeacherUid ?? null,
    subject: fields.subject ?? null,
    curriculum: fields.curriculum ?? null,
    teacherUid,
    status: fields.status === 'archived' ? 'archived' : 'active',
    learnerCount: 0,
  })
  const now = serverTimestamp()
  const ref = await addDoc(collection(db, COLLECTION), {
    ...payload,
    createdAt: now,
    updatedAt: now,
  })
  // Structural analytics only — never the class name or school.
  capture('class_register_created', {
    grade: payload.grade,
    subject: payload.subject ?? null,
    hasSchool: Boolean(payload.school),
  })
  return ref.id
}

export async function updateRegister(classId, fields) {
  const patch = classRegisterUpdateSchema.parse(fields)
  await updateDoc(doc(db, COLLECTION, classId), {
    ...patch,
    updatedAt: serverTimestamp(),
  })
}

/** Soft-delete — the doc + roster + records are preserved for history. */
export async function archiveRegister(classId) {
  await updateRegister(classId, { status: 'archived' })
}

export async function unarchiveRegister(classId) {
  await updateRegister(classId, { status: 'active' })
}

// Messages for the deleteClassRegister callable's details.code (the server
// decides; see functions/attendance/deleteClassRegisterCore.js).
const DELETE_ERROR_MESSAGES = {
  ATTENDANCE_LOCKED: 'This class has a locked attendance register, so it can\u2019t be deleted. You can archive it instead.',
  NOT_CLASS_OWNER: 'Only the teacher who created this class can delete it.',
  CLASS_NOT_FOUND: 'This class no longer exists.',
}

/** A teacher-facing message for a failed deleteRegister call. */
export function deleteRegisterErrorMessage(err) {
  const code = err?.details?.code
  return DELETE_ERROR_MESSAGES[code] || 'Could not delete this class. Please try again.'
}

/**
 * Permanently delete a class the caller owns — the register doc AND its
 * roster, marking records and attendance. Goes through the
 * deleteClassRegister callable: rules deny clients the attendance deletes,
 * and a client deleteDoc would leave every subcollection behind.
 */
export async function deleteRegister(classId) {
  await deleteClassRegisterCallable({ classId })
  capture('class_register_deleted', {})
}
