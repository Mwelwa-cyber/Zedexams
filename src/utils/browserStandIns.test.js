// What an old Android phone's browser is missing, and the stand-ins for it.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addBrowserStandIns } from './browserStandIns.js'

const typed = Object.getPrototypeOf(Uint8Array.prototype)
const real = {
  withResolvers: Promise.withResolvers, arrayAt: Array.prototype.at, stringAt: String.prototype.at,
  typedAt: typed.at, replaceAll: String.prototype.replaceAll, hasOwn: Object.hasOwn, clone: globalThis.structuredClone,
}

// Nothing a browser has is replaced.
addBrowserStandIns()
assert.equal(Array.prototype.at, real.arrayAt)
assert.equal(globalThis.structuredClone, real.clone)

delete Promise.withResolvers
delete Array.prototype.at
delete String.prototype.at
delete typed.at
delete String.prototype.replaceAll
delete Object.hasOwn
delete globalThis.structuredClone
addBrowserStandIns()

const { promise, resolve } = Promise.withResolvers()
resolve(7)
assert.equal(await promise, 7)
assert.equal([1, 2, 3].at(-1), 3)
assert.equal([1, 2, 3].at(9), undefined)
assert.equal('abc'.at(-2), 'b')
assert.equal(new Uint8Array([4, 5]).at(-1), 5)
assert.equal('a.b.c'.replaceAll('.', '-'), 'a-b-c')
assert.equal('a1b2'.replaceAll(/\d/g, ''), 'ab')
assert.equal(Object.hasOwn({ a: 1 }, 'a'), true)
assert.deepEqual(Object.keys([1]), ['0'], 'a stand-in never shows up in a loop')

const loop = { n: 1, list: [new Date(5), new Map([['k', new Set([1])]])], bytes: new Uint8Array([1, 2, 3]).subarray(1) }
loop.self = loop
const made = structuredClone(loop)
assert.notEqual(made, loop)
assert.equal(made.self, made)
assert.equal(made.list[0].getTime(), 5)
assert.equal(made.list[1].get('k').has(1), true)
assert.deepEqual([...made.bytes], [2, 3])
made.bytes[0] = 9
assert.equal(loop.bytes[0], 2, 'the copy has its own bytes')
assert.throws(() => structuredClone({ f() {} }), TypeError)

Promise.withResolvers = real.withResolvers
Object.hasOwn = real.hasOwn
globalThis.structuredClone = real.clone

// The stand-ins are only there once a PDF opens. The rest of the app must not
// lean on Object.hasOwn: saving a question crashed on phones without it.
const src = fileURLToPath(new URL('..', import.meta.url))
const bad = []
for (const file of readdirSync(src, { recursive: true })) {
  if (!/\.jsx?$/.test(file) || /\.(test|spec)\.jsx?$/.test(file) || file.endsWith('browserStandIns.js')) continue
  if (/Object\.hasOwn\(/.test(readFileSync(join(src, file), 'utf8'))) bad.push(file)
}
assert.deepEqual(bad, [], 'use Object.prototype.hasOwnProperty.call instead')
console.log('browserStandIns.test.js: all assertions passed')
