/** Whether Puff is on, and whether it speaks aloud. Kept on this device, like the sidebar and the theme. */
const KEYS = { on: 'zedexams:puff-on', aloud: 'zedexams:puff-aloud' }
const listeners = new Set()

function read(key) {
  try { return localStorage.getItem(KEYS[key]) !== '0' } catch { return true }
}
let now = { on: read('on'), aloud: read('aloud') }

export const puffPrefs = () => now
export function setPuffPref(key, value) {
  if (now[key] === value) return
  now = { ...now, [key]: value }
  try { localStorage.setItem(KEYS[key], value ? '1' : '0') } catch { /* it holds until the page is closed */ }
  listeners.forEach((tell) => tell())
}
export function onPuffPrefs(tell) {
  listeners.add(tell)
  return () => listeners.delete(tell)
}
