#!/usr/bin/env node
/* global console, process */
/**
 * Guard: the home page's largest text must not repaint larger after boot.
 *
 * PageSpeed (21 Dec 2026, mobile) timed the home page's LCP at 11.7 s while
 * the hero text had been on screen since 1.4 s. The prerendered hero copy
 * first paints in a system fallback font; React then replaces it with an
 * identical paragraph painted in Plus Jakarta Sans, which is wider, so Chrome
 * counted React's paragraph as a new, larger LCP. A local fallback face scaled
 * to at least Plus Jakarta Sans's width keeps the first paint the largest.
 *
 * Also pins the hero photo: phones get a sized copy at normal priority (the
 * text is their LCP), and boot.js only preloads it on wide screens.
 *
 * Run: npm run test:hero-font-fallback   (also via npm run test:all)
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(ROOT, 'src', 'index.css'), 'utf8')
const page = readFileSync(join(ROOT, 'src', 'features', 'marketing', 'pages', 'Marketing.jsx'), 'utf8')
const boot = readFileSync(join(ROOT, 'public', 'boot.js'), 'utf8')

let failed = 0
function check(name, ok, why) {
  if (ok) console.log(`  ok  ${name}`)
  else { failed++; console.error(`  FAIL ${name}\n       ${why}`) }
}

const face = css.match(/@font-face\s*\{[^}]*font-family:\s*'Plus Jakarta Sans Hero Fallback'[^}]*\}/)
check('the hero fallback @font-face exists', !!face, "index.css needs @font-face 'Plus Jakarta Sans Hero Fallback'")
const adjust = face && Number((face[0].match(/size-adjust:\s*([\d.]+)%/) || [])[1])
check('the fallback is scaled to at least Plus Jakarta Sans width (>= 112%)', adjust >= 112,
  `size-adjust is ${adjust}%. Below about 112% the system font paints the hero copy smaller than Plus Jakarta Sans, and React's repaint becomes the LCP again.`)
check('the fallback uses local fonts only', !!face && /src:\s*local\(/.test(face[0]) && !/url\(/.test(face[0]), 'the fallback must not download anything')

const rule = css.match(/\.marketing-hero-copy\s*\{[^}]*\}/)
check('.marketing-hero-copy lists the fallback right after Plus Jakarta Sans', !!rule && /font-family:\s*'Plus Jakarta Sans',\s*'Plus Jakarta Sans Hero Fallback'/.test(rule[0]),
  ".marketing-hero-copy must set font-family: 'Plus Jakarta Sans', 'Plus Jakarta Sans Hero Fallback', …")

for (const w of [640, 960]) {
  check(`hero photo ${w}w file exists`, existsSync(join(ROOT, 'public', 'images', 'hero', `teacher-learner-photo-${w}.webp`)), `public/images/hero/teacher-learner-photo-${w}.webp is missing`)
}
const imgs = [...page.matchAll(/<img\b[^>]*teacher-learner-photo[^>]*\/>/g)].map((m) => m[0])
check('both hero <img>s use the srcset', imgs.length === 2 && imgs.every((t) => /srcSet=\{HERO_PHOTO_SRCSET\}/.test(t)), 'each hero photo <img> must have srcSet={HERO_PHOTO_SRCSET}')
check('the phone copy of the photo is not high priority', imgs.length === 2 && !/fetchPriority="high"/.test(imgs[1]),
  'on phones the photo is below the hero text; high priority makes it compete with the app code')
check('boot.js preloads the photo only on wide screens', /matchMedia\('\(min-width: 1024px\)'\)/.test(boot) && /imagesizes', '64vw'/.test(boot),
  'boot.js must gate the hero preload on (min-width: 1024px) and match the desktop <img> sizes')

if (failed) { console.error(`\n─── ${failed} hero-font-fallback check(s) failed ───`); process.exit(1) }
console.log('\n─── all hero-font-fallback checks passed ───')
