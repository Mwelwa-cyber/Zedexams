/**
 * What the build does with the published past papers.
 *
 * The saved /papers page used to hold no papers at all: the build's own
 * browser may not read the live list. The deploy account may, so prerender.mjs
 * reads the one small list document (pastPapersIndex/published) and this file
 * turns it into:
 *
 *   - `papersSeed`: the list, put inside the saved /papers page as data. The
 *     app starts with it (src/app/savedPapersList.js), so the papers already
 *     on screen stay there while the live list loads;
 *   - `paperPageHtml`: a page for each paper with its own name, description
 *     and picture, for Google and for links sent on WhatsApp, which do not run
 *     the app. It is the ordinary app page with another head: nothing else;
 *   - `papersSitemap`: a second site map naming those pages. The checked-in
 *     sitemap.xml stays as it is (test:sitemap-sync compares it).
 *
 * Without the list (no deploy account, or a failed read) the build saves the
 * pages it always did and says so. It never stops a deploy.
 *
 * Pure: test:prerender-papers runs it under plain node.
 */
import { paperPagePath, paperPageWords } from '../src/shared/utils/paperPageWords.js'
import { SITE, sharePictureFor } from '../src/shared/utils/sharePicture.js'

export const PAPERS_SEED_ID = 'zx-papers-list'

/** The papers a visitor may open, or [] for anything that is not a list. */
export function usablePapers(papers) {
  if (!Array.isArray(papers)) return []
  return papers.filter((p) => p && /^[\w-]+$/.test(p.id || '') && (!p.slug || /^[\w-]+$/.test(p.slug)) && p.title)
}

/**
 * The list as a data element. Cover pictures need an account, so a visitor's
 * page does not carry their long addresses.
 */
export function papersSeed(papers, at) {
  const list = papers.map(({ coverUrl: _cover, ...paper }) => paper)
  // A "<" inside a title must not be able to close the element.
  const json = JSON.stringify({ at, papers: list }).replace(/</g, '\\u003c')
  return `<script type="application/json" id="${PAPERS_SEED_ID}">${json}</script>`
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setMeta(html, key, value) {
  const tag = new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`)
  if (!tag.test(html)) throw new Error(`the app page has no ${key} tag to fill in`)
  return html.replace(tag, (_, a, b) => `${a}${esc(value)}${b}`)
}

/** The app page (dist/app.html) with one paper's own head. */
export function paperPageHtml(shell, paper) {
  const { title, description } = paperPageWords(paper)
  const url = `${SITE}${paperPagePath(paper)}`
  const full = `${title} — ZedExams`
  const picture = sharePictureFor({ path: '/papers' })
  let html = shell.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(full)}</title>\n    <link rel="canonical" href="${esc(url)}" />`)
  for (const [key, value] of [
    ['description', description], ['og:title', full], ['og:description', description], ['og:url', url],
    ['og:image', picture.url], ['og:image:alt', picture.alt],
    ['twitter:title', full], ['twitter:description', description], ['twitter:image', picture.url],
  ]) html = setMeta(html, key, value)
  // A reader without JavaScript gets the paper's name, not only the notice.
  html = html.replace(/(<h1[^>]*>)ZedExams needs JavaScript(<\/h1>)/, (_, a, b) => (
    `${a}${esc(title)}${b}\n          <p style="margin:0 0 1rem;line-height:1.5;">${esc(description)} <a href="/papers">All past papers</a></p>`
  ))
  return html
}

/** Every file to write for the papers: `{ '/papers/x': html, … }`. */
export function paperPages(shell, papers) {
  const pages = {}
  for (const paper of papers) {
    const html = paperPageHtml(shell, paper)
    pages[`/papers/${paper.id}`] = html
    pages[paperPagePath(paper)] = html
  }
  return pages
}

export function papersSitemap(papers) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...papers.map((p) => `  <url><loc>${esc(SITE + paperPagePath(p))}</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>`),
    '</urlset>',
    '',
  ].join('\n')
}
