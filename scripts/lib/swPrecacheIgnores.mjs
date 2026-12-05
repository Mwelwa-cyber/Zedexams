/**
 * Files the service worker must NOT precache.
 *
 * Everything the precache matches is downloaded on first install by EVERY
 * visitor, on whatever data plan they have, before the app is offline-ready.
 * So an entry here is a file most installs never use. Each one stays
 * reachable: same-origin scripts/styles fall to the `app-assets` runtime
 * cache on first use, note diagrams to `note-diagrams`, and everything else
 * is simply fetched from Hosting when it is asked for.
 *
 * Kept out of vite.config.js so the globs are testable without booting Vite
 * (npm run test:sw-precache-ignores), the same reason swNavigateFallback.mjs
 * exists.
 */
export const PRECACHE_GLOB_IGNORES = [
  // pdfjs-* (~1.74 MB — legacy PDF.js core + its worker in one lazy chunk,
  // see src/utils/pdfjsLoader.js) — PDF viewers only. No separate pdf.worker
  // asset ships any more; its pattern stays as a guard in case a workerSrc
  // path ever comes back.
  '**/pdf.worker*.{js,mjs}',
  '**/pdfjs-*.js',
  // docx-vendor-* — teacher Word export only.
  '**/docx-vendor-*.js',
  // pdf-vendor-* — jsPDF/html2canvas, teacher PDF export only.
  '**/pdf-vendor-*.js',
  // Study-note diagrams, runtime-cached on first view.
  '**/notes/*.png',
  // Vendored html-docx converter, fetched on demand.
  '**/studio/vendor/**',
  // KaTeX ships every face in three formats and its @font-face lists woff2
  // FIRST. Every browser the app supports (Android WebView included) takes
  // woff2 and never requests the other two, so precaching .woff + .ttf put
  // ~800 kB of fonts nobody downloads on every install. If an engine ever
  // does fall through to them, they load from the network as normal.
  '**/KaTeX_*.woff',
  '**/KaTeX_*.ttf',
  // Referenced only by the password-reset EMAIL (functions/index.js), which
  // loads it from https://zedexams.com — never by the app itself.
  '**/password-reset-logo.png',
]
