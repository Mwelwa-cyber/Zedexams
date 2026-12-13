/**
 * Name, email and role for a handful of accounts, read one profile at a time.
 * Admin-only by the users/{uid} rules. Used where a page has uids but not the
 * people behind them (AI generations, Online now). An account that cannot be
 * read comes back as null rather than failing the whole page.
 */
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase/config'

export async function loadUserDirectory(uids = []) {
  const unique = [...new Set((uids || []).filter(Boolean))]
  const entries = await Promise.all(unique.map(async (uid) => {
    try {
      const snap = await getDoc(doc(db, 'users', uid))
      if (!snap.exists()) return [uid, null]
      const d = snap.data() || {}
      return [uid, { name: d.displayName || '', email: d.email || '', role: d.role || '' }]
    } catch {
      return [uid, null]
    }
  }))
  return Object.fromEntries(entries)
}
