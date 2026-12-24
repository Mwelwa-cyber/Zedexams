import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handOverPageFiles, keepTeacherPages, mayInstallNow } from './swFirstInstall'

const set = (target, key, value) => Object.defineProperty(target, key, { value, configurable: true })
let names
let registration
let posted

beforeEach(() => {
  localStorage.clear()
  names = []
  registration = undefined
  posted = vi.fn()
  set(globalThis, 'caches', { keys: async () => names })
  set(navigator, 'connection', { saveData: false })
  set(navigator, 'serviceWorker', { getRegistration: async () => registration, ready: Promise.resolve(), controller: { postMessage: posted } })
  window.matchMedia = () => ({ matches: false })
})
afterEach(() => vi.restoreAllMocks())

describe('who gets the offline install on a first visit', () => {
  it('is everyone who has not asked to save data', async () => {
    expect(await mayInstallNow()).toBe(true)
  })

  it('is not a passing visitor on a phone set to save data, or with our own switch on', async () => {
    set(navigator, 'connection', { saveData: true })
    expect(await mayInstallNow()).toBe(false)
    set(navigator, 'connection', undefined)
    localStorage.setItem('examprep:dataSaver', 'true')
    expect(await mayInstallNow()).toBe(false)
  })

  it('is still anyone with something here: an account, a saved paper, the app installed', async () => {
    set(navigator, 'connection', { saveData: true })
    names = ['zedexams-papers-offline']
    expect(await mayInstallNow()).toBe(true)
    names = []
    localStorage.setItem('auth:hasSession', '1')
    expect(await mayInstallNow()).toBe(true)
    localStorage.clear()
    registration = {}
    expect(await mayInstallNow()).toBe(true)
    registration = undefined
    window.matchMedia = () => ({ matches: true })
    expect(await mayInstallNow()).toBe(true)
  })
})

describe('a page opened before the worker was in charge', () => {
  const at = (path) => ({ name: `${window.location.origin}${path}` })
  const files = [at('/assets/PaperQuizPage-a.js'), at('/assets/x-b.css'), at('/assets/pic-c.png'), at('/boot.js'), { name: 'https://fonts.test/assets/a.js' }]
  const loaded = (workerStart) => vi.spyOn(performance, 'getEntriesByType')
    .mockImplementation((type) => (type === 'navigation' ? [{ workerStart }] : files))

  it('hands the worker its own scripts and styles, and nothing else', async () => {
    loaded(0)
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const done = handOverPageFiles()
    await vi.runAllTimersAsync()
    await done
    vi.useRealTimers()
    expect(posted).toHaveBeenCalledWith({ type: 'KEEP_FILES', paths: ['/assets/PaperQuizPage-a.js', '/assets/x-b.css'] })
  })

  it('has nothing to hand over once the worker serves the page', async () => {
    loaded(12)
    await handOverPageFiles()
    expect(posted).not.toHaveBeenCalled()
  })
})

// Opened at "/" and moved on to /teacher, a window still says "/" to the worker.
it('the teacher menu tells the worker a teacher is here, once a visit', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  set(navigator, 'serviceWorker', { ready: Promise.resolve(), controller: null })
  const early = keepTeacherPages()
  await vi.runAllTimersAsync()
  await early
  set(navigator, 'serviceWorker', { ready: Promise.resolve(), controller: { postMessage: posted } })
  const both = [keepTeacherPages(), keepTeacherPages()]
  await vi.runAllTimersAsync()
  await Promise.all(both)
  await keepTeacherPages()
  vi.useRealTimers()
  expect(posted.mock.calls).toEqual([[{ type: 'KEEP_FILES', paths: [], teacher: true }]])
})
