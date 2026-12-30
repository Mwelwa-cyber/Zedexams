/**
 * friendVoices: the friends' recorded voices, fetched from locked Storage.
 *
 * The recordings are part of what a plan pays for, so they are not in this
 * repository (it is public) nor on the public site. They sit in the Storage
 * folder the notes' readings use, `note-audio/` (storage.rules: signed in, an
 * active plan or trial, or staff), and are fetched with the learner's own
 * sign-in: `getBlob`, never a download link, which would play for anyone who
 * has it. scripts/guidedLessons/packVoices.mjs makes the files.
 *
 * About seventy lines would be seventy requests on a slow network, so they come
 * joined into a few packs, in the order the lesson says them, and a line is a
 * slice of one. A pack is kept on the device and never fetched twice.
 *
 * A lesson never waits for a pack that does not come: the device's own voice
 * reads the line instead (shared/characters/voice/talk.js).
 */
export const LESSON_VOICE_FOLDER = 'note-audio'
// Also in SAVED_CONTENT_CACHES (utils/swRecovery.js and public/boot.js).
export const LESSON_VOICE_CACHE = 'zx-lesson-voices-v1'
// Cache Storage keys must be http(s) requests; this host is never fetched.
const KEY_BASE = 'https://lesson-voices.zedexams.invalid/'

const cacheApi = () => (typeof caches !== 'undefined' && typeof caches.open === 'function' ? caches : null)

export async function fromStorage(path) {
  const [{ ref, getBlob }, { storage }] = await Promise.all([
    import('firebase/storage'),
    import('../firebase/config'),
  ])
  return getBlob(ref(storage, path))
}

/** One pack: the copy on the device, or a download that is then kept. Blop's welcome keeps its own. */
export async function fetchPack(name, fetchBlob = fromStorage, { folder = LESSON_VOICE_FOLDER, open = (api) => api.open(LESSON_VOICE_CACHE) } = {}) {
  const key = `${KEY_BASE}${name}`
  const api = cacheApi()
  let cache = null
  try {
    if (api) cache = await open(api)
    const kept = await (await cache?.match(key))?.blob()
    if (kept?.size) return kept
  } catch { /* no room for a copy on this device: it is fetched each time */ }
  const pack = await fetchBlob(`${folder}/${name}`)
  try { await cache?.put(key, new Response(pack, { headers: { 'Content-Type': 'audio/mpeg' } })) } catch { /* the device is full: it still plays now */ }
  return pack
}

/** Takes the kept voices off the device (a plan that has ended). */
export async function forgetVoices() {
  try { await cacheApi()?.delete(LESSON_VOICE_CACHE) } catch { /* nothing kept */ }
}

/**
 * The recordings of one lesson. `sets` are voices/ lists: the friends' own
 * lines and the lesson's.
 *
 *   bring()          fetches the packs one after another, the ones said first first. Asked again,
 *                    it tries once more those that did not come
 *   ready(ms)        resolves once what the lesson begins with is here, or after ms
 *   find(who, key)   { url(), mouth, coming } or null when the line has no recording:
 *                    url() is null until its pack is here, and `coming` says it still may be
 */
export function createVoices(sets, fetchOne = fetchPack) {
  // First pack of each set, then the second of each, and so on.
  const longest = Math.max(...sets.map((s) => s.packs.length))
  const order = Array.from({ length: longest }, (_, n) => sets.flatMap((s) => s.packs[n] ?? [])).flat()
  const packs = new Map(order.map((name) => [name, { blob: null, before: 0, over: false }]))
  const endOf = (name) => {
    const { packs: names, lines } = sets.find((s) => s.packs.includes(name))
    return Math.max(...Object.values(lines).flatMap((said) => Object.values(said)).filter(([n]) => names[n] === name).map(([, , to]) => to))
  }
  const urls = new Map()
  const first = order.slice(0, sets.length)
  const told = new Set()
  let stopped = false
  let bringing = null

  const settled = () => first.every((name) => packs.get(name).over)
  const bring = () => {
    bringing ??= (async () => {
      let missed = false
      const again = order.filter((name) => packs.get(name).over && !packs.get(name).blob)
      again.forEach((name) => { packs.get(name).over = false })
      for (const name of order) {
        if (stopped) return
        const pack = packs.get(name)
        if (pack.over) continue
        try {
          const blob = await fetchOne(name)
          // A tool that saves a sound file may write a note in front of it (who made it, that it is
          // AI): the lines are at the end. A file that is too short is not ours to cut up.
          pack.before = blob.size - endOf(name)
          if (pack.before >= 0) pack.blob = blob
        } catch { missed = true /* the device's voice reads these lines */ }
        pack.over = true
        if (settled()) { told.forEach((tell) => tell()); told.clear() }
      }
      if (missed) bringing = null
    })()
    return bringing
  }
  return {
    bring,
    ready: (ms) => new Promise((resolve) => {
      if (settled()) { resolve(); return }
      told.add(resolve)
      setTimeout(resolve, ms)
    }),
    find(who, key) {
      for (const { packs: names, lines } of sets) {
        const line = lines[who]?.[key]
        if (!line) continue
        const [n, from, to, mouth] = line
        const pack = packs.get(names[n])
        return {
          mouth,
          get coming() { return !pack.over && !stopped },
          url() {
            if (!pack.blob) return null
            const id = `${who} ${key}`
            if (!urls.has(id)) urls.set(id, URL.createObjectURL(pack.blob.slice(pack.before + from, pack.before + to, 'audio/mpeg')))
            return urls.get(id)
          },
        }
      }
      return null
    },
    destroy() { stopped = true; urls.forEach((url) => URL.revokeObjectURL(url)); urls.clear() },
  }
}
