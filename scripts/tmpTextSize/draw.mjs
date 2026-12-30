// Temporary: draws every learner screen at phone sizes, at Normal and at Largest, and lists what Largest breaks.
import { preview } from 'vite'
import puppeteer from 'puppeteer'
import { readFileSync } from 'node:fs'
import { SCREENS } from './screens.mjs'
const [part, parts] = (process.env.SHARD || '1/1').split('/').map(Number)
const PICTURES = process.env.PICTURES !== 'no'
const NIGHT = process.env.NIGHT === 'yes'
const SIZES = (process.env.SIZES || 'normal,largest').split(',')
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null
const seed = JSON.parse(readFileSync('src/features/notes/seed/grade7Seed.json', 'utf8'))
const keyId = (k) => 'quiz_' + k.toLowerCase().replace(/[^a-z0-9]+/g, '_')
const first = (s) => seed.notes.find((n) => n.subject === s)?.seedKey
const fill = (u) => u.replace('FIRST_MATHS', first('Mathematics')).replace('FIRST_ENGLISH', first('English')).replace('FIRST_SOCIAL', first('Social Studies')).replace('FIRST_QUIZ', keyId(Object.keys(seed.quizzes)[0]))
const pause = (ms) => new Promise((r) => setTimeout(r, ms))

/** Runs in the page: every place where words are cut, covered, off the screen or out of their box. */
function audit() {
  const vw = document.documentElement.clientWidth
  const out = []
  const name = (el) => { const c = (el.getAttribute('class') || '').trim().split(/\s+/).slice(0, 3).join('.'); return el.tagName.toLowerCase() + (c ? '.' + c : '') }
  const texts = []
  const add = (kind, el, t, by, box) => out.push({ kind, at: `${box && box !== el ? name(box) + ' > ' : ''}${name(el)}`, t: t.slice(0, 40), by: Math.round(by) })
  const over = document.documentElement.scrollWidth - vw
  if (over > 1) add('page wider than the screen', document.body, '', over)
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.nodeValue.trim(); const el = n.parentElement
    if (!t || !el || el.closest('script,style,noscript,svg,.sr-only,[aria-hidden=true],[inert]')) continue
    const cs = getComputedStyle(el)
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true })) continue
    if (cs.visibility === 'hidden' || +cs.opacity === 0 || cs.display === 'none') continue
    const r0 = document.createRange(); r0.selectNodeContents(n)
    const rects = [...r0.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
    if (!rects.length) continue
    const r = { l: Math.min(...rects.map((x) => x.left)), r: Math.max(...rects.map((x) => x.right)), t: Math.min(...rects.map((x) => x.top)), b: Math.max(...rects.map((x) => x.bottom)) }
    const fs = parseFloat(cs.fontSize); const slack = Math.max(2, fs * 0.28)
    let clipX = false; let clipY = false; let scrollX = false; let painted = false; let hidden = false; let fixed = false
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a); const b = a.getBoundingClientRect()
      if (+c.opacity === 0) hidden = true
      if (/fixed|sticky/.test(c.position)) fixed = a
      if (c.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth + 1 && a.clientWidth) { add('shortened with dots', el, t, a.scrollWidth - a.clientWidth, a); clipX = true }
      if (c.webkitLineClamp !== 'none' && a.scrollHeight > a.clientHeight + 3) { add('shortened with dots', el, t, a.scrollHeight - a.clientHeight, a); clipY = true }
      if (/auto|scroll/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1) scrollX = true
      if (/auto|scroll/.test(c.overflowY)) clipY = true
      if (!clipX && !scrollX && /hidden|clip/.test(c.overflowX)) { const cut = Math.max(r.r - b.right, b.left - r.l); if (cut > 1.5) { if (b.width < 2) hidden = true; else { add('cut at the side', el, t, cut, a); clipX = true } } }
      if (!clipY && /hidden|clip/.test(c.overflowY)) { const cut = Math.max(r.b - b.bottom, b.top - r.t); if (cut > slack) { if (b.height < 2) hidden = true; else { add('cut at top or bottom', el, t, cut, a); clipY = true } } }
      if (!painted && c.display !== 'inline' && (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none' || parseFloat(c.borderTopWidth) > 0 || a.tagName === 'BUTTON')) {
        painted = true
        const x = Math.max(r.r - b.right, b.left - r.l); const y = Math.max(r.b - b.bottom, b.top - r.t)
        if (x > 1 && !scrollX && !clipX) add('words wider than their box', el, t, x, a)
        if (y > slack && !clipY) add('words taller than their box', el, t, y, a)
      }
    }
    if (hidden) { while (out.length && out[out.length - 1].t === t.slice(0, 40)) out.pop(); continue }
    if (!scrollX && !clipX && (r.r > vw + 1 || r.l < -1)) add('off the side of the screen', el, t, Math.max(r.r - vw, -r.l))
    for (const m of n.nodeValue.matchAll(/[A-Za-z]{4,}/g)) { const w = document.createRange(); w.setStart(n, m.index); w.setEnd(n, m.index + m[0].length); const q = [...w.getClientRects()].filter((x) => x.width > 1); if (q.length > 1 && q[q.length - 1].top > q[0].top + fs * 0.6) add('word broken in two', el, m[0], 1) }
    if (!clipX && !clipY && !scrollX) texts.push({ el, t, fixed, rects, fs })
  }
  // words on top of other words
  const lines = texts.flatMap((x) => x.rects.map((r) => ({ x, r })))
  lines.sort((a, b) => a.r.top - b.r.top)
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length && lines[j].r.top < lines[i].r.bottom; j++) {
    const a = lines[i]; const b = lines[j]
    if (a.x === b.x || a.x.fixed !== b.x.fixed || a.x.el.contains(b.x.el) || b.x.el.contains(a.x.el)) continue
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left); const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
    if (w > 3 && h > Math.min(a.x.fs, b.x.fs) * 0.35) add('words on top of words', a.x.el, `${a.x.t.slice(0, 18)} | ${b.x.t.slice(0, 18)}`, h, b.x.el)
  }
  // at the end of the page: is any button or line under a bar that stays put?
  const H = innerHeight; const bars = [...document.querySelectorAll('body *')].filter((e) => { const c = getComputedStyle(e); const b = e.getBoundingClientRect(); return c.position === 'fixed' && c.visibility !== 'hidden' && +c.opacity > 0.5 && b.width > vw * 0.7 && b.height > 30 && b.height < H * 0.4 && b.bottom > H - 40 && b.top < H })
  if (bars.length && Math.abs(scrollY + H - document.documentElement.scrollHeight) < 3) for (const x of texts) if (!bars.some((b) => b.contains(x.el)) && !x.fixed) { const r = x.rects[x.rects.length - 1]; const b = bars.find((q) => { const z = q.getBoundingClientRect(); return r.bottom > z.top + 3 && r.top < z.bottom }); if (b) add('under the bar at the bottom', x.el, x.t, 0, b) }
  // buttons off the bottom of a page that does not scroll
  for (const b of document.querySelectorAll('button,a[href],input')) { const r = b.getBoundingClientRect(); if (!r.width || !r.height) continue; let s = false; let hid = false; for (let a = b.parentElement; a; a = a.parentElement) { const c = getComputedStyle(a); if (/auto|scroll/.test(c.overflowY + c.overflowX)) s = true; if (c.visibility === 'hidden' || +c.opacity === 0) hid = true }
    if (hid || s) continue; if (document.documentElement.scrollHeight <= H + 2 && r.bottom > H + 1) add('button below the screen', b, b.innerText.trim(), r.bottom - H); if (r.right > vw + 2 || r.left < -2) add('button off the side', b, b.innerText.trim(), Math.max(r.right - vw, -r.left)) }
  return out
}

const server = await preview({ preview: { port: 4300 + part, strictPort: true }, logLevel: 'error' })
const base = server.resolvedUrls.local[0].replace(/\/$/, '')
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] })
console.log('browser', await browser.version())
const WIDTHS = [[360, 740], [320, 640], [768, 1024], [1280, 800]]
let bad = 0
for (const [i, [name, address, ...steps]] of SCREENS.filter((x) => !only || only.test(x[0])).entries()) {
  if (i % parts !== part - 1) continue
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.stack || e.message).slice(0, 500)))
  page.on('console', async (m) => { if (m.type() === 'error') { const a = await Promise.all(m.args().map((x) => x.evaluate((v) => String(v?.stack || v)).catch(() => ''))); errors.push((a.join(' ') || m.text()).slice(0, 600)) } })
  try {
    await page.setBypassServiceWorker(true)
    await page.setRequestInterception(true)
    page.on('request', (r) => (r.url().startsWith(base) || /^(data|blob):/.test(r.url()) ? r.continue() : r.abort()))
    await page.evaluateOnNewDocument((night) => {
      try { localStorage.setItem('auth:hasSession', '1'); if (night) localStorage.setItem('examprep:theme', 'midnight') } catch { /* no storage */ }
      const css = document.createElement('style'); css.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'; document.addEventListener('DOMContentLoaded', () => document.head.append(css))
      let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    }, NIGHT)
    await page.setViewport({ width: 360, height: 740, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
    const cdp = await page.createCDPSession()
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 24, bottom: 40, left: 0, right: 0 } }).catch(() => {})
    await page.goto(base + fill(address), { waitUntil: 'domcontentloaded', timeout: 30000 }); await pause(2500)
    const press = (want) => page.evaluate((src, flags) => {
      if (src === '.opt1') { const o = [...document.querySelectorAll('[role=radio],[role=option],.lhx-opt,[class*=opt]')].filter((b) => /BUTTON|LABEL/.test(b.tagName) && b.offsetParent && !b.disabled); o[1]?.click(); return o[1]?.innerText.slice(0, 40) || null }
      const re = new RegExp(src, flags); const all = [...document.querySelectorAll('button,a[href],[role=button],[role=tab]')].filter((b) => b.offsetParent && !b.disabled && !b.closest('nav'))
      const b = all.find((x) => re.test(x.innerText)) || all.find((x) => re.test(x.getAttribute('aria-label') || '')); b?.click(); return b ? (b.innerText || b.getAttribute('aria-label')).slice(0, 40) : null
    }, want.source || want, want.flags || '')
    const did = [await press(/^(not now|maybe later|got it|skip|no thanks|later)$/i)]
    for (const s of steps) { did.push(await press(s)); await pause(1300) }
    const about = await page.evaluate(() => ({ at: location.pathname, words: document.body.innerText.replace(/\s+/g, ' ').slice(0, 130), buttons: [...document.querySelectorAll('main button, #root button')].filter((b) => b.offsetParent).slice(0, 12).map((b) => (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 22)) }))
    if (/SOMETHING WENT WRONG/i.test(about.words) && process.env.PROBE) { console.log('CRASH ' + errors.join('\n---\n')); process.exit(1) }
    console.log(`\nSCREEN ${name} at ${about.at} pressed ${JSON.stringify(did)}\n  ${about.words}\n  buttons ${JSON.stringify(about.buttons)}${errors.length ? '\n  ERRORS ' + JSON.stringify(errors.slice(0, 3).map((x) => x.slice(0, 200))) : ''}`)
    const size = (id) => page.evaluate((v) => { localStorage.setItem('zs:text', v); dispatchEvent(new CustomEvent('zs:text-change', { detail: v })) }, id)
    for (const [w, h] of WIDTHS) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
      const seen = {}
      for (const id of SIZES) {
        await size(id); await pause(500); const list = []
        for (const end of [false, true]) { await page.evaluate((e) => scrollTo({ top: e ? 1e7 : 0, behavior: 'instant' }), end); await pause(120); list.push(...await page.evaluate(audit)) }
        seen[id] = list
        if (id === 'largest') { const on = await page.evaluate(() => document.documentElement.getAttribute('data-learner-text')); if (on !== 'largest') console.log('  !! the setting is not on this page') }
        if (PICTURES && w === 360) {
          await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
          const full = await page.evaluate(() => document.documentElement.scrollHeight)
          const pic = await page.screenshot({ type: 'jpeg', quality: 42, encoding: 'base64', clip: { x: 0, y: 0, width: 360, height: Math.min(full, 2200) }, captureBeyondViewport: true })
          console.log(`IMG ${name}${NIGHT ? '-night' : ''}-${id} ${pic}`)
        }
      }
      const key = (p) => `${p.kind}|${p.at}`
      const count = (l) => { const m = new Map(); for (const p of l) { const k = key(p); const o = m.get(k) || { ...p, n: 0 }; o.n++; o.by = Math.max(o.by, p.by); m.set(k, o) } return m }
      const before = count(seen.normal)
      for (const [k, p] of count(seen.largest || [])) { const b = before.get(k); if (b && b.n >= p.n && b.by >= p.by - 3) continue; bad++; console.log(`  NEW ${w} ${p.kind} (${p.by}px, ${p.n}x${b ? `, before ${b.by}px ${b.n}x` : ''}) ${p.at} "${p.t}"`) }
    }
  } catch (e) { console.log(`SCREEN ${name} FAILED ${e.message}`) }
  await ctx.close()
}
console.log(`\nnew troubles: ${bad}`)
await browser.close(); server.httpServer.close(); process.exit(0)
