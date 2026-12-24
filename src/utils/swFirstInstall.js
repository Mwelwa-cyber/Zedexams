/**
 * The first install of the service worker: who gets it, and what this page
 * hands to it. The worker saves the whole learner app for offline use, about
 * 2.5 MB of data, in the background of somebody's first visit.
 */
import { hasAuthSessionHint } from '../firebase/authSessionHint'

/** Things a person saved here on purpose, which must open without internet. */
const SAVED_BY_THEM = ['zedexams-papers-offline', 'note-diagrams', 'zx-note-audio-v1']

function askedToSaveData() {
  try {
    if (navigator.connection?.saveData) return true
    return localStorage.getItem('examprep:dataSaver') === 'true' // DataSaverContext
  } catch {
    return false
  }
}

/**
 * True, except for a visitor whose phone or settings say to save data and who
 * has nothing here to lose: not signed in, nothing saved, not on the home
 * screen, and never installed before. Any doubt counts as true.
 */
export async function mayInstallNow() {
  try {
    if (!askedToSaveData() || hasAuthSessionHint()) return true
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true
    if (await navigator.serviceWorker.getRegistration()) return true
    const names = await caches.keys()
    return SAVED_BY_THEM.some((name) => names.includes(name))
  } catch {
    return true
  }
}

/**
 * A page opened before the worker was in charge: the worker has not seen its
 * files. Tell it, so the first pages somebody opened work offline too. Asked of
 * the page's own load, because the worker can take over halfway through one.
 */
export async function handOverPageFiles() {
  const worker = navigator.serviceWorker
  try {
    if (performance.getEntriesByType('navigation')[0]?.workerStart > 0) return
    await worker.ready
    if (!worker.controller) await new Promise((done) => { worker.addEventListener('controllerchange', done, { once: true }) })
    // Files still on their way at that moment are only listed once they land.
    await new Promise((done) => { setTimeout(done, 5000) })
    const paths = performance.getEntriesByType('resource')
      .map((entry) => new URL(entry.name))
      .filter((url) => url.origin === window.location.origin && /^\/assets\/.*\.(js|css)$/.test(url.pathname))
      .map((url) => url.pathname)
    worker.controller.postMessage({ type: 'KEEP_FILES', paths })
  } catch { /* the page still works; it is kept the next time it is opened */ }
}
