/**
 * The page a person was on when they went to join, kept until they can open it.
 *
 * Between the two sit sign-up, the email link (which often opens in another
 * tab) and a learner's set-up, and an address does not survive that. So the
 * page waits on this device the way the chosen plan does (utils/signupPlan):
 * 24 hours, used once by `SignupPlanReturn`, a chosen plan first.
 *
 * To send somebody to join and bring them back, link to
 * `joinLink('/register', '/papers/x')` or write `/register?next=/papers/x`.
 * /login and /register read `?next=` and hand it to each other; the caller
 * stores nothing.
 */
import { returnLocationFromSearch } from './navigation.js'

const KEY = 'zedexams:return-to'
/** A page older than this is not opened. */
export const RETURN_TO_TTL_MS = 24 * 60 * 60 * 1000

/** Pages that are part of joining, or where a new account lands anyway. */
const NOT_A_PLACE_TO_RETURN = /^\/(?:$|(?:login|register|verify-email|auth|setup|dashboard|teacher|admin)\/?$|auth\/)/

/** `path` as a safe address inside this site, or null. */
export function safeReturnPath(path) {
  if (typeof path !== 'string' || !path) return null
  const found = returnLocationFromSearch(`?next=${encodeURIComponent(path)}`)
  if (!found || NOT_A_PLACE_TO_RETURN.test(found.pathname)) return null
  return `${found.pathname}${found.search}`
}

/** The safe page an address asks to return to (`?next=` or `?redirect=`), or null. */
export function returnPathFromSearch(search) {
  const found = returnLocationFromSearch(search)
  return found ? safeReturnPath(`${found.pathname}${found.search}`) : null
}

/** `/register?role=teacher` + `/papers/x` → `/register?role=teacher&next=%2Fpapers%2Fx`. No safe page: `to` unchanged. */
export function joinLink(to, path) {
  const safe = safeReturnPath(path)
  if (!safe) return to
  const [pathname, search = ''] = to.split('?')
  const params = new URLSearchParams(search)
  params.set('next', safe)
  return `${pathname}?${params}`
}

/** Keeps the latest page. Anything unsafe is ignored and leaves the old one. */
export function rememberReturnTo(path, now = Date.now()) {
  const safe = safeReturnPath(path)
  if (!safe) return
  try { localStorage.setItem(KEY, JSON.stringify({ path: safe, at: now })) } catch { /* storage off: they find it again */ }
}

/** The page, checked again because storage can be edited; null when there is none or it is old. */
export function readReturnTo(now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    const age = now - Number(v?.at)
    return age >= 0 && age < RETURN_TO_TTL_MS ? safeReturnPath(v.path) : null
  } catch { return null }
}

export function clearReturnTo() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
