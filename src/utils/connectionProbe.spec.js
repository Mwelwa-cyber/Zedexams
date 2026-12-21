import { describe, it, expect, vi } from 'vitest'
import { connectionProbeRequest, probeConnection } from './connectionProbe.js'

describe('connectionProbeRequest', () => {
  it('probes the page own origin on the web, so CSP connect-src self always allows it', () => {
    const { url, init } = connectionProbeRequest({ native: false })
    expect(url.startsWith('/zedexams-logo.png?')).toBe(true)
    expect(init.mode).toBeUndefined()
    expect(init.cache).toBe('no-store')
  })

  it('probes the live site in no-cors mode inside the Android app (origin https://localhost)', () => {
    const { url, init } = connectionProbeRequest({ native: true })
    expect(url.startsWith('https://zedexams.com/zedexams-logo.png?')).toBe(true)
    expect(init.mode).toBe('no-cors')
    expect(init.method).toBe('HEAD')
  })
})

describe('probeConnection', () => {
  it('counts an opaque no-cors response as reachable in the app', async () => {
    const fetchImpl = vi.fn(async () => ({ type: 'opaque', ok: false, status: 0 }))
    await expect(probeConnection({ native: true, fetchImpl })).resolves.toBe('ok')
  })

  it('reports ok for a normal 200 on the web', async () => {
    const fetchImpl = vi.fn(async () => ({ type: 'basic', ok: true, status: 200 }))
    await expect(probeConnection({ native: false, fetchImpl })).resolves.toBe('ok')
  })

  it('reports down for an error status on the web', async () => {
    const fetchImpl = vi.fn(async () => ({ type: 'basic', ok: false, status: 503 }))
    await expect(probeConnection({ native: false, fetchImpl })).resolves.toBe('down')
  })

  it('reports down when the network fails', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(probeConnection({ native: true, fetchImpl })).resolves.toBe('down')
  })
})
