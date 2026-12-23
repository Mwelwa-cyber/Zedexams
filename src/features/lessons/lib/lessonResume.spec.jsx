import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { getDoc, setDoc } = vi.hoisted(() => ({ getDoc: vi.fn(), setDoc: vi.fn() }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => `${col}/${id}`, getDoc, setDoc, serverTimestamp: () => 'now',
}))
vi.mock('../../../firebase/config', () => ({ db: {} }))

import useLessonResume from './lessonResume'

const lesson = { id: 'l1', title: 'L' }
const stored = (data) => getDoc.mockResolvedValue({ exists: () => Boolean(data), data: () => data })
const patches = () => setDoc.mock.calls.map((c) => c[1])
const flush = () => act(async () => {})
const open = (props = {}) => renderHook((p) => useLessonResume(p), {
  initialProps: { uid: 'u', lesson, index: 1, slideCount: 4, complete: false, ...props },
})

beforeEach(() => {
  vi.clearAllMocks()
  setDoc.mockResolvedValue(undefined)
})

describe('useLessonResume', () => {
  it('records the position of an unfinished lesson', async () => {
    stored(null)
    const { unmount } = open()
    await flush()
    unmount()
    await flush()
    expect(patches()[0]).toMatchObject({ status: 'in-progress', lastOpenedAt: 'now' })
    expect(patches()[1]).toMatchObject({ status: 'in-progress', percent: 50 })
  })

  it('never takes a finished lesson back to in progress', async () => {
    stored({ status: 'completed', percent: 100 })
    const { unmount } = open()
    await flush()
    unmount()
    await flush()
    expect(patches()).toHaveLength(1)
    expect(patches()[0]).toMatchObject({ lastOpenedAt: 'now' })
    expect(patches()[0]).not.toHaveProperty('status')
  })

  it('stays finished when the learner replays and leaves half way', async () => {
    stored(null)
    const { rerender, unmount } = open()
    await flush()
    rerender({ uid: 'u', lesson, index: 3, slideCount: 4, complete: true })
    rerender({ uid: 'u', lesson, index: 0, slideCount: 4, complete: false })
    unmount()
    await flush()
    expect(patches().at(-1)).toMatchObject({ status: 'completed', percent: 100 })
  })
})
