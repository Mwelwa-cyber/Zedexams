// src/features/notes/lib/noteImageCore.js
//
// Where a note picture is loaded from.
//
// Note pictures are committed under public/notes/ and stored on the note as
// "/notes/<file>". The website serves that path from Firebase Hosting, so a
// picture is live the moment the site deploys. The Android app is different:
// it is a Capacitor build that serves its OWN copy of dist/ from
// https://localhost, so "/notes/<file>" only exists inside the app if the
// picture was committed before that app build was made. Every picture added
// after the last Play release was a broken image in the app (Dec 2026: the
// Term 1 Fruits, Term 3 and Topic 4 pictures, all added after 1.5.7).
//
// Two halves fix it:
//   - noteImageSources(): in the app, try the bundled copy first (fast, works
//     offline) and fall back to the live site when it is missing.
//   - withWebNotePictures(): the Grade-7 import stores the full site address
//     ("https://zedexams.com/notes/<file>") so an app build that predates the
//     fallback still finds the picture on the site.
// noteImageSources() maps that full address back to the bundled path, so the
// website keeps loading its own copy and the app still prefers the bundle.
//
// Pure and DOM-free so node can test it (npm run test:note-image-core).

import { smallNotePicture } from '../../../shared/utils/smallNotePicture.js'

export const BUNDLED_NOTE_PREFIX = '/notes/'

function originVariants(origin) {
  if (typeof origin !== 'string' || !/^https?:\/\//i.test(origin)) return []
  const base = origin.replace(/\/+$/, '')
  const m = base.match(/^(https?:\/\/)(www\.)?(.+)$/i)
  if (!m) return [base]
  return [`${m[1]}${m[3]}`, `${m[1]}www.${m[3]}`]
}

/** "/notes/<file>" for `url` exactly as it is written, or null. */
function writtenNotePath(url, origin) {
  if (typeof url !== 'string') return null
  const u = url.trim()
  if (u.startsWith(BUNDLED_NOTE_PREFIX)) return u
  for (const o of originVariants(origin)) {
    if (u.toLowerCase().startsWith(`${o.toLowerCase()}${BUNDLED_NOTE_PREFIX}`)) return u.slice(o.length)
  }
  return null
}

/**
 * The bundled "/notes/<file>" path to load for `url` (the small copy of a
 * picture, see smallNotePicture.js), or null when the picture is not
 * one of the committed note pictures (a Storage upload, a data: preview, …).
 */
export function bundledNotePath(url, origin) {
  return smallNotePicture(writtenNotePath(url, origin))
}

/**
 * { src, fallback } for a note picture.
 *   website: the small copy, falling back to the picture as it was written.
 *   app:     the bundled path, falling back to the live site when the app
 *            build is older than the picture.
 * Anything that is not a committed note picture is returned untouched.
 */
export function noteImageSources(url, { native = false, origin } = {}) {
  const path = bundledNotePath(url, origin)
  if (!path) return { src: url, fallback: null }
  if (!native) {
    const written = writtenNotePath(url, origin)
    return { src: path, fallback: written === path ? null : written }
  }
  const [site] = originVariants(origin)
  return { src: path, fallback: site ? `${site}${path}` : null }
}

/**
 * A deep copy of `blocks` with every bundled "/notes/<file>" `url` written as
 * the full site address, so an app build that cannot fall back still loads
 * pictures newer than itself.
 */
export function withWebNotePictures(blocks, origin) {
  const [site] = originVariants(origin)
  if (!site) return blocks
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out = {}
      for (const [k, val] of Object.entries(v)) {
        out[k] = k === 'url' && typeof val === 'string' && val.trim().startsWith(BUNDLED_NOTE_PREFIX)
          ? `${site}${val.trim()}`
          : walk(val)
      }
      return out
    }
    return v
  }
  return walk(blocks)
}
