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
  // Teacher- and admin-only screens. Every visitor's phone downloaded these
  // on first install and again after each deploy that changed them — about
  // 2.5 MB before compression, most of it on learners' phones that never
  // open them. On a weak connection that background download competes with
  // the pages the learner is actually waiting for. A teacher's or admin's
  // first online visit caches each one through the app-assets runtime rule
  // in vite.config.js, so later visits still work offline.
  //   seedImport — Admin › Notes "Import Grade-7 set" and its auto-sync (admins)
  //   TeacherNotesGuides, AssessmentStudio, LessonPlanStudio,
  //   ClassTimetableStudio — teacher studio routes (src/app/routes/teacherRoutes.jsx)
  '**/seedImport-*.js',
  '**/TeacherNotesGuides-*.js',
  // The Teacher's Guides themselves, one file per group of topics, named by
  // subject in src/features/notes/guides/data, and what the page loads on a tap.
  '**/{eng,math,sci,soc}_[0-9a-z]*-*.js',
  '**/heldNotes-*.js',
  '**/QuizPreview-*.js',
  '**/noteQuizToPdf-*.js',
  '**/SyllabiLibrary-*.js',
  '**/AssessmentStudio-*.js',
  '**/LessonPlanStudio-*.js',
  '**/ClassTimetableStudio-*.js',
  // Zedphonics (src/features/zedphonics) — admin-only while it is being
  // built, with its own reading font. Take these out when learners get it.
  '**/Zedphonics-*.{js,css}',
  '**/andika-*.woff2',
  // Referenced only by the password-reset EMAIL (functions/index.js), which
  // loads it from https://zedexams.com — never by the app itself.
  '**/password-reset-logo.png',
]
