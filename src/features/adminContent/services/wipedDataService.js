import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const check = httpsCallable(getFunctions(app, 'us-central1'), 'adminCheckWipedData', { timeout: 540_000 })

/** @param {'quizzes'|'classes'} kind */
export async function checkWipedData(kind) {
  return (await check({ kind })).data
}
