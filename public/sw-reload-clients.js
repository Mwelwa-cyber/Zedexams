/*
 * sw-reload-clients.js — imported into the generated Workbox service worker
 * (see vite.config.js → workbox.importScripts). Runs in service-worker scope.
 *
 * Purpose: heal devices frozen on an OLD precached bundle. registerType
 * 'autoUpdate' + skipWaiting + clientsClaim already make a new SW activate and
 * take control at once, but the page that's *currently rendered* keeps showing
 * the old assets until something reloads it — and a page running a bundle old
 * enough won't reload itself. That mismatch is exactly why the live site
 * appeared to "revert" (old study-plan card, removed admin previews) for
 * returning users.
 *
 * When a newly-installed SW activates as an UPDATE (it is replacing an
 * existing worker), notify every open tab so it can reload onto the
 * freshly-activated precache at a safe moment.  We do NOT call
 * client.navigate() directly here because that is a hard, immediate reload
 * that interrupts any in-progress async operation (e.g. a document-quiz
 * import that may take 15-30 s on a slow connection).  Instead we
 * postMessage({ type: 'SW_RELOAD_REQUEST' }) so the page can schedule the
 * reload after its current operation finishes.  The page's usePwaUpdate hook
 * receives this message and surfaces the existing "New version available"
 * prompt; users on frozen old tabs will still cross over — just gracefully.
 *
 * It also keeps the pages this person uses ready across an update (keepUsedPages
 * below): the install holds only what a visitor or learner can open, and a
 * teacher's own pages are saved as they are used (scripts/lib/swStaffFiles.mjs).
 *
 * A first-ever install (no prior worker) is skipped so a brand-new visitor
 * never sees a redundant prompt. Any failure is swallowed — a messaging
 * hiccup must never wedge SW activation.
 */
(function () {
  // Captured during install: a truthy active worker means this SW is
  // replacing an existing one (an update), not a first-time install. Read at
  // install time because by activate the registration's active worker is us.
  var replacingExisting = false

  self.addEventListener('install', function (event) {
    try {
      replacingExisting = Boolean(self.registration && self.registration.active)
    } catch (e) {
      replacingExisting = false
    }
    event.waitUntil(within(KEEP_PAGES_MS, keepUsedPages()))
  })

  // The files saved as they are used: the `app-assets` rule in vite.config.js.
  var USED = 'app-assets'
  // This build's own list, written by scripts/lib/swStaffFiles.mjs.
  var LIST = '/app-files.json'
  var KEEP_PAGES_MS = 60000

  function within(ms, promise) {
    var timer
    return Promise.race([promise, new Promise(function (done) { timer = setTimeout(done, ms) })])
      .catch(function () {})
      .then(function () { clearTimeout(timer) })
  }

  // The same page in any build: /assets/Foo-a1B2c3D4.js -> Foo.js
  function pageName(path) {
    return path.replace(/^.*\//, '').replace(/-[\w-]{8}(\.\w+)$/, '$1')
  }

  async function save(cache, path) {
    if (await cache.match(path)) return
    // The version being replaced may hold the very same file. Take it from
    // there while it is still here: activating this one clears it away.
    var response = (await caches.match(path)) || (await fetch(path))
    // A missing file is answered with the app page, which is not a script.
    var type = response.headers.get('content-type') || ''
    if (response.ok && !/html/.test(type)) await cache.put(path, response)
  }

  // One at a time: this runs behind a page somebody is reading.
  async function saveAll(cache, paths) {
    for (var path of paths) await save(cache, path).catch(function () {})
  }

  // What the pages these files belong to need in this build. Somebody who has
  // used one teacher page also gets the few a teacher starts from.
  function filesFor(list, used, teacher) {
    var names = new Set(used.map(pageName))
    if (teacher || names.has('TeacherLayout.js')) list.teacher.forEach(function (name) { names.add(name) })
    var wanted = new Set()
    names.forEach(function (name) {
      (list.pages[name] || []).forEach(function (place) { wanted.add('/' + list.files[place]) })
    })
    return wanted
  }

  // Before the new version takes over, save its copy of every page in USED, so
  // a teacher who loses the connection right after an update still has them.
  // Then drop copies older than the version now in use: an open tab may still
  // want that one.
  async function keepUsedPages() {
    var cache = await caches.open(USED)
    var previous = await cache.match(LIST)
    var kept = previous ? (await previous.json()).files : null
    var answer = await fetch(LIST, { cache: 'no-store' })
    var copy = answer.clone()
    var list = await answer.json()
    var saved = (await cache.keys()).map(function (request) { return new URL(request.url).pathname })
      .filter(function (path) { return path.indexOf('/assets/') === 0 })
    // The worker before this one saved every page for everybody, and kept no
    // note of who used which. An open teacher page is how we know.
    var open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    var teacher = open.some(function (client) { return /^\/teacher(\/|$)/.test(new URL(client.url).pathname) })
    await saveAll(cache, filesFor(list, saved, teacher))
    if (kept) {
      var known = new Set(kept.concat(list.files).map(function (file) { return '/' + file }))
      await Promise.all(saved.filter(function (old) { return !known.has(old) })
        .map(function (old) { return cache.delete(old) }))
    }
    await cache.put(LIST, copy)
  }

  // The very first visit runs before this worker is in charge, so the page
  // tells it which files it loaded (src/hooks/usePwaUpdate.js). Only the ones
  // on the list, which the install did not save, are kept. The teacher menu
  // sends one too, with `teacher` (src/utils/swFirstInstall.js).
  self.addEventListener('message', function (event) {
    // Only our own pages can reach this worker; an old browser may leave this empty.
    if (event.origin && event.origin !== self.location.origin) return
    if (!event.data || event.data.type !== 'KEEP_FILES' || !Array.isArray(event.data.paths)) return
    event.waitUntil((async function () {
      var cache = await caches.open(USED)
      var list = await (await cache.match(LIST)).json()
      // Addresses come from this build's own list, never from the message.
      var asked = new Set(event.data.paths)
      var paths = list.files.map(function (file) { return '/' + file })
        .filter(function (path) { return asked.has(path) })
      await saveAll(cache, paths)
      await saveAll(cache, filesFor(list, paths, event.data.teacher === true))
    })().catch(function () {}))
  })

  // The first Storage picture cache kept unreadable copies for 30 days (see
  // scripts/lib/swStorageCache.mjs, which now writes to a new cache). Its
  // entries can't be repaired, so drop it.
  self.addEventListener('activate', function (event) {
    event.waitUntil(caches.delete('firebase-storage').catch(function () {}))
  })

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      (async function () {
        try {
          await self.clients.claim()
          // Only notify when crossing over from a previous build.
          if (!replacingExisting) return
          var windows = await self.clients.matchAll({ type: 'window' })
          await Promise.all(
            windows.map(function (client) {
              // Ask the page to reload at a safe moment rather than
              // navigating immediately — prevents interrupting long-running
              // async operations such as document-quiz imports.
              return client.postMessage({ type: 'SW_RELOAD_REQUEST' })
                .catch(function () {})
            })
          )
        } catch (e) {
          // Never let a reload failure block activation.
        }
      })()
    )
  })
})()
