/**
 * Pure helpers for the Quiz Editor's "Suggest topics" review.
 *
 * The AI suggests, staff decide: every row starts UNTICKED, and only a ticked
 * row with a non-empty topic becomes a change. Nothing here calls the server
 * or touches a question.
 */

export const SUGGEST_BATCH_SIZE = 30

/** Questions to send, in batches the callable accepts. */
export function buildSuggestBatches(items, { toPlainText = String, size = SUGGEST_BATCH_SIZE } = {}) {
  const rows = []
  for (const item of Array.isArray(items) ? items : []) {
    const q = item?.question
    if (!item?.id || !q) continue
    const text = String(toPlainText(q.text) || '').trim()
    if (!text) continue
    const options = (Array.isArray(q.options) ? q.options : [])
      .map(opt => String(toPlainText(opt) || '').trim())
      .filter(Boolean)
      .slice(0, 6)
    rows.push({ id: String(item.id), text: text.slice(0, 1200), options })
  }
  const batches = []
  for (let i = 0; i < rows.length; i += size) batches.push(rows.slice(i, i + size))
  return batches
}

/** Distinct topics already set on questions in this quiz, first spelling wins. */
export function knownTopicsFrom(questions) {
  const seen = new Map()
  for (const q of Array.isArray(questions) ? questions : []) {
    const label = String(q?.topic || '').trim().replace(/\s+/g, ' ')
    const key = label.toLowerCase()
    if (key && !seen.has(key)) seen.set(key, label)
  }
  return [...seen.values()]
}

/**
 * One review row per selected question, in the order shown in the editor.
 * Each starts unticked, with the suggestion editable before it is accepted.
 */
export function buildReviewRows(items, suggestions) {
  const byId = new Map((Array.isArray(suggestions) ? suggestions : []).map(s => [s.id, s]))
  return (Array.isArray(items) ? items : []).map(item => {
    const s = byId.get(String(item.id))
    const current = String(item.question?.topic || '').trim()
    return {
      id: String(item.id),
      number: item.number,
      preview: item.preview || '',
      current,
      suggested: s ? s.topic : '',
      known: Boolean(s?.known),
      same: Boolean(s) && s.topic.trim().toLowerCase() === current.toLowerCase(),
      ticked: false,
    }
  })
}

/** The changes to make: ticked rows whose topic is set and differs from now. */
export function acceptedChanges(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(r => r.ticked)
    .map(r => ({ id: r.id, topic: String(r.suggested || '').trim().replace(/\s+/g, ' ').slice(0, 200) }))
    .filter((change, i, list) => change.topic && list.findIndex(c => c.id === change.id) === i)
    .filter(change => {
      const row = rows.find(r => r.id === change.id)
      return change.topic !== row.current
    })
}
