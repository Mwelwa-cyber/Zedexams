import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Which of the built files every visitor's phone saves when the service worker
 * is installed, and which wait until someone opens the page that needs them.
 *
 * The install used to save the whole app: about 5.6 MB of data, again in part
 * after every deploy, on phones that will never open a teacher's studio. Now it
 * saves what a visitor and a learner can open, worked out from the build
 * itself: everything the app reaches WITHOUT passing through a staff screen's
 * lazy import. A part only staff screens use is therefore left out by itself,
 * and one a learner page also needs stays in, whatever either is called.
 *
 * A file left out is saved the first time it is used (the `app-assets` rule in
 * vite.config.js), so a teacher's own pages open offline too. `appFilesList` is
 * what keeps that true across an update: see public/sw-reload-clients.js.
 */

/** Lazy screens (and parts) that only a teacher or an admin opens. */
export const STAFF_SCREENS = new RegExp('/src/(?:' + [
  'app/(?:guards/LockedStudio|routes/TeacherNotFound)\\.jsx$',
  // a whole feature
  'features/(?:admin[A-Z]\\w*|agentsConsole|assessmentStudio|classList|classTimetable|companyHQ|curriculumBrowsers|dashboardV2|flashcards'
    + '|homework|lessonPlanStudio|markSchedule|quizEditor|recordOfWork|register|rubric|sba|schemeOfWork'
    + '|studioFeedback|teacher[A-Z]\\w*|templateBank|uiAudit|visualStudio|weeklyForecast|worksheet|zedphonics)/',
  // a staff page inside a learner's feature
  'features/\\w+/(?:pages|components)/(?:Admin\\w*|\\w+Admin|\\w*Editor|LessonDashboard|ReaderPreview|TeacherNotesGuides|NotesSeedAutoSync)\\.jsx?$',
].join('|') + ')')

/** Admins need a connection for anything they do, so nothing of theirs is kept ready. */
const ADMIN_FEATURES = /\/src\/features\/(?:admin[A-Z]\w*|agentsConsole|companyHQ|uiAudit|zedphonics)\//
const ADMIN_FILES = /\/(?:Admin\w*|\w+Admin|NotesSeedAutoSync)\.jsx?$/
const isAdminScreen = (id) => ADMIN_FEATURES.test(id) || ADMIN_FILES.test(id)

/**
 * The pages a teacher keeps ready from the first visit, so an update never
 * leaves them with nothing but the page that was open: the menu, Home, the
 * library with a saved document, the classes, the test papers and the calendar.
 */
const TEACHER_START = ['TeacherLayout.js', 'TeacherDashboardLive.js', 'TeacherLibrary.js', 'LibraryItemDetail.js',
  'ClassRegisterList.js', 'ClassRegisterDetail.js', 'AssessmentList.js', 'SchoolCalendar.js']

/** `assets/Foo-a1B2c3D4.js` → `Foo.js`: the same page in any build. */
export function pageName(file) {
  return file.replace(/^.*\//, '').replace(/-[\w-]{8}(\.\w+)$/, '$1')
}

/**
 * @param {Array<{file: string, module?: string|null, entry?: boolean, imports?: string[], lazy?: string[], css?: string[]}>} chunks
 */
export function reachable(chunks, closed) {
  const byFile = new Map(chunks.map((c) => [c.file, c]))
  const files = new Set()
  const queue = chunks.filter((c) => c.entry).map((c) => c.file)
  while (queue.length) {
    const file = queue.pop()
    const chunk = byFile.get(file)
    if (!chunk || files.has(file)) continue
    files.add(file)
    for (const css of chunk.css || []) files.add(css)
    queue.push(...(chunk.imports || []))
    queue.push(...(chunk.lazy || []).filter((f) => !closed.test(byFile.get(f)?.module || '')))
  }
  return files
}

/** The built files a visitor or a learner can need. */
export const learnerFiles = (chunks) => reachable(chunks, STAFF_SCREENS)

/**
 * What the worker reads at an update (public/sw-reload-clients.js):
 *   files  every script and style that is not in the install, so copies from
 *          older builds can be dropped;
 *   pages  for each of them that a teacher or learner may have used, the files
 *          that page needs which are not in the install either, as places in
 *          `files` (written out, the list was 94 KB);
 *   teacher  the pages in TEACHER_START.
 *
 * @param {Set<string>} saved  files in the install
 * @param {string[]} all       every built script and style
 */
export function appFilesList(chunks, saved, all) {
  const byFile = new Map(chunks.map((c) => [c.file, c]))
  const notAdmin = reachable(chunks, { test: isAdminScreen })
  const files = all.filter((f) => !saved.has(f))
  const place = new Map(files.map((f, i) => [f, i]))
  const pages = {}
  for (const chunk of chunks) {
    if (saved.has(chunk.file) || !notAdmin.has(chunk.file)) continue
    const need = new Set()
    const queue = [chunk.file]
    while (queue.length) {
      const file = queue.pop()
      const c = byFile.get(file)
      if (!c || need.has(file)) continue
      need.add(file)
      for (const css of c.css || []) need.add(css)
      queue.push(...(c.imports || []))
    }
    const name = pageName(chunk.file)
    pages[name] = [...new Set([...(pages[name] || []), ...[...need].filter((f) => place.has(f)).map((f) => place.get(f))])]
  }
  return { files, pages, teacher: TEACHER_START }
}

/**
 * The build half: reads the finished bundle, trims the install's list to it,
 * and writes app-files.json. `trim` is handed to workbox as a
 * manifestTransform.
 */
export function staffFilesOutOfInstall() {
  let outDir
  let chunks = []
  let all = []
  return {
    plugin: {
      name: 'staff-files-out-of-install',
      apply: 'build',
      enforce: 'post',
      configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
      generateBundle(_, bundle) {
        all = Object.keys(bundle).filter((f) => /^assets\/.*\.(?:js|css)$/.test(f))
        chunks = Object.values(bundle).filter((c) => c.type === 'chunk').map((c) => ({
          file: c.fileName,
          module: (c.facadeModuleId || '').replace(/\\/g, '/').split('?')[0],
          entry: c.isEntry,
          imports: c.imports,
          lazy: c.dynamicImports,
          css: [...(c.viteMetadata?.importedCss || [])],
        }))
      },
    },
    trim(entries) {
      const wanted = learnerFiles(chunks)
      if (wanted.size < 20) throw new Error('staff-files-out-of-install: could not read the build’s own files')
      const built = new Set(all)
      const manifest = entries.filter(({ url }) => !built.has(url) || wanted.has(url))
      const list = appFilesList(chunks, new Set(manifest.map((e) => e.url)), all)
      const gone = TEACHER_START.filter((name) => !list.pages[name])
      if (gone.length) throw new Error(`staff-files-out-of-install: no page called ${gone.join(', ')} (see TEACHER_START)`)
      writeFileSync(join(outDir, 'app-files.json'), JSON.stringify(list))
      return { manifest, warnings: [] }
    },
  }
}
