/**
 * The questionBankTopics callable (functions/questionBankTopics/), for the
 * "Topics" box on /admin/question-review.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'
import { newRun } from './bankTidyService'

// The server refuses more than 200 questions in one call.
const FILE_AT_ONCE = 100

let callable = null
async function ask(data) {
  callable ||= httpsCallable(getFunctions(app, regionFor('questionBankTopics')), 'questionBankTopics', { timeout: 300_000 })
  return (await callable(data)).data
}

/** A suggested topic for every question that has none. No AI, and nothing is changed. */
export const suggestTopics = () => ask({ action: 'plan' })

/** Give these questions the topic shown on them. `items`: [{ ids, topic, subtopic, topicGrade }]. */
export async function fileTopics(items, { onProgress = () => {}, shouldStop = () => false } = {}) {
  const run = newRun()
  const out = { filed: 0, failed: 0 }
  for (let i = 0; i < items.length && !shouldStop(); i += FILE_AT_ONCE) {
    const part = items.slice(i, i + FILE_AT_ONCE).map(({ ids, topic, subtopic, topicGrade }) => ({
      ids, topic, subtopic: subtopic || '', topicGrade: topicGrade || { old: '', new: '' },
    }))
    const done = await ask({ action: 'file', run, items: part })
    out.filed += done.filed
    out.failed += done.failed
    onProgress(out.filed)
  }
  return out
}

/** Questions in calls Claude can answer: one subject and grade each, at most `size`. */
export function askGroups(questions, size) {
  const byList = new Map()
  for (const q of questions) byList.set(q.list, [...(byList.get(q.list) || []), q])
  return [...byList.values()].flatMap(list => Array.from(
    { length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size),
  ))
}

/** Claude's topic for each question, as { firstId: topic }, and its `grades` ({ firstId: { old, new } }). A call that fails is skipped and counted. */
export async function askClaudeForTopics(groups, { onProgress = () => {}, shouldStop = () => false } = {}) {
  const topics = {}
  const grades = {}
  let failed = 0
  for (const [i, group] of groups.entries()) {
    if (shouldStop()) break
    try {
      const said = await ask({ action: 'ask', ids: group.map(q => q.ids[0]) })
      Object.assign(topics, said.topics)
      Object.assign(grades, said.grades)
    } catch (e) {
      console.warn('asking for topics failed', e)
      failed += 1
      if (failed > 1) break // the AI is down or the budget is used: do not go on
    }
    onProgress(i + 1)
  }
  return { topics, grades, failed }
}

/** Put a filing back. Returns how many questions lost their new topic. */
export async function undoTopics(run) {
  let back = 0
  for (;;) {
    const part = await ask({ action: 'undo', run })
    back += part.back
    if (part.done) return back
  }
}
