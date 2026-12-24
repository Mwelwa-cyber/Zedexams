import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const getGeneration = vi.fn()
vi.mock('../utils/teacherLibraryService', () => ({ getGeneration: (...a) => getGeneration(...a) }))

import { useGenerationInUrl, restorableOutput } from './useGenerationInUrl'

const wrapperFor = (url) => ({ children }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>

function setup(url, opts = {}) {
  const onRestore = vi.fn()
  const view = renderHook(
    () => ({ gen: useGenerationInUrl({ tool: 'homework', uid: 'u1', onRestore, ...opts }), loc: useLocation() }),
    { wrapper: wrapperFor(url) },
  )
  return { ...view, onRestore }
}

beforeEach(() => vi.clearAllMocks())

describe('restorableOutput', () => {
  const good = { tool: 'homework', status: 'complete', output: { questions: [] } }
  it('accepts a complete generation of the right tool', () => {
    expect(restorableOutput(good, 'homework')).toBe(good.output)
  })
  it('refuses another tool, a failed run, a missing output, and non-objects', () => {
    expect(restorableOutput(good, 'worksheet')).toBeNull()
    expect(restorableOutput({ ...good, status: 'failed' }, 'homework')).toBeNull()
    expect(restorableOutput({ ...good, output: null }, 'homework')).toBeNull()
    expect(restorableOutput(null, 'homework')).toBeNull()
  })
})

describe('useGenerationInUrl', () => {
  it('restores the result named in ?gen= and keeps the other params', async () => {
    getGeneration.mockResolvedValue({ id: 'g1', tool: 'homework', status: 'complete', output: { a: 1 } })
    const { onRestore, result } = setup('/x?gen=g1&grade=7')
    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1))
    expect(onRestore.mock.calls[0][0]).toEqual({ a: 1 })
    expect(result.current.loc.search).toContain('gen=g1')
    expect(result.current.loc.search).toContain('grade=7')
    expect(result.current.gen.restoring).toBe(false)
  })

  it('drops a dead id from the URL instead of retrying it on every refresh', async () => {
    getGeneration.mockResolvedValue(null)
    const { onRestore, result } = setup('/x?gen=gone&grade=7')
    await waitFor(() => expect(result.current.loc.search).not.toContain('gen='))
    expect(result.current.loc.search).toContain('grade=7')
    expect(onRestore).not.toHaveBeenCalled()
  })

  it('drops an id that belongs to a different tool', async () => {
    getGeneration.mockResolvedValue({ id: 'g2', tool: 'worksheet', status: 'complete', output: { a: 1 } })
    const { onRestore, result } = setup('/x?gen=g2')
    await waitFor(() => expect(result.current.loc.search).toBe(''))
    expect(onRestore).not.toHaveBeenCalled()
  })

  it('treats a read error like a dead id', async () => {
    getGeneration.mockRejectedValue(new Error('boom'))
    const { onRestore, result } = setup('/x?gen=g3')
    await waitFor(() => expect(result.current.loc.search).toBe(''))
    expect(onRestore).not.toHaveBeenCalled()
  })

  it('waits for auth before reading', async () => {
    const { rerender } = renderHook(
      ({ uid }) => useGenerationInUrl({ tool: 'homework', uid, onRestore: () => {} }),
      { wrapper: wrapperFor('/x?gen=g1'), initialProps: { uid: null } },
    )
    await new Promise((r) => setTimeout(r, 20))
    expect(getGeneration).not.toHaveBeenCalled()
    getGeneration.mockResolvedValue(null)
    rerender({ uid: 'u1' })
    await waitFor(() => expect(getGeneration).toHaveBeenCalledWith('g1'))
  })

  it('remembering a fresh generation writes the id WITHOUT re-reading it', async () => {
    const { result, onRestore } = setup('/x?grade=7')
    act(() => result.current.gen.rememberGeneration('g9'))
    await waitFor(() => expect(result.current.loc.search).toContain('gen=g9'))
    await new Promise((r) => setTimeout(r, 20))
    expect(getGeneration).not.toHaveBeenCalled()
    expect(onRestore).not.toHaveBeenCalled()
    expect(result.current.loc.search).toContain('grade=7')
  })

  it('forgetting removes only the id', async () => {
    getGeneration.mockResolvedValue({ id: 'g1', tool: 'homework', status: 'complete', output: {} })
    const { result, onRestore } = setup('/x?gen=g1&grade=7')
    await waitFor(() => expect(onRestore).toHaveBeenCalled())
    act(() => result.current.gen.forgetGeneration())
    await waitFor(() => expect(result.current.loc.search).not.toContain('gen='))
    expect(result.current.loc.search).toContain('grade=7')
  })

  it('says when the address named something that could not be opened', async () => {
    getGeneration.mockResolvedValueOnce(null)
    const { result } = setup('/x?gen=gone')
    expect(result.current.gen.openFailed).toBe(false)
    await waitFor(() => expect(result.current.gen.openFailed).toBe(true))
    act(() => result.current.gen.rememberGeneration('g9'))
    expect(result.current.gen.openFailed).toBe(false)
  })
})
