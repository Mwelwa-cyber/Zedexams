/**
 * The learner's own "Hello, Grace!", asked for in the background.
 *
 * Nothing ever waits for it. The server answers "off" until an admin switches
 * names on, and "not-yet" until the learner's grown-up has approved the account
 * (functions/blopName). It is asked once a visit, and kept only while the page is
 * open: a phone is shared, and the next child has another name.
 */
let asked = null // { uid, promise }
let ready = null // { uid, words, url, seconds }

async function ask() {
  const [{ httpsCallable, getFunctions }, { default: app }] = await Promise.all([import('firebase/functions'), import('../../../firebase/config')])
  const { data } = await httpsCallable(getFunctions(app, 'us-central1'), 'getBlopHello')({})
  return data
}

const toBlob = (base64) => new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' })
/** ElevenLabs sends 128 kilobits a second, so the size says how long it lasts. */
const secondsOf = (blob) => (blob.size * 8) / 128_000

export function askForHello(uid, fetchHello = ask) {
  if (!uid) return Promise.resolve(null)
  if (asked?.uid === uid) return asked.promise
  forgetHello()
  const promise = (async () => {
    try {
      const data = await fetchHello()
      if (data?.status !== 'ready' || !data.audioBase64 || asked?.uid !== uid) return null
      const blob = toBlob(data.audioBase64)
      ready = { uid, words: data.hello, url: URL.createObjectURL(blob), seconds: secondsOf(blob) }
      return ready
    } catch { return null }
  })()
  asked = { uid, promise }
  return promise
}

/** The recorded greeting of this learner, if it is here by now. */
export const helloOf = (uid) => (uid && ready?.uid === uid ? ready : null)

export function forgetHello() {
  if (ready) URL.revokeObjectURL(ready.url)
  ready = null
  asked = null
}
