import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { DEFAULT_SHARE, SHARE_HEIGHT, SHARE_WIDTH, SITE, sharePictureFor } from './sharePicture.js'

const root = new URL('../../../', import.meta.url)

/** Width and height from a JPEG's own frame header. */
function jpegSize(buf) {
  let i = 2
  while (i < buf.length) {
    const marker = buf[i + 1]
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return null
}

// Every picture of our own exists, is the size it says, and is small enough for slow data.
for (const path of ['/', '/papers', '/papers/abc', '/teachers', '/pricing']) {
  const pic = sharePictureFor({ path })
  const file = new URL(`public${pic.url.slice(SITE.length)}`, root)
  assert.deepEqual(jpegSize(readFileSync(file)), { width: pic.width, height: pic.height }, path)
  assert.ok(statSync(file).size < 100 * 1024, `${pic.url} is over 100 KB`)
}
assert.deepEqual([SHARE_WIDTH, SHARE_HEIGHT], [1200, 630])

// Papers and teachers have their own; look-alike addresses do not.
assert.notEqual(sharePictureFor({ path: '/papers' }).url, DEFAULT_SHARE.url)
assert.notEqual(sharePictureFor({ path: '/teachers' }).url, DEFAULT_SHARE.url)
assert.equal(sharePictureFor({ path: '/papers-old' }), DEFAULT_SHARE)
assert.equal(sharePictureFor({}), DEFAULT_SHARE)

// A page's own picture is used, with a full address and no size.
assert.deepEqual(sharePictureFor({ image: '/blog/x.jpg', path: '/papers' }), { url: `${SITE}/blog/x.jpg` })
assert.deepEqual(sharePictureFor({ image: 'https://a.test/x.jpg' }), { url: 'https://a.test/x.jpg' })

// index.html says the same as the default.
const html = readFileSync(new URL('index.html', root), 'utf8')
const content = (key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]
assert.equal(content('og:image'), DEFAULT_SHARE.url)
assert.equal(content('twitter:image'), DEFAULT_SHARE.url)
assert.equal(content('og:image:width'), String(SHARE_WIDTH))
assert.equal(content('og:image:height'), String(SHARE_HEIGHT))
assert.equal(content('og:image:type'), 'image/jpeg')
assert.equal(content('og:image:alt'), DEFAULT_SHARE.alt)
console.log('share picture: ok')
