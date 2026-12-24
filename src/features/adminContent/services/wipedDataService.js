import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const check = httpsCallable(getFunctions(app, 'us-central1'), 'adminCheckWipedData', { timeout: 540_000 })

const fix = httpsCallable(getFunctions(app, 'us-central1'), 'adminFixWipedTotals', { timeout: 120_000 })

/** Counts again for the given documents. Returns { fixed, left, failed } as lists of ids. */
export async function fixWipedTotals(kind, ids) {
  return (await fix({ kind, ids })).data
}

/** @param {'quizzes'|'classes'} kind */
export async function checkWipedData(kind) {
  return (await check({ kind })).data
}
