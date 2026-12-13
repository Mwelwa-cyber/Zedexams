// Teacher activity — the Firestore half of the admin "Activity" card
// (decisions live in ../lib/teacherActivityCore.js). Admin reads only; every
// path here is admin-readable in firestore.rules:
//   aiGenerations        ownerUid == uid  (index: ownerUid ASC, createdAt DESC)
//   users/{uid}/loginSessions            (owner or admin)
//   classRegisters       teacherUid == uid, status == active
//                        (index: teacherUid, status, updatedAt DESC)
//   classRegisters/{id}/attendance       (register owner or admin)
//
// Each source loads on its own: one failing (a missing index, a rules change)
// marks that section unavailable instead of blanking the card.

import {
  collection,
  documentId,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { listLoginSessions } from '../../../services/loginSessions'
import { normalizeSession } from '../../../shared/utils/loginSessionCore'
import { listTeacherRegisters } from '../../../utils/classRegister'

export const GENERATION_FETCH_LIMIT = 100
export const REGISTER_FETCH_LIMIT = 10

async function loadGenerations(uid) {
  const snap = await getDocs(query(
    collection(db, 'aiGenerations'),
    where('ownerUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(GENERATION_FETCH_LIMIT),
  ))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

async function loadSessions(uid) {
  const docs = await listLoginSessions(uid)
  return docs.map(({ id, data }) => normalizeSession(id, data))
}

// Attendance docs are keyed by date (YYYY-MM-DD), so the newest id is the
// newest marked day.
async function attendanceSummary(classId) {
  const ref = collection(db, 'classRegisters', classId, 'attendance')
  const [count, latest] = await Promise.allSettled([
    getCountFromServer(ref),
    getDocs(query(ref, orderBy(documentId(), 'desc'), limit(1))),
  ])
  return {
    daysMarked: count.status === 'fulfilled' ? count.value.data().count : null,
    lastMarkedDate: latest.status === 'fulfilled' && latest.value.docs[0] ? latest.value.docs[0].id : null,
  }
}

async function loadRegisters(uid) {
  const registers = await listTeacherRegisters(uid, { limit: REGISTER_FETCH_LIMIT })
  return Promise.all(registers.map(async (r) => ({ ...r, ...(await attendanceSummary(r.id)) })))
}

/**
 * `{ generations, sessions, registers, errors }` — each list is [] when its
 * source failed, and `errors` names the sources that failed.
 */
export async function loadTeacherActivity(uid) {
  const [generations, sessions, registers] = await Promise.allSettled([
    loadGenerations(uid),
    loadSessions(uid),
    loadRegisters(uid),
  ])
  const errors = []
  const pick = (result, name) => {
    if (result.status === 'fulfilled') return result.value
    console.warn(`[teacherActivity] ${name} failed`, result.reason?.message || result.reason)
    errors.push(name)
    return []
  }
  return {
    generations: pick(generations, 'generations'),
    sessions: pick(sessions, 'sessions'),
    registers: pick(registers, 'registers'),
    errors,
  }
}
