import { SITE_ORIGIN } from './runtime.js'

/**
 * Android app only. Pictures of Zedphonics lessons, which are for people who pay,
 * are left out of the app (scripts/lib/leftOutOfApp.mjs), so the app stays small. When one of
 * them is asked for, take it from the website. Once only: with no internet the
 * picture stays missing, as any other would.
 */
export function takeLeftOutPicturesFromSite(doc = document, origin = window.location.origin) {
  doc.addEventListener('error', (event) => {
    const img = event.target
    const local = `${origin}/images/zedphonics/`
    if (img?.tagName === 'IMG' && String(img.src).startsWith(local)) img.src = SITE_ORIGIN + img.src.slice(origin.length)
  }, true)
}
