/**
 * The saved /papers page carries the list of papers as data
 * (scripts/prerenderPapers.mjs). This puts that list where the page looks for
 * the last list it saw, before the app draws, so the papers a visitor is
 * already reading do not vanish while the live list loads.
 *
 * A list this phone saved later than the page was built is left to win. The
 * key names are the ones src/utils/pastPapers.js reads; savedPapersList.test.js
 * fails if they part.
 */
const SEED_ID = 'zx-papers-list'
const SESSION_KEY = 'zx_published_papers_v1'
const SAVED_KEY = 'zx_published_papers_saved_v1'

/** @returns {boolean} whether this page carries a list */
export function takeSavedPapersList(doc = document, win = window) {
  try {
    const seed = JSON.parse(doc.getElementById(SEED_ID)?.textContent || 'null')
    if (!seed?.papers?.length) return false
    const saved = JSON.parse(win.localStorage.getItem(SAVED_KEY) || 'null')
    const newer = saved?.papers?.length && saved.at >= seed.at
    if (!newer && !win.sessionStorage.getItem(SESSION_KEY)) win.sessionStorage.setItem(SESSION_KEY, JSON.stringify(seed))
    return true
  } catch {
    return false // private mode: the page waits for the live list, as before
  }
}
