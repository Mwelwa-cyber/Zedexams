/**
 * The pictures of the pages near the reader: fetched in the order they will be
 * needed, a few at a time, and let go once they are far behind, so a cheap
 * phone holds a handful of pages and not a whole book.
 */
const AT_ONCE = 3
const KEEP = 12 // pages each side of the open one
const LOCKED = new Set(['locked', 'no-book', 'not-a-teacher', 'signed-out'])

/** A picture that is ready to draw, so a turned page is never blank for a moment. */
function readyToDraw(url) {
  if (typeof Image === 'undefined') return Promise.resolve()
  const img = new Image()
  img.src = url
  return Promise.race([
    img.decode ? img.decode().catch(() => {}) : Promise.resolve(),
    new Promise((done) => { setTimeout(done, 1500) }), // a hidden tab may never decode
  ])
}

/**
 * @param {object} o
 * @param {(page: number, signal: AbortSignal) => Promise<Blob>} o.load
 * @param {() => void} o.onRefused the server says this reader may not have the page
 */
export function createPageStore({ load, onRefused, ready = readyToDraw }) {
  const pages = new Map() // page → { state: 'loading'|'ready'|'bad', url, stop }
  const listeners = new Set()
  let queue = []
  let running = 0
  let closed = false

  const tell = () => listeners.forEach((fn) => fn())

  function forget(page) {
    const it = pages.get(page)
    it.stop.abort()
    if (it.url) URL.revokeObjectURL(it.url)
    pages.delete(page)
  }

  async function fetchOne(page) {
    const it = { state: 'loading', url: '', stop: new AbortController() }
    pages.set(page, it)
    tell()
    const alive = () => !closed && pages.get(page) === it
    try {
      const blob = await load(page, it.stop.signal).catch((err) => {
        // One quiet second try: most failures on a phone last a moment.
        if (!alive() || LOCKED.has(err?.reason)) throw err
        return new Promise((done) => { setTimeout(done, 800) }).then(() => load(page, it.stop.signal))
      })
      if (!alive()) return
      const url = URL.createObjectURL(blob)
      it.url = url
      await ready(url)
      if (alive()) it.state = 'ready'
    } catch (err) {
      if (!alive()) return
      it.state = 'bad'
      if (LOCKED.has(err?.reason)) onRefused()
    }
    tell()
  }

  function next() {
    while (!closed && running < AT_ONCE && queue.length) {
      const page = queue.shift()
      if (pages.has(page)) continue
      running += 1
      fetchOne(page).finally(() => { running -= 1; next() })
    }
  }

  return {
    /** 'loading', 'bad', or the picture's address. */
    get(page) {
      const it = pages.get(page)
      if (!it) return 'loading'
      return it.state === 'ready' ? it.url : it.state
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    /** These pages are wanted now, soonest first. One that failed is tried again. */
    want(list) {
      if (!list.length || closed) return
      for (const page of [...pages.keys()]) {
        if (Math.abs(page - list[0]) > KEEP || (list.includes(page) && pages.get(page).state === 'bad')) forget(page)
      }
      queue = list.filter((page) => !pages.has(page))
      tell()
      next()
    },
    close() {
      closed = true
      queue = []
      for (const page of [...pages.keys()]) forget(page)
      listeners.clear()
    },
  }
}
