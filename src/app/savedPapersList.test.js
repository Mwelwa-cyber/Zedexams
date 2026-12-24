import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { takeSavedPapersList } from './savedPapersList.js'
import { papersSeed } from '../../scripts/prerenderPapers.mjs'

const store = (init = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
}
const paper = { id: 'a', title: 'Grade 7 </script> English', coverUrl: 'https://x' }
const el = papersSeed([paper], 500)
const text = el.slice(el.indexOf('>') + 1, el.lastIndexOf('</script>'))
const page = (id = el.match(/id="([^"]+)"/)[1]) => ({ getElementById: (x) => (x === id ? { textContent: text } : null) })

// The page's list is taken when the phone has none, as the app stores it.
const win = { sessionStorage: store(), localStorage: store() }
assert.equal(takeSavedPapersList(page(), win), true)
const kept = JSON.parse(win.sessionStorage.getItem('zx_published_papers_v1'))
assert.deepEqual(kept, { at: 500, papers: [{ id: 'a', title: paper.title }] })

// A newer list on the phone, or one from this visit, wins; an older one does not.
const KEY = 'zx_published_papers_v1'
const saved = (at) => store({ zx_published_papers_saved_v1: JSON.stringify({ at, papers: [paper] }) })
const after = (sessionStorage, localStorage) => { takeSavedPapersList(page(), { sessionStorage, localStorage }); return sessionStorage.getItem(KEY) }
assert.equal(after(store(), saved(900)), null)
assert.ok(after(store(), saved(100)))
assert.equal(after(store({ [KEY]: 'this visit' }), store()), 'this visit')

// No list in the page, or storage switched off: nothing happens.
assert.equal(takeSavedPapersList(page('other'), { sessionStorage: store(), localStorage: store() }), false)
assert.equal(takeSavedPapersList(page(), { sessionStorage: { getItem() { throw new Error('off') } } }), false)

const reader = readFileSync(new URL('../utils/pastPapers.js', import.meta.url), 'utf8')
assert.ok(reader.includes("PUBLISHED_CACHE_KEY = 'zx_published_papers_v1'") && reader.includes("PUBLISHED_SAVED_KEY = 'zx_published_papers_saved_v1'"),
  'src/utils/pastPapers.js reads the list under other names')
console.log('saved papers list: ok')
