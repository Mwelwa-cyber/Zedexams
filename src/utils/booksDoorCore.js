/**
 * Which copy of the books' door a request goes to. Pure, so `booksDoorCore.test.js`
 * runs it with plain node.
 *
 * `near` is apiTeacherBooksAfrica in Johannesburg, beside the database and the
 * books. Firebase Hosting cannot pass a request on to Johannesburg (#3548), so
 * the page calls it by its own address. `far` is /api/teacher/books, the same
 * handler in us-central1: it answers whenever the near one cannot be reached,
 * so a network that blocks the near address still opens the books.
 *
 * Both copies run the same checks on every request. Nothing here decides who
 * may read a page.
 */
export const FAR_FOR_MS = 60 * 1000 // how long the far one is used before the near one is tried again
export const WAKE_AGAIN_MS = 10 * 60 * 1000

export function createBookDoor({ near, far, fetch, now = Date.now }) {
  let farUntil = 0
  let wokenAt = -Infinity

  async function answered(res) {
    if (res.ok) return true
    // The handler always gives a reason. An error without one is from the road to it, not from the door.
    const said = await res.clone().json().catch(() => null)
    return Boolean(said?.reason)
  }

  return {
    async ask(search, init) {
      if (near && now() >= farUntil) {
        try {
          const res = await fetch(`${near}?${search}`, init)
          if (await answered(res)) return res
        } catch (err) {
          // The reader let go of the page: nobody wants it from the other door either.
          if (init?.signal?.aborted) throw err
        }
        const res = await fetch(`${far}?${search}`, init)
        // Only now is it the near one's fault: a phone that lost its connection reaches neither.
        farUntil = now() + FAR_FOR_MS
        return res
      }
      return fetch(`${far}?${search}`, init)
    },

    /**
     * Starts the near server before a book is asked for: one that has had no
     * visitor for a while sleeps, and takes seconds to start. It carries no
     * sign-in and brings nothing back.
     */
    wake() {
      if (!near || now() < farUntil || now() - wokenAt < WAKE_AGAIN_MS) return
      wokenAt = now()
      fetch(near, { method: 'OPTIONS' }).catch(() => {})
    },
  }
}
