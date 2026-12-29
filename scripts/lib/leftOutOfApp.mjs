/**
 * What the Android app does not carry from the web build. Read by the copy hook
 * (scripts/strip-note-audio-from-app.mjs) and held by test:app-left-out, which
 * proves from the code that nothing the app needs is on the list.
 *
 *   notes/audio       34 MB of note readings that anyone with the APK could
 *                     unzip, plan or no plan. The app downloads a reading from
 *                     the locked Storage folder with the learner's own sign-in
 *                     (noteAudioStore.js).
 *   note pictures     the full-size ones: the app shows the small copy beside
 *                     each (bigNotePictures.mjs).
 *   Zedphonics        pictures of the words in the lessons, which are for people
 *                     who pay. The alphabet is free for everyone and keeps every
 *                     picture it shows. The app takes the others from the website
 *                     (src/utils/sitePicture.js).
 *   website files     for search engines, shared links and the service worker,
 *                     which the app does not register.
 */
import { bigNotePictures } from './bigNotePictures.mjs'
import { ALPHABET, PICTURES } from '../../src/features/zedphonics/lib/zedphonicsContent.js'

const WEBSITE_FILES = [
  'sitemap.xml', 'robots.txt', 'llms.txt', 'ard.json', 'app.html', 'app-files.json',
  'sw.js', 'sw-reload-clients.js', 'firebase-messaging-sw.js', 'images/share',
]

const alphabet = new Set(ALPHABET.flatMap(({ sounds }) => sounds.flatMap(({ pics }) => pics.map((name) => PICTURES[name].file))))
export const LESSON_PICTURES = [...new Set(Object.values(PICTURES).map(({ file }) => file).filter((file) => file && !alphabet.has(file)))]
  .map((file) => `images/zedphonics/${file}.webp`)

/**
 * The app's own index.html: the page's stylesheets come after the opening screen,
 * which needs none of them. In <head>, as the website has them, they hold it back
 * until all of them are read, with the phone's still logo on the screen meanwhile.
 */
const OPENING = '<script src="/zx-splash.js"></script>'
export function openingFirst(html) {
  const styles = []
  const rest = html.replace(/[ \t]*<link rel="stylesheet"[^>]*href="\/assets\/[^>]*>\n?/g, (tag) => { styles.push(tag); return '' })
  const at = rest.lastIndexOf(OPENING)
  if (at < 0) throw new Error('index.html has no opening screen')
  return `${rest.slice(0, at + OPENING.length)}\n${styles.join('')}${rest.slice(at + OPENING.length)}`
}

/** Paths under dist/, given the names of the files at its top (Workbox puts a hash in one). */
export const leftOutOfApp = (topFiles = []) => [
  'notes/audio', ...bigNotePictures(), ...LESSON_PICTURES, ...WEBSITE_FILES, ...topFiles.filter((name) => /^workbox-[\w-]+\.js$/.test(name)),
]
