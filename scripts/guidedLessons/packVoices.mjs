#!/usr/bin/env node
/**
 * Joins the friends' recorded lines into a few files for a guided lesson, and
 * writes the list that says which line is where.
 *
 *   node scripts/guidedLessons/packVoices.mjs <folder with the lines> <folder for the packs> [feature]
 *
 * The first folder holds one mp3 for each line and lines.json:
 *   { "puff-03": { "set": "verbs", "pack": 1, "who": "puff", "key": "in todays lesson …", "mouth": "…" } }
 *
 * The recordings are part of what a plan pays for and this repository is public,
 * so NEITHER FOLDER MAY BE INSIDE IT. What is written here is only
 * src/features/guidedLessons/lib/voices/<set>.js. The packs are put in the
 * locked Storage folder note-audio/ by hand (docs in CLAUDE.md). With `blopWelcome`
 * as the feature the list goes there, and the packs into welcome-audio/.
 *
 * A pack's name ends in a mark made from its bytes, so a changed recording is a
 * new file and no phone goes on playing the old one.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const [from, to] = process.argv.slice(2, 4).map((p) => resolve(p))
const feature = process.argv[4] ?? 'guidedLessons'
if (!from || !to) throw new Error('Say where the lines are, and where the packs go.')
for (const p of [from, to]) if (!relative(ROOT, p).startsWith('..')) throw new Error(`${p} is inside the repository, which is public.`)

const all = Object.entries(JSON.parse(readFileSync(join(from, 'lines.json'), 'utf8')))
if (!existsSync(to)) mkdirSync(to, { recursive: true })
for (const set of new Set(all.map(([, l]) => l.set))) {
  const mine = all.filter(([, l]) => l.set === set)
  const packs = []
  const lines = {}
  for (const n of [...new Set(mine.map(([, l]) => l.pack))].sort()) {
    const parts = []
    let at = 0
    for (const [id, { who, key, mouth }] of mine.filter(([, l]) => l.pack === n)) {
      const sound = readFileSync(join(from, `${id}.mp3`))
      parts.push(sound)
      lines[who] ??= {}
      lines[who][key] = [packs.length, at, at + sound.length, mouth]
      at += sound.length
    }
    const whole = Buffer.concat(parts)
    const name = `${feature === 'guidedLessons' ? 'lesson-' : ''}${set}-${n}-${createHash('sha256').update(whole).digest('hex').slice(0, 8)}.mp3`
    writeFileSync(join(to, name), whole)
    packs.push(name)
    console.log(`${name}  ${Math.round(whole.length / 1024)} KB, ${parts.length} lines`)
  }
  const q = (s) => `'${s}'`
  writeFileSync(join(ROOT, `src/features/${feature}/lib/voices/${set}.js`), `// Written by scripts/guidedLessons/packVoices.mjs. Do not edit by hand.
// lines: who says it, the words, then [which pack, first byte, last byte, the mouth 25 times a second].
export default {
  packs: [${packs.map(q).join(', ')}],
  lines: {
${Object.entries(lines).map(([who, said]) => `    ${who}: {\n${Object.entries(said).map(([key, [p, a, b, m]]) => `      ${q(key)}: [${p}, ${a}, ${b}, ${q(m)}],`).join('\n')}\n    },`).join('\n')}
  },
}
`)
}
