import { useEffect, useState } from 'react'
import { loadBankQuestion } from '../lib/adminQuestionBankService'
import { withSavedAnswer } from '../lib/reviewQueueCore'

// Every question read this way that is on the page now.
const onScreen = new Set()

/** Show these answers wherever their questions are on the page: a change reaches the copies too. */
export function showSavedAnswers(changed) {
  for (const take of [...onScreen]) take(changed)
}

/**
 * One bank question by id, read when it is first shown.
 * `status`: 'loading' | 'ready' | 'gone' (no longer in the bank) | 'failed'.
 */
export default function useBankQuestion(id) {
  const [state, setState] = useState({ id: null, row: null, status: 'loading' })
  useEffect(() => {
    if (!id) return undefined
    let live = true
    loadBankQuestion(id)
      .then(row => { if (live) setState({ id, row, status: row ? 'ready' : 'gone' }) })
      .catch(() => { if (live) setState({ id, row: null, status: 'failed' }) })
    const take = changed => setState(now => (now.id === id && now.row ? { ...now, row: changed.reduce(withSavedAnswer, now.row) } : now))
    onScreen.add(take)
    return () => { live = false; onScreen.delete(take) }
  }, [id])
  return state.id === id ? state : { row: null, status: 'loading' }
}
