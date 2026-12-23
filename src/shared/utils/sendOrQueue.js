/**
 * Wait for a Firestore write, but not forever.
 *
 * With offline persistence on, a write is kept on the device at once, but its
 * promise settles only when the SERVER answers. Offline that is never, so a
 * form that simply awaits it spins until the page is reloaded, and a person who
 * types it again sends it twice.
 *
 * Resolves 'sent' when the server has it, or 'queued' when the device holds it
 * and it will go by itself later: at once if the browser says it is offline,
 * else after `waitMs`. Rejects only while we are still waiting; a refusal that
 * arrives after 'queued' goes to `onLateError`.
 *
 * @param {Promise<unknown>} write
 * @param {{ waitMs?: number, online?: boolean, onLateError?: (err: unknown) => void }} [options]
 * @returns {Promise<'sent'|'queued'>}
 */
export const SEND_WAIT_MS = 8000

function browserOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

export function sendOrQueue(write, { waitMs = SEND_WAIT_MS, online = browserOnline(), onLateError } = {}) {
  return new Promise((resolve, reject) => {
    let queued = false
    const timer = setTimeout(() => { queued = true; resolve('queued') }, online ? waitMs : 0)
    Promise.resolve(write)
      .then(() => resolve('sent'))
      .catch((err) => {
        if (queued) onLateError?.(err)
        else reject(err)
      })
      .finally(() => clearTimeout(timer))
  })
}
