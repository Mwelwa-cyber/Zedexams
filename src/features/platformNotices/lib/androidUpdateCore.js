/**
 * When the Android app asks for an update, and where it sends people. Pure;
 * test: androidUpdateCore.test.js.
 */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.zedexams.android'

/** The strip stays away this long after "Not now", then comes back. */
export const STRIP_AWAY_MS = 7 * 24 * 60 * 60 * 1000

const build = (value) => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : 0
}

/** The saved link when it is a Google Play address, else our own Play page. */
export function playStoreUrl(saved) {
  try {
    const url = new URL(String(saved).trim())
    if (url.protocol === 'https:' && url.hostname === 'play.google.com') return url.href
  } catch { /* empty, or not an address */ }
  return PLAY_STORE_URL
}

/**
 * 'must' (nothing else can be used), 'strip' (a reminder) or null.
 *
 * "Oldest version still allowed" counts only when "Latest build" is at least as
 * new, so a mistyped number cannot shut everybody out of the newest app.
 */
export function updateNeeded({ installed, latest, oldestAllowed }) {
  const have = build(installed)
  const newest = build(latest)
  const floor = build(oldestAllowed)
  if (!have) return null
  if (floor && have < floor && floor <= newest) return 'must'
  return have < newest ? 'strip' : null
}

/** What "Not now" keeps on the device. */
export const stripAwayRecord = (latest, now) => `${build(latest)}@${now}`

/** Is the strip away after "Not now"? A record from an older app has no time and counts as over. */
export function stripIsAway(record, latest, now) {
  const [of, at] = String(record || '').split('@')
  return build(of) === build(latest) && at !== undefined && now - Number(at) >= 0 && now - Number(at) < STRIP_AWAY_MS
}
