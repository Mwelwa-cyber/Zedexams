/**
 * What Blop's welcome keeps, on the device only: whether Blop is on, and whether
 * this learner has been shown around. Nothing is sent anywhere.
 */
import { useSyncExternalStore } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { readFirstQuiz } from '../../../shared/utils/firstQuiz'
import { accountCreatedMs, isNewAccount } from '../../../shared/utils/welcomeFirstWinCore'
import { OFF_KEY, mayOffer, seenKey } from './welcomeCore.js'

const listeners = new Set()
const tell = () => listeners.forEach((fn) => fn())
const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* no storage: it lasts for this visit */ } }

let off = null
export const isBlopOn = () => !(off ??= read(OFF_KEY) === '1')
export function setBlopOn(on) { off = !on; write(OFF_KEY, on ? null : '1'); tell() }

const seenHere = new Set()
export const wasShownAround = (uid) => seenHere.has(uid) || read(seenKey(uid)) === '1'
export function markShownAround(uid) { if (!uid) return; seenHere.add(uid); write(seenKey(uid), '1'); tell() }

// Home's own first topic, so that the last button of the tour opens what the big card opens.
let firstTopic = null
export const setFirstTopic = (path) => { firstTopic = path }
export const getFirstTopic = () => firstTopic

// While Blop is showing something, it is not beside the greeting as well.
let busy = false
export function setBlopBusy(yes) { if (busy === yes) return; busy = yes; tell() }

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
/** [on, setOn] for Blop, on this device. */
export function useBlopOn() { return [useSyncExternalStore(subscribe, isBlopOn, () => true), setBlopOn] }

/**
 * Is the look around still to be offered to this learner? Until then Blop stands
 * beside the greeting on Home; afterwards in the corner. Never in both.
 */
export function useOfferWaits() {
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid
  const seen = useSyncExternalStore(subscribe, () => wasShownAround(uid), () => true)
  const [on] = useBlopOn()
  if (!uid) return false
  const createdAtMs = accountCreatedMs({ profile: userProfile, user: currentUser })
  return mayOffer({ on, seen, firstQuiz: readFirstQuiz(uid), isNew: isNewAccount({ createdAtMs, nowMs: Date.now() }) })
}
/** Does Blop stand beside the greeting on Home? */
export function useBlopGreets() {
  const waits = useOfferWaits()
  const [on] = useBlopOn()
  const away = useSyncExternalStore(subscribe, () => busy, () => false)
  return !away && (waits || !on)
}

/** For tests. */
export function forgetBlop() { off = null; seenHere.clear(); firstTopic = null; busy = false }
