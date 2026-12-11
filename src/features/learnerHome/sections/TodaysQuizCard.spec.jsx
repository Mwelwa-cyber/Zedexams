/**
 * Home's Today's Quiz card: a slow or failed first load.
 *
 * A learner reported the card sitting on "Loading…" for a long time before
 * it showed Play. The first call of the day can wait on a server start, so
 * the card now says it is still working after a few seconds, retries once
 * on its own, and only then says it could not load.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getTodaysQuiz = vi.fn()

// The real card logic, the mocked call. The feature's index also pulls in
// the Firebase SDK, which a unit test has no config for.
vi.mock('../../dailyQuiz', async () => {
  const core = await vi.importActual('../../dailyQuiz/lib/dailyQuizCore.js')
  return {
    buildDailyCard: core.buildDailyCard,
    DAILY_CARD_STATE: core.DAILY_CARD_STATE,
    getTodaysQuiz: (...args) => getTodaysQuiz(...args),
  }
})
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

import TodaysQuizCard from './TodaysQuizCard'

const READY = {
  ranked: true,
  alreadyPlayed: false,
  questions: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
}

function renderCard() {
  return render(
    <MemoryRouter>
      <TodaysQuizCard />
    </MemoryRouter>,
  )
}

async function flush(ms = 0) {
  await act(async () => {
    if (ms) await vi.advanceTimersByTimeAsync(ms)
    await Promise.resolve()
  })
}

describe('TodaysQuizCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getTodaysQuiz.mockReset()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('says it is still loading after a few seconds', async () => {
    getTodaysQuiz.mockReturnValue(new Promise(() => {}))
    renderCard()
    expect(screen.getByText('Loading…')).toBeTruthy()
    await flush(6500)
    expect(screen.getByText(/Still loading/)).toBeTruthy()
  })

  it('retries once on its own and then shows Play', async () => {
    getTodaysQuiz
      .mockRejectedValueOnce(new Error('deadline-exceeded'))
      .mockResolvedValueOnce(READY)
    renderCard()
    await flush()
    await flush(1600)
    await flush()
    expect(getTodaysQuiz).toHaveBeenCalledTimes(2)
    expect(screen.getByText('5 questions · once a day')).toBeTruthy()
  })

  it('says it could not load only after the retry fails too', async () => {
    getTodaysQuiz.mockRejectedValue(new Error('unavailable'))
    renderCard()
    await flush()
    await flush(1600)
    await flush()
    expect(getTodaysQuiz).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/could not load it just now/)).toBeTruthy()
  })
})
