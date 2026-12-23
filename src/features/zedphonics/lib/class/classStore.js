/**
 * A teacher's classes for My class: the names come from their Class List, and
 * Zedphonics saves two things for each child, the sound and the level.
 *
 * Saved in one document per class, classRegisters/{classId}/records/zedphonics:
 *   { teacherUid, type: 'zedphonics', learners: { [rosterId]: { sound, level } }, updatedAt }
 * The rules already there let the teacher of that class and admins read it, and
 * only that teacher write it, and it goes when the class is deleted. No name is
 * copied: a child is only the id of their line on the Class List. It has no
 * `createdAt` ON PURPOSE: the register lists its marking records by that field
 * (listRecords in utils/classRecords.js), so it never meets this one.
 *
 * The one file of Zedphonics that talks to the database. The layout smoke test
 * puts a stand-in in its place.
 */
import { collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../../firebase/config'
import { listTeacherRegisters } from '../../../../utils/classRegister'
import { listRoster } from '../../../../utils/classRoster'
import { afterCheck, afterLesson, placeOf } from './classCore'

const savedDoc = (classId) => doc(collection(db, 'classRegisters', classId, 'records'), 'zedphonics')

const readSaved = async (classId) => {
  const snap = await getDoc(savedDoc(classId))
  return snap.exists() ? snap.data()?.learners || {} : null
}

const write = (uid, classId, learners) => setDoc(
  savedDoc(classId), { teacherUid: uid, type: 'zedphonics', learners, updatedAt: serverTimestamp() }, { merge: true },
)

/** The teacher's classes: { id, name, learners }, where `learners` is null until the class is added here. */
export async function listClasses(uid) {
  const registers = await listTeacherRegisters(uid)
  return Promise.all(registers.map(async ({ id, className }) => ({ id, name: className, learners: await readSaved(id) })))
}

/** The children in the class now, in the Class List's own order: only their name is taken from it. */
export async function listChildren(classId) {
  const roster = await listRoster(classId)
  return roster.filter((r) => r.status === 'active').map((r) => ({ id: r.id, name: r.fullName }))
}

export const addClass = (uid, classId) => write(uid, classId, {})

export const saveChild = (uid, classId, childId, { sound, level }) => write(uid, classId, { [childId]: { sound, level } })

// A lesson or a check ends on the child's screen, where nobody reads a message.
// So each is saved in turn, and the teacher's list asks whether one was lost.
let turn = Promise.resolve()
let lost = false

async function send(...child) {
  try { await saveChild(...child) } catch (err) {
    console.warn('[zedphonics] a child\u2019s step was not saved', err)
    lost = true
  }
}

async function moveOn({ uid, classId, childId }, step) {
  try {
    const next = step(placeOf((await readSaved(classId))?.[childId]))
    // Not waited for: with no internet it is kept on the device and sent later.
    if (next) send(uid, classId, childId, next)
  } catch (err) {
    console.warn('[zedphonics] a child\u2019s step was not saved', err)
    lost = true
  }
}
const inTurn = (who, step) => { turn = turn.then(() => moveOn(who, step)) }

export const finishLesson = (who, sound) => inTurn(who, (place) => afterLesson(place, sound))
export const passCheck = (who, stage) => inTurn(who, (place) => afterCheck(place, stage))

/** Waits for what a child just finished, and says once whether any of it was lost. */
export async function anyLost() {
  await turn
  const was = lost
  lost = false
  return was
}
