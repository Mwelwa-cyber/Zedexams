// Temporary: opens the app on the emulator, reads the page through the WebView's own debug port and pinches it.
import { execFileSync } from 'node:child_process'
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 5e7 }).toString().trim()
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const label = process.argv[2]
const PKG = 'com.zedexams.android'
adb('shell', 'am', 'force-stop', PKG)
adb('logcat', '-c')
adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
let ws; let id = 0; const wait = new Map()
for (let n = 0; n < 40 && !ws; n++) {
  await pause(2000)
  try {
    const pid = adb('shell', 'pidof', PKG); adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`)
    const list = await (await fetch('http://127.0.0.1:9333/json')).json()
    const t = list.find((x) => x.type === 'page' && /localhost/.test(x.url)); if (!t) continue
    const s = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { s.onopen = r; s.onerror = j }); ws = s
  } catch { /* not up yet */ }
}
if (!ws) { console.log(label, 'the app page never came up'); console.log(adb('logcat', '-d', '-t', '80')); process.exit(0) }
ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d); wait.delete(d.id) }
const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const js = async (expression) => { const d = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return d.result?.result?.value ?? JSON.stringify(d.result?.exceptionDetails || d.error || null) }
const go = async (path) => { await js(`location.href = ${JSON.stringify('https://localhost' + path)}`).catch(() => {}); await pause(6000) }
const shot = (name) => { const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }); console.log(`PNG ${label}-${name} ${png.toString('base64')}`) }
const where = () => js('JSON.stringify({at: location.pathname, scale: visualViewport.scale, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, text: document.documentElement.getAttribute("data-learner-text"), words: document.body.innerText.slice(0,80)})')
const touch = adb('shell', 'getevent', '-pl').split('add device').find((d) => /virtio_input_multi_touch_1"|goldfish|multi_touch/.test(d))?.match(/\/dev\/input\/event\d+/)?.[0]
console.log(label, 'webview', adb('shell', 'dumpsys', 'webviewupdate').split('\n').find((l) => /Current WebView/.test(l)), 'touch', touch)
console.log(label, 'start', await where())
for (const path of ['/notes/g7sci_n_1_1', '/papers/p0/quiz', '/dashboard']) {
  await go(path); const name = path.split('/')[1]
  const before = JSON.parse(await where()); shot(`${name}-before`)
  adb('shell', 'sh', '/data/local/tmp/pinch.sh', touch); await pause(1500)
  const after = JSON.parse(await where()); shot(`${name}-after`)
  console.log(label, path, 'before', JSON.stringify(before), 'zoomed to', after.scale)
}
if (label === 'on') for (const path of ['/dashboard', '/notes/g7sci_n_1_1', '/quizzes', '/papers/p0/quiz', '/settings/text-size', '/games/play/math_integers_g7']) {
  await js('localStorage.setItem("zs:text","largest")'); await go(path)
  await js('[...document.querySelectorAll("button")].find((b) => /^(start|begin)/i.test(b.innerText))?.click()'); await pause(1500)
  console.log(label, 'largest', await where()); shot(`largest-${path.split('/').filter(Boolean).slice(0, 3).join('-')}`)
}
process.exit(0)
