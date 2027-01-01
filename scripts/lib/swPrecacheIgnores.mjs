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
  // Teacher and admin screens are not listed here: swStaffFiles.mjs works
  // them out from the build. These two are data files that share no page
  // name with the screen that opens them, kept as a second lock. (The
  // Teacher's Guides are no longer files of the site: the server sends them.)
  '**/seedImport-*.js',
  '**/heldNotes-*.js',
  // Zedphonics (src/features/zedphonics): few visitors open it, and it has its own
  // reading font. Whoever does gets them then.
  '**/Zedphonics-*.{js,css}',
  '**/andika-*.woff2',
  // The part that draws Puff in the notes (src/shared/characters/puff): notes only.
  '**/puffPlayer-*.js',
  // Blop's walk, for a tablet that is turned, and the parts it shares with Puff.
  '**/blopWalk-*.js',
  '**/{puffParts,puffFigureCore}-*.js',
  // A guided lesson (src/features/guidedLessons): its page and player, and each
  // lesson's words. Whoever opens one gets them then. The Lessons tab is in the
  // Notes page's own file.
  '**/GuidedLessonPage-*.{js,css}',
  '**/{verbs,digestive,friends}-*.js',
  // Which bytes of Blop's recordings are which line (src/features/blopWelcome): needed only with them.
  '**/welcome-*.js',
  // The part that moves Zing in quizzes, past papers and games. Offline, its still
  // picture stands there.
  '**/zingPlayer-*.js',
  // Referenced only by the password-reset EMAIL (functions/index.js), which
  // loads it from https://zedexams.com — never by the app itself.
  '**/password-reset-logo.png',
  // The PNG logos are for browsers without WebP, emails and pushes; the app
  // draws the small WebP ones, which vite.config.js adds to the list.
  '**/zedexams-logo*.png',
  // The phone asks for these itself, once, when ZedExams is put on its home screen.
  '**/icons/*{512,180}.png',
  // The Android app's own page for a phone that is too old; the site never opens it.
  '**/app-cannot-start.html',
  // The Android app's first screen when nobody is signed in; the site never shows it.
  '**/AppWelcome-*.{js,css}',
  // Visit counting, loaded only after someone says yes to it.
  '**/posthog-vendor-*.js',
  // The old studio's scripts, which no page of the app loads. Its lesson.css
  // is still used, and stays.
  '**/studio/*.js',
]
