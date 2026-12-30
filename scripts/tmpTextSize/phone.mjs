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
const go = async (path) => { await js(`location.href = ${JSON.stringify('https://localhost' + path)}`).catch(() => {}); await pause(7000) }
const shot = (name) => { const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }); console.log(`PNG ${label}-${name} ${png.toString('base64')}`) }
const where = () => js('JSON.stringify({at: location.pathname, scale: visualViewport.scale, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, text: document.documentElement.getAttribute("data-learner-text"), words: document.body.innerText.slice(0,80)})')
const devices = adb('shell', 'getevent', '-pl').split('add device')
const touch = (devices.find((d) => /"virtio_input_multi_touch_1"/.test(d)) || devices.find((d) => /multi_touch|goldfish/.test(d)))?.match(/\/dev\/input\/event\d+/)?.[0]
if (label === 'on') console.log(devices.map((d) => d.replace(/\s+/g, ' ').match(/(\/dev\S+) name: "([^"]*)"/)?.slice(1).join(' ')).join(' | '), '\n', devices.find((d) => d.includes(touch + '\n') || d.includes(touch)))
await js('localStorage.setItem("zs:text","normal"); globalThis.__t = 0')
console.log(label, 'webview', adb('shell', 'dumpsys', 'webviewupdate').split('\n').find((l) => /Current WebView/.test(l)), 'touch', touch)
console.log(label, 'start', await where())
for (const path of ['/notes/g7sci_n_1_1', '/papers/p0/quiz', '/dashboard']) {
  await go(path); const name = path.split('/')[1]
  await js('window.__n = 0; window.__m = 0; addEventListener("touchmove", (e) => { window.__n++; window.__m = Math.max(window.__m, e.touches.length) }, { passive: true, capture: true })'); const before = JSON.parse(await where())
  adb('shell', 'sh', '/data/local/tmp/pinch.sh', touch); await pause(1500)
  const after = JSON.parse(await where()); const felt = await js('window.__n + " moves, " + window.__m + " fingers"'); if (path.startsWith('/notes')) shot(`${name}-after`)
  console.log(label, path, 'before', JSON.stringify(before), 'zoomed to', after.scale, 'felt', felt)
  if (after.scale === 1) { const r = await send('Input.synthesizePinchGesture', { x: 196, y: 420, scaleFactor: 2, gestureSourceType: 'touch' }); await pause(800); console.log(label, path, 'second way', JSON.parse(await where()).scale, JSON.stringify(r.error || {})) }
}
await pause(500)
process.stdout.write('', () => process.exit(0))
