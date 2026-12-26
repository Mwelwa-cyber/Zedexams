#!/usr/bin/env node
/**
 * Every still picture in public/notes has a small WebP copy, and the copy is
 * the same picture: same size on screen, never heavier. A picture committed without its
 * copy would be a broken image, since screens ask for the copy first.
 * Make a missing one with: python3 scripts/make-small-note-pictures.py
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bigNotePictures, picturesNamedByQuizzesAndGames } from './lib/bigNotePictures.mjs'
import { smallNotePicture } from '../src/shared/utils/smallNotePicture.js'

// ── which address each picture is asked for at ──
const same = (url) => assert.equal(smallNotePicture(url), url)
assert.equal(smallNotePicture('/notes/goat.jpg'), '/notes/goat.webp')
assert.equal(smallNotePicture('/notes/g7-tech-1-2-faces.png'), '/notes/g7-tech-1-2-faces.webp')
assert.equal(smallNotePicture('https://zedexams.com/notes/goat.JPEG'), 'https://zedexams.com/notes/goat.webp')
assert.equal(smallNotePicture(' https://www.zedexams.com/notes/goat.jpg '), 'https://www.zedexams.com/notes/goat.webp')
same('/notes/laser.gif')
same('/notes/already.webp')
same('/notes/covers/social.jpg')
same('https://firebasestorage.googleapis.com/v0/b/x/o/notes%2Fa.png?alt=media')
same('https://example.com/notes/a.png')
same('data:image/png;base64,AAAA')
same(null)
same(undefined)

// ── the copies themselves ──
function sizeOf(file) {
  const b = readFileSync(file)
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (b.toString('latin1', 0, 4) === 'RIFF') {
    const kind = b.toString('latin1', 12, 16)
    if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  }
  for (let i = 2; i < b.length;) {
    const marker = b[i + 1]
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
    }
    i += 2 + b.readUInt16BE(i + 2)
  }
  throw new Error(`cannot read the size of ${file}`)
}
const dir = fileURLToPath(new URL('../public/notes/', import.meta.url))
const pictures = readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f))
assert(pictures.length > 400, 'the note pictures were not found')
const stems = pictures.map((f) => f.replace(/\.[^.]+$/, ''))
assert.equal(new Set(stems).size, stems.length, 'a .png and a .jpg share a name, so they would share one copy')
const problems = []
for (const f of pictures) {
  const small = join(dir, f.replace(/\.[^.]+$/, '.webp'))
  if (!existsSync(small)) { problems.push(`${f}: no small copy`); continue }
  if (statSync(small).size > statSync(join(dir, f)).size) problems.push(`${f}: the copy is heavier`)
  const [w, h] = sizeOf(join(dir, f))
  const [sw, sh] = sizeOf(small)
  if (sw !== w || sh !== h) problems.push(`${f}: ${w}x${h} became ${sw}x${sh}`)
}
assert.deepEqual(problems, [], 'run: python3 scripts/make-small-note-pictures.py')

// ── what the next Android app can leave out ──
const leftOut = new Set(bigNotePictures())
const named = picturesNamedByQuizzesAndGames()
assert(named.has('q_digestive_system.png') && named.has('g7-sci-4-1-label.jpg'), 'the pictures quizzes and games name were not found')
for (const f of named) assert(!leftOut.has(`notes/${f}`), `${f} is asked for by its own name, so the app must keep it`)
assert(leftOut.size > 350 && [...leftOut].every((f) => /^notes\/[\w-]+\.(png|jpe?g)$/.test(f)))
console.log(`${pictures.length} note pictures, each with a small copy`)
