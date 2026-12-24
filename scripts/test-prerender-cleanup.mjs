import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { ANSWERED_ON_THIS_BROWSER, BLOCKED_WHILE_SAVING, LIVE_DATA, cleanSavedPage, loadsRecaptcha } from './prerenderCleanup.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function clean(html) {
  const { window } = new JSDOM(html)
  const before = globalThis.document
  globalThis.document = window.document
  try { cleanSavedPage() } finally { globalThis.document = before }
  return window.document
}

const dirty = `<html><head>
  <meta property="og:image" content="https://zedexams.com/images/share/zedexams.jpg">
  <meta property="og:image:width" content="1200">
  <script src="https://www.google.com/recaptcha/enterprise.js?render=k"></script>
  <script src="/assets/index-a.js"></script></head>
  <body><div id="root"><h1>Papers</h1><p class="lhx-saved-note">Showing your saved copy.</p><textarea id="mine"></textarea></div>
  <div><div class="grecaptcha-badge"><iframe title="reCAPTCHA" src="https://www.google.com/recaptcha/x"></iframe><textarea class="g-recaptcha-response"></textarea></div></div>
  </body></html>`
assert.ok(loadsRecaptcha(dirty))
const doc = clean(dirty)
assert.ok(!loadsRecaptcha(doc.documentElement.outerHTML))
assert.equal(doc.querySelectorAll('iframe, .grecaptcha-badge, .g-recaptcha-response, .lhx-saved-note').length, 0)
assert.ok(doc.querySelector('#root h1') && doc.querySelector('#mine') && doc.querySelector('script[src^="/assets"]'), 'the page itself stays')
assert.equal(doc.querySelectorAll('meta[property="og:image:width"]').length, 1)

// A blog cover must not carry the size of our own picture.
const blog = clean(dirty.replace('</head>', '<meta property="og:image" content="https://zedexams.com/blog/c.jpg"></head>'))
assert.equal(blog.querySelectorAll('meta[property="og:image:width"]').length, 0)
assert.equal(blog.querySelectorAll('meta[property="og:image"]').length, 2)

assert.ok(BLOCKED_WHILE_SAVING.test('https://www.google.com/recaptcha/enterprise.js?render=k'))
assert.ok(!BLOCKED_WHILE_SAVING.test('http://127.0.0.1:4000/assets/a.js') && !BLOCKED_WHILE_SAVING.test('https://fonts.googleapis.com/css2'))
assert.ok(LIVE_DATA.test('https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen'))

// The keys are the ones the app reads.
const keys = Object.keys(ANSWERED_ON_THIS_BROWSER)
assert.ok(read('src/utils/analyticsConsent.js').includes(`'${keys[0]}'`))
assert.ok(read('src/shared/components/learnerTours.jsx').includes(`"${keys[1]}"`))
console.log('prerender cleanup: ok')
