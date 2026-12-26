/**
 * The full-size note pictures the Android app need not carry, as paths under
 * dist/: the app shows the small copy beside each (smallNotePicture.js). They
 * stay on the website, for older apps.
 *
 * A picture that a practice quiz or the labelling game names stays in the app
 * too, because those screens ask for it by its own name.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { smallNotePicture } from '../../src/shared/utils/smallNotePicture.js'

const ROOT = new URL('../../', import.meta.url)

export function picturesNamedByQuizzesAndGames() {
  // A quiz question in the bundle names its file alone; seedImport.js puts /notes/ in front.
  const quizzes = ['grade7Seed.json', 'grade4Seed.json']
    .flatMap((f) => Object.values(JSON.parse(readFileSync(new URL(`src/features/notes/seed/${f}`, ROOT), 'utf8')).quizzes || {}).flat())
    .map((q) => q.image).filter(Boolean)
  const games = [...readFileSync(new URL('src/data/labelDiagramBank.js', ROOT), 'utf8').matchAll(/\/notes\/([\w-]+\.(?:png|jpe?g))/gi)].map((m) => m[1])
  return new Set([...quizzes, ...games])
}

export function bigNotePictures() {
  const folder = fileURLToPath(new URL('public/notes/', ROOT))
  const named = picturesNamedByQuizzesAndGames()
  return readdirSync(folder).filter((f) => {
    const small = smallNotePicture(`/notes/${f}`)
    return small !== `/notes/${f}` && !named.has(f) && existsSync(folder + small.slice('/notes/'.length))
  }).map((f) => `notes/${f}`)
}
