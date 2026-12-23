// firebase-messaging-sw.js — background push handler (audit A5.3).
//
// FCM auto-registers this file at the origin root when the Messaging
// SDK initialises in the page. It runs in a Service Worker context with
// no DOM, no localStorage, no React. Its job: render the OS notification
// when a push arrives and the page is in the background or closed, and
// route the user to the right URL when they tap it.
//
// Config injection: this file contains __FIREBASE_*__ tokens that are
// substituted at build time by vite.config.js (see the
// firebaseMessagingSwConfig plugin). The substituted values are PUBLIC
// Firebase web-app identifiers — apiKey is not a secret per Firebase
// docs (security comes from rules, App Check, and OAuth). They mirror
// the values already inlined in the bundled JS the page serves.
//
// Co-existence with /sw.js (Workbox): that one is registered at scope `/`,
// this one under Firebase's own push scope, so it controls no page. They
// don't share state and have well-defined lifecycles — Workbox owns offline + asset caching, this SW owns push.
// Don't try to merge them; the two libraries fight over events.
//
// IMPORTANT: cannot use ES modules here (Firebase compat builds are
// required for SW context), and cannot reference import.meta.env.

// Tap-to-open. Registered BEFORE the Firebase scripts on purpose: Firebase adds
// its own notificationclick listener, which focuses any open ZedExams tab,
// never opens the link in it, and stops every listener after it.
//
// This worker does not control the page, so it cannot navigate the tab. It
// sends the link to the tab (src/app/NotificationLinkListener.jsx), which opens
// it through the router and answers. No answer in time (a tab still on an older
// version, or one the phone has frozen): a new tab opens at the link instead.
// Keep the wait well under a second: Firefox withdraws the right to open or
// focus a tab one second after the tap.
const LINK_ANSWER_MS = 600

function notificationLink(notification) {
  const data = (notification && notification.data) || {}
  const fcm = data.FCM_MSG || {}
  const link = data.link
    || (fcm.fcmOptions && fcm.fcmOptions.link)
    || (fcm.data && fcm.data.link)
    || '/dashboard'
  try {
    return new URL(link, self.location.origin).href
  } catch (_) {
    return `${self.location.origin}/dashboard`
  }
}

function askTabToOpen(client, link) {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(false), LINK_ANSWER_MS)
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(true) }
    client.postMessage(
      { type: 'OPEN_NOTIFICATION_LINK', link, expiresAt: Date.now() + LINK_ANSWER_MS },
      [channel.port2],
    )
  })
}

self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation()
  event.notification.close()
  const link = notificationLink(event.notification)
  event.waitUntil((async () => {
    if (new URL(link).origin === self.location.origin) {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const tab = tabs.find((c) => new URL(c.url).origin === self.location.origin)
      // Ask first, focus after: a browser allows one focus() or openWindow()
      // per tap, so a tab that did not answer must not have used it up.
      if (tab && await askTabToOpen(tab, link)) return tab.focus()
    }
    return self.clients.openWindow(link)
  })())
})

importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: '__FIREBASE_API_KEY__',
  authDomain: '__FIREBASE_AUTH_DOMAIN__',
  projectId: '__FIREBASE_PROJECT_ID__',
  storageBucket: '__FIREBASE_STORAGE_BUCKET__',
  messagingSenderId: '__FIREBASE_MESSAGING_SENDER_ID__',
  appId: '__FIREBASE_APP_ID__',
})

const messaging = firebase.messaging()

// Background message handler. Fires when a push arrives and the tab is
// not in focus. The Cloud Function (A5.2) sends `notification` payload
// alongside `webpush` config, which the browser auto-renders for us —
// but Chrome on Android specifically REQUIRES a service-worker
// onBackgroundMessage handler to be registered (otherwise the push
// silently fails to render). For data-only payloads we render the
// notification ourselves so they still surface.
messaging.onBackgroundMessage((payload) => {
  if (!payload) return
  // Skip if the notification payload is set — the browser already
  // auto-rendered it. Just log for debugging.
  if (payload.notification) return
  const data = payload.data || {}
  const title = data.title || 'ZedExams'
  const body = data.body || "Time for today's quiz!"
  const link = data.link || '/dashboard'
  self.registration.showNotification(title, {
    body,
    icon: '/zedexams-logo.png?v=4',
    badge: '/zedexams-logo.png?v=4',
    // Collapse onto the previous same-topic notification rather than stacking a
    // separate one — an un-collapsed pile is what Chrome flags as "possible
    // spam". The sender puts the topic tag on data.tag (see buildFcmPayload).
    tag: data.tag || 'zedexams-general',
    data: { link },
  })
})

// Standard SW lifecycle: take control on first install so a returning
// user doesn't have to refresh twice for the new handler to bind.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
