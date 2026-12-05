import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import {
  getCurrentSessionId,
  listLoginSessions,
  revokeLoginSession,
  revokeLoginSessions,
} from '../../../services/loginSessions'
import { buildSessionLists } from '../../../shared/utils/loginSessionCore'

// Loads the teacher's sign-in record once and derives Active devices + Login
// history from it. One read, no live listener — the page is a calm account
// screen, and "Refresh" after an action is enough. Never throws: a failed read
// is `error`, with the lists left empty so the rest of Security still renders.
export default function useLoginSessions() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [state, setState] = useState({ loading: true, error: '', active: [], history: [] })
  const [busyId, setBusyId] = useState(null) // a session id, 'all', or null
  const [notice, setNotice] = useState('')
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async () => {
    if (!uid) return
    try {
      const docs = await listLoginSessions(uid)
      if (!mounted.current) return
      const lists = buildSessionLists(docs, { currentSessionId: getCurrentSessionId(uid) })
      setState({ loading: false, error: '', ...lists })
    } catch (err) {
      console.error('Loading sign-in record failed:', err)
      if (!mounted.current) return
      setState({ loading: false, error: 'Could not load your sign-in record. Please try again.', active: [], history: [] })
    }
  }, [uid])

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    load()
  }, [load])

  const signOutDevice = useCallback(async (sessionId) => {
    if (!uid || busyId) return
    setBusyId(sessionId)
    setNotice('')
    try {
      await revokeLoginSession(uid, sessionId)
      setNotice('That device will be signed out the next time it is online with ZedExams open.')
      await load()
    } catch (err) {
      console.error('Signing out a device failed:', err)
      setNotice('Could not sign that device out — please try again.')
    } finally {
      if (mounted.current) setBusyId(null)
    }
  }, [uid, busyId, load])

  const signOutOthers = useCallback(async () => {
    if (!uid || busyId) return
    const ids = state.active.filter((s) => !s.current).map((s) => s.id)
    if (!ids.length) return
    setBusyId('all')
    setNotice('')
    try {
      const failed = await revokeLoginSessions(uid, ids)
      setNotice(
        failed
          ? 'Some devices could not be signed out — please try again.'
          : 'Those devices will be signed out the next time they are online with ZedExams open.',
      )
      await load()
    } finally {
      if (mounted.current) setBusyId(null)
    }
  }, [uid, busyId, state.active, load])

  return { ...state, busyId, notice, reload: load, signOutDevice, signOutOthers }
}
