#!/usr/bin/env node
/**
 * The Android app leaves some of the web build out (scripts/lib/leftOutOfApp.mjs).
 * Nothing it needs may be on that list. Run: npm run test:app-left-out
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALPHABET, PICTURES } from '../src/features/zedphonics/lib/zedphonicsContent.js'
import { LESSON_PICTURES, leftOutOfApp, openingFirst } from './lib/leftOutOfApp.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const list = leftOutOfApp(['index.html', 'workbox-1a2b3c.js', 'workbox.css', 'boot.js'])
const out = (path) => list.some((left) => path === left || path.startsWith(`${left}/`))
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const ok = (name) => console.log(`  ok  ${name}`)

// Every file of ours that ships in the app's code: not tests, not scripts.
const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile() && /\.(jsx?|css)$/.test(e.name) && !/\.(test|spec)\./.test(e.name))
  .map((e) => join(e.parentPath, e.name))
const src = files('src').map((path) => [path.slice(ROOT.length + 1), readFileSync(path, 'utf8')])

assert.ok(list.includes('notes/audio'), 'the recordings must stay out: anyone could unzip them')
assert.ok(list.includes('workbox-1a2b3c.js') && !list.includes('workbox.css') && !out('boot.js') && !out('index.html'))
ok('the recordings are out, the app itself is in')

// The opening screen is drawn before the page's stylesheets are read.
const built = read('index.html').replace('</head>', '    <link rel="stylesheet" crossorigin href="/assets/a-1.css">\n    <link rel="stylesheet" crossorigin href="/assets/b-2.css">\n  </head>')
const app = openingFirst(built)
const order = ['</head>', 'id="zx-splash"', '<script src="/zx-splash.js"></script>\n', '/assets/a-1.css', '/assets/b-2.css', '<div id="root">'].map((part) => app.lastIndexOf(part))
assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the opening screen, then the stylesheets in their order, then the page')
assert.equal(app.replace(/\s/g, '').length, built.replace(/\s/g, '').length, 'nothing is lost on the way')
ok('the app draws its opening screen before it reads the stylesheets')

// The alphabet (free for everyone) keeps every picture it can show.
for (const { sounds } of ALPHABET) {
  for (const name of sounds.flatMap((s) => s.pics)) {
    const { file } = PICTURES[name]
    if (file) assert.ok(!out(`images/zedphonics/${file}.webp`), `the alphabet shows ${name}`)
  }
}
for (const page of ['src/features/zedphonics/pages/ZedphonicsAlphabetPage.jsx', 'src/features/zedphonics/components/AlphabetRun.jsx']) {
  for (const [, name] of read(page).matchAll(/from '\.\.?\/(?:components\/)?(\w+)'/g)) {
    assert.ok(!/^(PictureGame|SlideStep|StoryRun|CheckRun|WordGame|BirdsGame)$/.test(name), `${page} now uses ${name}: its lesson pictures are left out of the app`)
  }
}
ok(`the alphabet and its page keep their pictures; ${LESSON_PICTURES.length} lesson pictures stay out`)

for (const path of LESSON_PICTURES) assert.ok(existsSync(join(ROOT, 'public', path)), `${path} is not on the website, so the app could not fetch it`)
ok('every picture left out is on the website')

// No page names a left-out file by its address. sharePicture.js writes addresses
// on zedexams.com for other apps; swRecovery.js only asks whether sw.js answers,
// and in the app there is no saved copy of the site to throw away.
const MAY = new Set(['src/shared/utils/sharePicture.js', 'src/utils/swRecovery.js'])
for (const [path, text] of src) {
  for (const [, address] of text.matchAll(/["'`(]\/([\w./-]+)/g)) {
    if (address === 'notes/audio' || address.startsWith('notes/audio/') || MAY.has(path)) continue
    assert.ok(!out(address), `${path} asks for /${address}, which the app does not carry`)
  }
}
for (const page of ['index.html', 'public/boot.js', 'public/zx-splash.js', 'public/app-cannot-start.html']) {
  for (const [, address] of read(page).matchAll(/(?:src|href)=["']\/([\w./-]+)/g)) assert.ok(!out(address), `${page} asks for /${address}`)
}
ok('nothing in the app asks for a file it does not carry')

// The pictures are only ever shown by <img>, whose failure sitePicture.js sees.
for (const [path, text] of src) {
  if (/pictureUrl\(/.test(text)) assert.ok(!/fetch\(|url\(\$\{pictureUrl|<image/.test(text), `${path} loads a picture without <img>`)
}
assert.match(read('src/utils/nativeShell.js'), /takeLeftOutPicturesFromSite\(\)/)
ok('a lesson picture that is missing can be taken from the website')

// The hook itself, on a small copy.
const root = mkdtempSync(join(tmpdir(), 'app-left-out-'))
try {
  const web = join(root, 'android', 'app', 'src', 'main', 'assets', 'public')
  const put = (path) => { mkdirSync(dirname(join(web, path)), { recursive: true }); writeFileSync(join(web, path), 'x') }
  const keep = ['index.html', 'boot.js', 'manifest.webmanifest', 'notes/leaf.webp', 'images/zedphonics/apple.webp', 'images/zedphonics/tortoise.webp', 'images/zedphonics/stories/a.webp', 'images/hero/a.webp']
  const drop = ['notes/audio/a/b.mp3', 'sw.js', 'workbox-9f.js', 'sitemap.xml', 'images/share/home.jpg', LESSON_PICTURES[0]]
  for (const path of [...keep, ...drop]) put(path)
  const run = (platform) => execFileSync(process.execPath, [join(ROOT, 'scripts/strip-note-audio-from-app.mjs')], { env: { ...process.env, CAPACITOR_PLATFORM_NAME: platform, CAPACITOR_ROOT_DIR: root } })
  run('web')
  assert.ok(existsSync(join(web, 'sw.js')), 'only the Android copy is touched')
  run('android')
  for (const path of keep) assert.ok(existsSync(join(web, path)), `${path} must stay`)
  for (const path of drop) assert.ok(!existsSync(join(web, path)), `${path} must go`)
  assert.ok(!existsSync(join(web, 'images/share')))
} finally {
  rmSync(root, { recursive: true, force: true })
}
ok('the copy hook takes out what is listed and nothing else')
console.log('\napp left out: all passed')
