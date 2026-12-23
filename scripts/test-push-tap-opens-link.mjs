/**
 * Tapping a push notification opens its page.
 *
 * Runs the shipped public/firebase-messaging-sw.js with a fake service-worker
 * scope whose importScripts() adds Firebase's own notificationclick listener,
 * the way the real SDK does: it takes the event, focuses a tab and stops every
 * later listener. That is how a tap came to focus an open ZedExams tab and
 * leave it on the old page.
 *
 * Run: npm run test:push-tap-opens-link
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../public/firebase-messaging-sw.js', import.meta.url), 'utf8')
const ORIGIN = 'https://zedexams.com'

async function tap({ data, tabs = [], answers = true }) {
  const did = []
  const listeners = []
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { if (type === 'notificationclick') listeners.push(fn) },
    clients: {
      matchAll: async () => tabs.map((url) => ({
        url,
        postMessage: (message, [port]) => {
          did.push(['sent', message.link])
          if (answers) port.postMessage('opened')
        },
        focus: async () => { did.push(['focus']) },
      })),
      openWindow: async (link) => { did.push(['open', link]) },
    },
  }
  vm.runInNewContext(source, {
    self, URL, MessageChannel, Promise, Date,
    setTimeout: (fn) => setTimeout(fn, answers ? 1000 : 5),
    clearTimeout,
    importScripts: (url) => {
      if (url.includes('messaging')) self.addEventListener('notificationclick', () => did.push(['firebase']))
    },
    firebase: { initializeApp() {}, messaging: () => ({ onBackgroundMessage() {} }) },
  })
  let stopped = false
  let work
  const event = {
    notification: { data, close() {} },
    stopImmediatePropagation: () => { stopped = true },
    waitUntil: (p) => { work = p },
  }
  for (const fn of listeners) { fn(event); if (stopped) break }
  await work
  return did
}

// What Firebase stores on a notification it displayed itself.
const shown = (link) => ({ FCM_MSG: { fcmOptions: { link }, data: { link } } })
const link = `${ORIGIN}/daily`

assert.deepEqual(await tap({ data: shown(link), tabs: [`${ORIGIN}/notes`] }), [['sent', link], ['focus']],
  'an open tab is sent the link, then focused')
assert.deepEqual(await tap({ data: shown(link), tabs: [`${ORIGIN}/notes`], answers: false }), [['sent', link], ['open', link]],
  'a tab that does not answer: the link opens in a new tab, and the one allowed focus was not spent')
assert.deepEqual(await tap({ data: shown(link) }), [['open', link]], 'no tab open: a new one')
assert.deepEqual(await tap({ data: { link: '/daily' } }), [['open', link]], 'a notification this worker drew itself')
assert.deepEqual(await tap({ data: undefined }), [['open', `${ORIGIN}/dashboard`]], 'no link: Home')
assert.deepEqual(await tap({ data: shown('https://example.com/x'), tabs: [`${ORIGIN}/notes`] }), [['open', 'https://example.com/x']],
  'another site never goes through the app router')

console.log('✓ a tapped push notification opens its page')
process.exit(0)
