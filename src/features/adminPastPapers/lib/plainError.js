/**
 * What to tell an admin when something failed.
 *
 * Our own server functions refuse with sentences written for people ("An
 * import is already running for this paper…"), so those are passed on. Anything
 * else is the SDK talking ("INTERNAL", "Missing or insufficient permissions.")
 * and is replaced by the caller's own words.
 */
const OFFLINE = 'There is no connection. Check your internet, then try again.'

// Codes whose text never comes from us, or says nothing a person can act on.
const NOT_OURS = new Set(['internal', 'unknown', 'data-loss', 'unimplemented', 'cancelled', 'aborted'])
const CONNECTION = new Set(['unavailable', 'deadline-exceeded'])

export function plainError(err, fallback) {
  const [area, name] = String(err?.code || '').split('/')
  if (area !== 'functions') return fallback
  if (CONNECTION.has(name)) return `${fallback} It took too long or the connection dropped.`
  const message = String(err?.message || '').trim()
  // A code used as the message ("INTERNAL", "PERMISSION_DENIED") is not a sentence.
  if (NOT_OURS.has(name) || !/[a-z]/.test(message)) return fallback
  return message.replace(/\s*\((functions\/[\w-]+)\)\.?\s*$/, '')
}

/** Said before anything is attempted, so a button never sits on "Saving…" for ever. */
export function offlineMessage() {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? OFFLINE : ''
}
