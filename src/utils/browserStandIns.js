/**
 * The few browser functions PDF.js needs that an old Android phone's WebView
 * does not have. Its "legacy" build adds most of what is missing, not these.
 * Without them a past paper on such a phone was a blank page.
 *
 * Only what is missing is added, and nothing a browser already has is touched.
 * Node-tested by taking the real ones away (test:browser-stand-ins).
 */

function add(target, name, value) {
  if (target && typeof target[name] !== 'function') {
    Object.defineProperty(target, name, { value, writable: true, configurable: true })
  }
}

function at(index) {
  const i = Math.trunc(index) || 0
  return this[i < 0 ? this.length + i : i]
}

function copy(value, seen) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol') throw new TypeError(`${typeof value} could not be cloned`)
    return value
  }
  if (seen.has(value)) return seen.get(value)
  const keep = (made) => { seen.set(value, made); return made }
  if (value instanceof Date) return keep(new Date(value.getTime()))
  if (value instanceof RegExp) return keep(new RegExp(value.source, value.flags))
  if (value instanceof ArrayBuffer) return keep(value.slice(0))
  if (ArrayBuffer.isView(value)) {
    const buffer = copy(value.buffer, seen)
    return keep(new value.constructor(buffer, value.byteOffset, value.length ?? value.byteLength))
  }
  if (value instanceof Map) {
    const made = keep(new Map())
    value.forEach((v, k) => made.set(copy(k, seen), copy(v, seen)))
    return made
  }
  if (value instanceof Set) {
    const made = keep(new Set())
    value.forEach((v) => made.add(copy(v, seen)))
    return made
  }
  if (value instanceof Error) {
    const made = keep(new Error(value.message))
    made.name = value.name
    return made
  }
  // A picture or a file is handed over, not copied: nothing changes it after.
  const proto = Object.getPrototypeOf(value)
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value
  if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value
  const made = keep(Array.isArray(value) ? [] : proto === null ? Object.create(null) : {})
  Object.keys(value).forEach((key) => { made[key] = copy(value[key], seen) })
  return made
}

export function addBrowserStandIns(scope = globalThis) {
  add(scope.Promise, 'withResolvers', function withResolvers() {
    let resolve
    let reject
    const promise = new this((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
  })
  add(scope.Array.prototype, 'at', at)
  add(scope.String.prototype, 'at', at)
  add(Object.getPrototypeOf(scope.Uint8Array.prototype), 'at', at)
  add(scope.String.prototype, 'replaceAll', function replaceAll(find, to) {
    if (find instanceof RegExp) return this.replace(find, to)
    const pattern = new RegExp(String(find).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
    return this.replace(pattern, to)
  })
  add(scope.Object, 'hasOwn', (obj, key) => Object.prototype.hasOwnProperty.call(obj, key))
  add(scope, 'structuredClone', (value) => copy(value, new Map()))
}
