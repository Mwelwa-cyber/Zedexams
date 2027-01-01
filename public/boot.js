/*
 * Boot scripts, externalised from index.html so the Content-Security-Policy can
 * drop 'unsafe-inline' from script-src (an injected inline <script> would
 * otherwise still execute). This file ships verbatim from public/ — Vite copies
 * it as-is with no minification or hashing — so a plain script-src 'self'
 * covers it, with no fragile per-build hash to maintain.
 *
 * Runs, in order, at the top of <body> (a matching
 * <link rel="preload" as="script" href="/boot.js"> in <head> starts the
 * download during head parse, so the render-blocking <script> resolves near-
 * instantly and the boot skeleton still paints fast):
 *   1. Pre-paint theme guard — mirrors ThemeContext, avoids a palette flash
 *      before React mounts.
 *   2. Google Fonts promotion — replaces the inline onload="this.media='all'"
 *      that kept the font stylesheet non-render-blocking.
 *   3. Boot watchdog (white-screen guard) — replaces the inline onclick
 *      handlers in the recovery UI with addEventListener.
 */
(function () {
  // 1. Pre-paint theme guard. CSS :root defaults to the Sky palette, so without
  //    this the body would flash blue before React mounts and applies the
  //    saved/brand-default theme. Mirror ThemeContext: saved choice, else the
  //    'oatmeal' brand default.
  //    `retired` covers the two palettes removed in 2026-07: their CSS is
  //    gone, so a device still holding one of those ids would paint with no
  //    palette at all. ThemeContext rewrites the stored key once React
  //    mounts; this only has to survive the first frame, so it maps and does
  //    not write.
  //    The palette is DERIVED from a stored MODE (light / dark / system) and
  //    the chosen light palette. 'system' seeds from the OS colour scheme —
  //    midnight when dark — and is what a visitor who has never answered is
  //    in. An explicit light or dark answer outranks the OS.
  //
  //    That third state is the fix for "dark mode keeps coming back": with
  //    only "a saved palette" or "nothing", the ONLY way to say "always
  //    light" was a key that any fresh context lacked — a second browser,
  //    Incognito, a cleared profile, the signed-out site before auth
  //    resolves — so the OS answered instead, on every cold start, forever.
  //    The seed is still never WRITTEN; what is written now is the ANSWER.
  //    ThemeContext.readStoredThemeState mirrors this exactly;
  //    test:reading-theme-mirror fails if the two drift. Midnight also gets
  //    the `dark` class on <html> pre-paint, so native controls
  //    (color-scheme) match from the first frame.
  var resolvedReadingTheme = 'oatmeal';
  var prefersReadingDark = false;
  // 0. Always-light pages (sign-in / sign-up). Mirrors
  //    src/contexts/lightPinnedRoutes.js — test:light-pinned-routes fails if
  //    the two lists drift. Neither theme is allowed to paint dark here, and
  //    `only light` opts the page out of the browser's automatic darkening.
  var lightPinnedPage = false;
  try {
    var pinPath = location.pathname.length > 1
      ? location.pathname.replace(/\/+$/, '')
      : location.pathname;
    lightPinnedPage = ['/login', '/register', '/auth/action', '/verify-email']
      .indexOf(pinPath) !== -1;
    if (lightPinnedPage) {
      document.documentElement.classList.add('light-pinned');
      var schemeMeta = document.querySelector('meta[name="color-scheme"]');
      if (schemeMeta) schemeMeta.setAttribute('content', 'only light');
    }
  } catch (e) {}
  try {
    var prefersDark = false;
    try {
      prefersDark = !!(window.matchMedia
        && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {}
    var legacy = { light: 'sky', warm: 'oatmeal', dark: 'midnight' };
    var retired = { lavender: 'sky', vivid: 'solar' };
    var ids = ['oatmeal', 'sky', 'solar', 'midnight'];
    var norm = function (v) {
      v = legacy[v] || retired[v] || v;
      return ids.indexOf(v) !== -1 ? v : null;
    };
    var saved = norm(localStorage.getItem('examprep:theme'));

    // THE MODE. An explicit light/dark answer outranks the OS; 'system' asks
    // it. A device with no mode stored has one INFERRED from its saved
    // palette, which is the migration that carries an existing choice across
    // (readingThemeCore.inferReadingThemeMode). Nothing saved at all is
    // genuinely unanswered and follows the OS, exactly as it always has,
    // except in an Android app that was installed new: that one opens light
    // until somebody chooses (owner, 29 Dec 2026). A new install is an app
    // with nothing at all in its storage. This key is the only thing this file
    // writes about themes, and it is not a choice
    // (readingThemeCore.unansweredReadingThemeMode).
    var native = window.Capacitor;
    if (localStorage.length === 0 && native && native.isNativePlatform && native.isNativePlatform()) {
      localStorage.setItem('examprep:appStartsLight', '1');
    }
    var unanswered = localStorage.getItem('examprep:appStartsLight') === '1' ? 'light' : 'system';
    var modes = ['light', 'dark', 'system'];
    var mode = localStorage.getItem('examprep:themeMode');
    if (modes.indexOf(mode) === -1) {
      mode = saved ? (saved === 'midnight' ? 'dark' : 'light') : unanswered;
    }

    // WHICH light palette the answer means. The `lhx:last-light-theme` key is
    // the retired per-device copy the learner surfaces each kept; read once so
    // a device already remembering Sky keeps Sky.
    var isLight = function (v) { return v && v !== 'midnight' ? v : null; };
    var light = isLight(norm(localStorage.getItem('examprep:lightTheme')))
      || isLight(norm(localStorage.getItem('lhx:last-light-theme')))
      || isLight(saved)
      || 'oatmeal';

    var resolved = mode === 'dark'
      ? 'midnight'
      : (mode === 'light' ? light : (prefersDark ? 'midnight' : light));
    if (lightPinnedPage && resolved === 'midnight') resolved = light;
    document.body.classList.add('theme-' + resolved);
    if (resolved === 'midnight') document.documentElement.classList.add('dark');
    // Both read by the workspace guard below. Assigned here rather than read
    // off the block's own vars so a throw above leaves them at the light
    // defaults instead of `undefined`.
    resolvedReadingTheme = resolved;
    prefersReadingDark = prefersDark;
  } catch (e) {
    document.body.classList.add('theme-oatmeal');
  }

  // 1a. Saved text size, contrast, motion and reading font (Settings >
  //     Appearance / Accessibility). Same key and attributes as
  //     src/utils/accessibility.js, which main.jsx loads and which rewrites
  //     them; accessibility.spec.js fails if the two drift. The colour-blind
  //     filter is left to that module: it has to add the SVG filter first.
  try {
    var a11y = JSON.parse(localStorage.getItem('zedexams:a11y:v1') || 'null');
    if (a11y && typeof a11y === 'object') {
      var a11yBody = document.body;
      a11yBody.setAttribute('data-a11y-motion', a11y.reducedMotion === true ? 'reduced' : 'normal');
      a11yBody.setAttribute('data-a11y-contrast', a11y.highContrast === true ? 'high' : 'normal');
      a11yBody.setAttribute('data-a11y-font',
        ['small', 'medium', 'large'].indexOf(a11y.fontScale) !== -1 ? a11y.fontScale : 'medium');
      a11yBody.setAttribute('data-a11y-dyslexia', a11y.dyslexiaFont === true ? 'on' : 'off');
    }
  } catch (e) {}

  // 1b. Pre-paint TEACHER workspace theme guard. Separate from the learner
  //     palette above: that one is a body class, this one is `data-theme` on
  //     <html> driving the --zt-* tokens (src/index.css). Mirrors
  //     src/contexts/teacherThemeCore.js — keep the id list and the default in
  //     step with it; test:teacher-theme-boot fails if they drift.
  //
  //     This lives here rather than as an inline <script> in index.html's
  //     <head> (which is where a theme guard normally goes) because the CSP
  //     deliberately has no 'unsafe-inline' in script-src — see the header
  //     comment. boot.js is render-blocking at the top of <body> and is
  //     preloaded in <head>, so it still runs before first paint and there is
  //     no flash of the default theme.
  //     No saved choice → the OS colour scheme, EXCEPT that a light reading
  //     palette vetoes it. Mirrors readingThemeCore.seededWorkspaceDarkness /
  //     teacherThemeStore.readInitial; never written.
  //
  //     Both halves of that are load-bearing and they are not symmetric:
  //
  //     • The veto is the fix. `html[data-theme='night'] body` in index.css
  //       restates every reading token in dark and OUTRANKS `body.theme-<id>`,
  //       so seeding 'night' from the OS alone overrode a learner's chosen
  //       light palette on any browser with no keys written — a second
  //       browser, Incognito, a fresh profile — and no learner-facing control
  //       could clear it.
  //     • The OS still decides the dark case. Reading `resolved ===
  //       'midnight'` on its own (as this did between #2524 and #2535) turned
  //       the workspace dark for anyone whose account had recorded Midnight,
  //       on every browser and whatever their OS said — teachers included.
  try {
    var teacherDark = resolvedReadingTheme === 'midnight' && prefersReadingDark;
    var teacherIds = ['terracotta', 'miombo', 'copperbelt', 'night'];
    var savedTeacher = localStorage.getItem('zedexams-theme');
    if (teacherIds.indexOf(savedTeacher) === -1) {
      // Same migration as teacherThemeStore: the retired per-device dashboard
      // toggle counts as a saved dark choice.
      savedTeacher = localStorage.getItem('zedexams:tdv2-theme') === 'dark'
        ? 'night'
        : (teacherDark ? 'night' : 'terracotta');
    }
    // teacherIds[0] is the default workspace theme (terracotta).
    if (lightPinnedPage && savedTeacher === 'night') savedTeacher = teacherIds[0];
    document.documentElement.setAttribute('data-theme', savedTeacher);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'terracotta');
  }

  // 2. Promote the deferred Google Fonts stylesheet from media="print" to "all"
  //    once it loads (replaces the inline onload attribute on #zed-fonts). If
  //    it already loaded before this ran, promote immediately.
  try {
    var fontCss = document.getElementById('zed-fonts');
    if (fontCss) {
      var promote = function () { fontCss.media = 'all'; };
      if (fontCss.sheet) promote();
      else fontCss.addEventListener('load', promote);
    }
  } catch (e) {}

  // 2.5 LCP hero preload — ONLY on the public landing route ('/').
  //     The marketing hero image is the LCP element, but it lives inside the
  //     lazy Marketing chunk, so the browser can't discover its URL until the
  //     eager JS bundle parses + React mounts + Marketing renders — which is
  //     what pushed real-user mobile LCP to ~13s. Injecting a high-priority
  //     preload here (boot.js runs during early body parse, before the JS
  //     bundle) starts the image download in parallel with the JS. Gated to '/'
  //     so we preload ONLY the true LCP resource and never waste bytes on
  //     /login, /papers, etc. Idempotent + failure-safe.
  try {
    //     Wide screens only: below 1024px the photo sits under the hero text
    //     and the LCP is that text, so a high-priority photo download there
    //     only competes with the app code (PageSpeed, Dec 2026). The srcset
    //     and sizes match the desktop <img> in Marketing.jsx so the browser
    //     reuses this download instead of fetching a second size.
    //     Not in the Android app: there "/" is a small welcome screen.
    var app = window.Capacitor;
    if (location.pathname === '/' && !(app && app.isNativePlatform && app.isNativePlatform())
        && !document.getElementById('zed-hero-preload')
        && window.matchMedia && window.matchMedia('(min-width: 1024px)').matches) {
      var heroLink = document.createElement('link');
      heroLink.id = 'zed-hero-preload';
      heroLink.rel = 'preload';
      heroLink.as = 'image';
      heroLink.href = '/images/hero/teacher-learner-photo.webp';
      heroLink.setAttribute('imagesrcset',
        '/images/hero/teacher-learner-photo-640.webp 640w, ' +
        '/images/hero/teacher-learner-photo-960.webp 960w, ' +
        '/images/hero/teacher-learner-photo.webp 1280w');
      heroLink.setAttribute('imagesizes', '64vw');
      heroLink.setAttribute('fetchpriority', 'high');
      document.head.appendChild(heroLink);
    }
  } catch (e) {}

  // 3. Boot watchdog (white-screen guard). If anything throws while the app is
  //    starting up — before React's <ErrorBoundary> has mounted — this replaces
  //    the blank #root with a recoverable message. main.jsx sets
  //    window.__ZED_APP_MOUNTED__ once it renders, so a successful (even slow)
  //    boot never trips it. That flag is the only proof the app started: a
  //    prerendered page also puts children in #root, before any script ran.
  var HARD_TIMEOUT = 12000; // silent-hang backstop (slow ZM mobile networks)
  var ERROR_GRACE = 2000;   // wait after a boot error in case React still recovers
  var shown = false;
  function appMounted() {
    return !!window.__ZED_APP_MOUNTED__;
  }
  // A prerendered page is readable before (and without) the app: anything in
  // #root other than the inline boot skeleton. It is kept, not replaced.
  function hasPrerenderedPage(root) {
    for (var i = 0; i < root.children.length; i++) {
      if (root.children[i].id !== 'zed-boot-skeleton') return true;
    }
    return false;
  }
  // What a learner saved for offline is never cleared: it is not app code, and
  // it cannot be fetched again without internet. Mirrors SAVED_CONTENT_CACHES
  // in src/utils/swRecovery.js (test:sw-recovery fails if they differ).
  var SAVED_CONTENT_CACHES = ['note-diagrams', 'zx-note-audio-v1', 'zx-lesson-voices-v1', 'zx-blop-voices-v1', 'zedexams-papers-offline', 'zx-app-files-v1', 'zx-teacher-books-saved-v1'];
  window.zedClearCacheReload = function () {
    var done = function () { location.reload(); };
    // No internet: there is no fresh copy to replace the one on the device.
    if (navigator.onLine === false) { done(); return; }
    try {
      var jobs = [];
      if ('serviceWorker' in navigator) {
        jobs.push(
          navigator.serviceWorker.getRegistrations()
            .then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })
            .catch(function () {})
        );
      }
      if (window.caches && caches.keys) {
        jobs.push(
          caches.keys()
            .then(function (ks) {
              return Promise.all(ks.map(function (k) {
                return SAVED_CONTENT_CACHES.indexOf(k) === -1 ? caches.delete(k) : false;
              }));
            })
            .catch(function () {})
        );
      }
      Promise.all(jobs).then(done, done);
    } catch (e) { done(); }
  };
  // Below this Chrome the app's code cannot even be read, so Reload is no help.
  // Same number as scripts/lib/cssBuildTarget.mjs and android.minWebViewVersion
  // in capacitor.config.json (test:boot-watchdog holds the three together).
  var OLDEST_CHROME = 80;
  var chrome = /Chrome\/(\d+)/.exec(navigator.userAgent);
  var oldChrome = !!chrome && Number(chrome[1]) < OLDEST_CHROME;
  // Inside an Android app the pages are drawn by a separate free app.
  var viewer = /; wv\)/.test(navigator.userAgent) ? 'Android System WebView' : 'Chrome';
  function showFallback() {
    if (shown || appMounted()) return;
    shown = true;
    // The app's opening screen would cover the message for up to ten seconds.
    if (window.ZedSplash) window.ZedSplash.hide();
    var root = document.getElementById('root');
    if (!root) return;
    if (hasPrerenderedPage(root)) showNotice(root);
    else showCard(root);
    // Wire the recovery buttons via addEventListener (the inline onclick
    // handlers these replace are what forced script-src 'unsafe-inline').
    var reloadBtn = document.getElementById('zed-fallback-reload');
    if (reloadBtn) reloadBtn.addEventListener('click', function () { location.reload(); });
    var clearBtn = document.getElementById('zed-fallback-clear');
    if (clearBtn) clearBtn.addEventListener('click', function () { window.zedClearCacheReload(); });
  }
  // Over a prerendered page: a bar at the bottom. It sits inside #root so that
  // React clears it with the rest if the app does start late.
  function showNotice(root) {
    var bar = document.createElement('div');
    bar.setAttribute('role', 'alert');
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;padding:0.9rem 1rem;background:#FDF6EC;border-top:1px solid #CBD5E1;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1A1F2E;text-align:center;';
    bar.innerHTML =
      '<p style="margin:0 0 0.6rem;font-weight:700;">We could not finish loading ZedExams' +
        (oldChrome ? '. Update ' + viewer + ' in the Play Store, then open ZedExams again.' : '') + '</p>' +
      '<button type="button" id="zed-fallback-reload" style="cursor:pointer;border:0;border-radius:0.625rem;padding:0.7rem 1.25rem;margin:0 0.375rem;font-weight:700;font-size:0.95rem;color:#fff;background:#B95C3A;">Reload</button>' +
      '<button type="button" id="zed-fallback-clear" style="cursor:pointer;border:1px solid #CBD5E1;border-radius:0.625rem;padding:0.7rem 1.25rem;margin:0 0.375rem;font-weight:700;font-size:0.95rem;color:#1A1F2E;background:#fff;">Clear cache &amp; reload</button>';
    root.appendChild(bar);
  }
  function showCard(root) {
    root.innerHTML =
      '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:2rem;background:#FDF6EC;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1A1F2E;text-align:center;">' +
        '<div style="max-width:480px;">' +
          '<h1 style="font-size:1.5rem;font-weight:800;margin:0 0 0.5rem;">We could not finish loading ZedExams</h1>' +
          '<p style="margin:0 0 1.25rem;line-height:1.5;color:#4B6280;">' + (oldChrome
            ? viewer + ' on this phone is too old for ZedExams. Update ' + viewer + ' in the Play Store (it is free), then open ZedExams again.'
            : 'This is usually a temporary loading or cached-version problem. Reloading the page fixes it most of the time.') + '</p>' +
          '<div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;margin-bottom:1.25rem;">' +
            '<button type="button" id="zed-fallback-reload" style="cursor:pointer;border:0;border-radius:0.625rem;padding:0.7rem 1.25rem;font-weight:700;font-size:0.95rem;color:#fff;background:#B95C3A;">Reload</button>' +
            '<button type="button" id="zed-fallback-clear" style="cursor:pointer;border:1px solid #CBD5E1;border-radius:0.625rem;padding:0.7rem 1.25rem;font-weight:700;font-size:0.95rem;color:#1A1F2E;background:#fff;">Clear cache &amp; reload</button>' +
          '</div>' +
          '<p style="margin:0;font-size:0.875rem;color:#4B6280;">Still stuck? Email <a href="mailto:support@zedexams.com" style="color:#AA5435;font-weight:700;">support@zedexams.com</a> or WhatsApp <a href="https://wa.me/260977740465" style="color:#AA5435;font-weight:700;">+260 977 740 465</a>.</p>' +
        '</div>' +
      '</div>';
  }
  function onBootError(event) {
    if (appMounted()) return;
    // A picture or the Google font that did not load says nothing about the
    // app. Prerendered pages have both, so this is not rare.
    var target = event && event.target;
    if (target && (target.tagName === 'IMG' || target.id === 'zed-fonts')) return;
    setTimeout(function () { if (!appMounted()) showFallback(); }, ERROR_GRACE);
  }
  // Capture-phase catches failed <script>/<link> loads (e.g. a stale-SW
  // ChunkLoadError) as well as thrown errors.
  window.addEventListener('error', onBootError, true);
  window.addEventListener('unhandledrejection', onBootError);
  window.addEventListener('load', function () {
    setTimeout(function () { if (!appMounted()) showFallback(); }, HARD_TIMEOUT);
  });
})();
