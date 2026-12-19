/**
 * spellingBeeService — the client side of the Spelling Bee challenge.
 *
 * Everything goes through the one `spellingBee` callable
 * (functions/spellingBee/index.js). There are no Firestore reads here on
 * purpose: the rules deny every bee collection to clients, because the
 * other player's score must stay hidden until both have played and a rule
 * cannot hide one field of a document. What comes back is a VIEW — race
 * names, never a uid or a real name.
 *
 * Every function resolves to the callable's data, or throws an Error whose
 * `reason` is the server's (see spellingBeeCore.reasonText for the words).
 */

import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const beeFunctions = getFunctions(app, 'us-central1')
const spellingBeeCallable = httpsCallable(beeFunctions, 'spellingBee')

async function call(action, data = {}) {
  try {
    const res = await spellingBeeCallable({ ...data, action })
    return res.data
  } catch (err) {
    const wrapped = new Error(err?.message || 'spelling_bee_failed')
    wrapped.reason = err?.details?.reason || (err?.code === 'functions/not-found' ? 'not_found' : 'failed')
    throw wrapped
  }
}

/** The learner's race name, friend code and challenges. */
export function loadBeeHome() {
  return call('home')
}

/** A friend's race name and grade, from the code they shared. */
export function findBeeFriend(code) {
  return call('findFriend', { code })
}

/** Send a challenge: `{ mode: 'friend', code }`, `{ mode: 'any' }` or `{ mode: 'rematch', id }`. */
export function sendBeeChallenge(target) {
  return call('send', target)
}

/** One challenge. */
export function loadBeeChallenge(id) {
  return call('get', { id })
}

/** Send a finished round — the typed words, in order. The server marks them. */
export function submitBeeRound(id, answers) {
  return call('submit', { id, answers })
}

/** "Not now" on an invitation. */
export function declineBeeChallenge(id) {
  return call('decline', { id })
}
