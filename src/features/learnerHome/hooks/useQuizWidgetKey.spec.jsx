import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const status = vi.fn()
const setKey = vi.fn(async () => true)
const issue = vi.fn(async () => ({ key: 'k'.repeat(43) }))

vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => true }))
vi.mock('../../../utils/quizWidgetBridge', () => ({
  quizWidgetStatus: () => status(),
  setQuizWidgetKey: (arg) => setKey(arg),
}))
vi.mock('../lib/quizWidgetKeyCore', async (original) => ({
  ...(await original()),
  // jsdom's TextEncoder and node's crypto disagree about Uint8Array; the real
  // hash is covered by test:android-quiz-widget.
  quizWidgetOwnerTag: async (uid) => `tag-${uid}`,
}))
vi.mock('../../dailyQuiz', () => ({ issueQuizWidgetKey: () => issue() }))

import useQuizWidgetKey from './useQuizWidgetKey'

const comeToFront = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

describe('useQuizWidgetKey', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.restoreAllMocks())

  it('gives a key to a widget placed while the app sat on Home in the background', async () => {
    status.mockResolvedValue({ placed: false, hasKey: false })
    renderHook(() => useQuizWidgetKey('learner-1'))
    await waitFor(() => expect(status).toHaveBeenCalledTimes(1))
    expect(issue).not.toHaveBeenCalled()

    status.mockResolvedValue({ placed: true, hasKey: false })
    await comeToFront()
    await waitFor(() => expect(setKey).toHaveBeenCalledTimes(1))
  })

  it('stops checking once Home is left', async () => {
    status.mockResolvedValue({ placed: false, hasKey: false })
    const { unmount } = renderHook(() => useQuizWidgetKey('learner-1'))
    await waitFor(() => expect(status).toHaveBeenCalledTimes(1))
    unmount()
    await comeToFront()
    expect(status).toHaveBeenCalledTimes(1)
  })
})
