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
 * Let Claude work these questions out. It changes no answer. What it has done is
 * kept, so stopping or losing the connection wastes nothing.
 * @returns {{done, findings, noPicture, failed, stopped: 'budget'|'ai_down'|null}}
 */
export async function checkAnswers(questions, { atOnce = 8, onProgress = () => {}, shouldStop = () => false } = {}) {
  const out = { done: 0, findings: 0, noPicture: 0, failed: 0, stopped: null }
  for (let i = 0; i < questions.length && !out.stopped && !shouldStop(); i += atOnce) {
    const part = await ask({ action: 'check', groups: questions.slice(i, i + atOnce).map(q => q.ids) })
    for (const key of ['done', 'findings', 'noPicture', 'failed']) out[key] += part[key]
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
