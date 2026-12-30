import { useEffect, useState } from 'react'
import { loadBankQuestion } from '../lib/adminQuestionBankService'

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
    return () => { live = false }
  }, [id])
  return state.id === id ? state : { row: null, status: 'loading' }
}
