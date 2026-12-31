/**
 * The questionBankAnswers callable (functions/questionBankAnswers/), for the
 * "Answers" box and the "Change the answer" buttons on /admin/question-review.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'
import { newRun } from './bankTidyService'

let callable = null
async function ask(data) {
  callable ||= httpsCallable(getFunctions(app, regionFor('questionBankAnswers')), 'questionBankAnswers', { timeout: 300_000 })
  return (await callable(data)).data
}

/** What is not checked yet, and what earlier checks found. No AI, and nothing is changed. */
export const planAnswers = () => ask({ action: 'plan' })

/**
 * Let Claude work these questions out. With `correct` it also corrects an answer
 * when it worked it out twice and chose the same other one both times; without,
 * it changes nothing. What it has done is kept, so stopping or losing the
 * connection wastes nothing. `onRows` gets the rows whose answer changed.
 * @returns {{done, corrected, findings, noPicture, failed, stopped: 'budget'|'ai_down'|null}}
 */
export async function checkAnswers(questions, { correct = false, atOnce = 8, onProgress = () => {}, onRows = () => {}, shouldStop = () => false } = {}) {
  const out = { done: 0, corrected: 0, findings: 0, noPicture: 0, failed: 0, stopped: null }
  const run = correct ? { correct: newRun() } : {}
  for (let i = 0; i < questions.length && !out.stopped && !shouldStop(); i += atOnce) {
    const part = await ask({ action: 'check', groups: questions.slice(i, i + atOnce).map(q => q.ids), ...run })
    for (const key of ['done', 'corrected', 'findings', 'noPicture', 'failed']) out[key] += part[key]
    if (part.rows.length) onRows(part.rows)
    out.stopped = part.stopped
    onProgress({ ...out, looked: Math.min(i + atOnce, questions.length) })
  }
  return out
}

/**
 * Save the answer a person chose, on the question and its copies.
 * `next`: { choice } (its place) or { written }, and { guide } to replace the marking guide.
 * @returns {{run: string, rows: {id, data, version, settled}[]}}
 */
export async function changeAnswer(row, next, { byClaude = false } = {}) {
  const run = newRun()
  const { rows } = await ask({ action: 'change', run, id: row.id, version: row.version || 1, ...next, byClaude })
  return { run, rows }
}

/** The last changes, newest first. */
export const changedAnswers = async () => (await ask({ action: 'changed' })).changes

/** Take one change back. */
export const undoAnswer = run => ask({ action: 'undo', run })

/**
 * Take back what is left of an automatic run. An answer changed again since stays.
 * @returns {{back: number, failed: number}} questions, their copies counted too
 */
export async function undoRun(batch, { onRows = () => {} } = {}) {
  const out = { back: 0, failed: 0 }
  for (let more = true; more;) {
    const part = await ask({ action: 'undoAll', batch })
    out.back += part.rows.length
    out.failed += part.failed
    if (part.rows.length) onRows(part.rows)
    // Stops when nothing moves any more, so a row that keeps failing is not asked about for ever.
    more = part.more && part.rows.length + part.changedSince > 0
  }
  return out
}
