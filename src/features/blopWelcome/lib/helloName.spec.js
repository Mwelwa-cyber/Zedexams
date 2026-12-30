/** The recorded first name: never waited for, and never another child's. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { askForHello, forgetHello, helloOf } from './helloName.js'

const answer = (hello) => ({ status: 'ready', hello, audioBase64: btoa('sound') })
beforeEach(() => { URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn() })
afterEach(() => forgetHello())

it('is there once the server has answered, and asks once', async () => {
  const fetchHello = vi.fn(async () => answer('Hello, Grace!'))
  await askForHello('a', fetchHello)
  await askForHello('a', fetchHello)
  expect(helloOf('a')).toMatchObject({ words: 'Hello, Grace!' })
  expect(fetchHello).toHaveBeenCalledTimes(1)
})
it('stays empty with names off, not approved yet, or no connection', async () => {
  for (const reply of [async () => ({ status: 'off' }), async () => ({ status: 'not-yet' }), async () => { throw new Error('offline') }]) {
    forgetHello()
    expect(await askForHello('a', reply)).toBeNull()
    expect(helloOf('a')).toBeNull()
  }
})
it('does not give one child the name of another on the same phone', async () => {
  let late
  const first = askForHello('a', () => new Promise((r) => { late = r }))
  await askForHello('b', async () => answer('Hello, Joseph!'))
  late(answer('Hello, Grace!'))
  await first
  expect(helloOf('a')).toBeNull()
  expect(helloOf('b').words).toBe('Hello, Joseph!')
})
