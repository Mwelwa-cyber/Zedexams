import { describe, it, expect, vi } from 'vitest'

const options = vi.hoisted(() => new Map())
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name, opts) => { options.set(name, opts); return () => {} },
}))
vi.mock('../firebase/config', () => ({ default: {} }))

await import('./testPaperDiagram')
await import('./generateDiagram')

const SDK_DEFAULT_MS = 70_000

describe('slow picture callables', () => {
  // Server timeoutSeconds. Without the option the SDK gives up at 70 seconds
  // while the server finishes and spends the teacher's allowance.
  it.each([
    ['redrawTestPaperDiagram', 300],
    ['rebuildTableFromImage', 120],
    ['generateDiagram', 120],
  ])('%s waits for the server', (name, serverSeconds) => {
    expect(options.has(name)).toBe(true)
    expect(options.get(name)?.timeout ?? SDK_DEFAULT_MS).toBeGreaterThan(serverSeconds * 1000)
  })
})
