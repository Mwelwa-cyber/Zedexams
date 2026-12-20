/**
 * GameTools.spec: the two tools above a game question.
 *
 *   • "Report this question" files the report under the GAME (surface "game",
 *     path games/{gameId}/questions/{key}) with what the learner saw.
 *   • It is not shown to a signed-out learner, or when the engine cannot name
 *     the question.
 *   • "Aa" changes the text size, keeps it on the device, and puts it on the
 *     page only while a round's top bar is on screen.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ submitQuestionReport: vi.fn(), user: { uid: 'learner-1' } }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mocks.user }),
}))
vi.mock('../../../services/questionReports', () => ({
  submitQuestionReport: mocks.submitQuestionReport,
}))
vi.mock('../lib/gameSounds', () => ({ isMuted: () => false, toggleMute: () => true }))

import GameTools from './GameTools'
import { GameTopBar } from './protoGameChrome'
import {
  GAME_TEXT_ATTR,
  GAME_TEXT_SIZE_KEY,
  getGameTextSize,
  resetGameTextSizeForTests,
  setGameTextSize,
} from '../lib/gameTextSize'

const tools = (props = {}) => (
  <GameTools
    gameId="english_story_trail_g7"
    questionKey="garden-rescue-q2"
    questionText="Who had the idea of using the hand-washing water?"
    options={['Chipo', 'Mrs Phiri', 'Mutale', 'A parent']}
    questionNumber={2}
    chosenIndex={2}
    context="Story Trail · Garden rescue"
    {...props}
  />
)

beforeEach(() => {
  mocks.submitQuestionReport.mockReset()
  mocks.user = { uid: 'learner-1' }
  window.localStorage.clear()
  resetGameTextSizeForTests()
  document.documentElement.removeAttribute(GAME_TEXT_ATTR)
})

describe('Report this question', () => {
  it('sends a report filed under the game, with the question the learner saw', async () => {
    mocks.submitQuestionReport.mockResolvedValue('sent')
    // Its own key: a sent report is remembered for the visit, and the other
    // cases need the button still unsent.
    render(tools({ questionKey: 'Stage 6 · Q2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Report a mistake in this question' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Wrong answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }))
    await waitFor(() => expect(mocks.submitQuestionReport).toHaveBeenCalledTimes(1))
    expect(mocks.submitQuestionReport).toHaveBeenCalledWith(expect.objectContaining({
      uid: 'learner-1',
      surface: 'game',
      questionPath: 'games/english_story_trail_g7/questions/stage-6-q2',
      reason: 'wrong_answer',
      questionNumber: 2,
      questionText: 'Who had the idea of using the hand-washing water?',
      options: ['Chipo', 'Mrs Phiri', 'Mutale', 'A parent'],
      chosenIndex: 2,
      context: 'Story Trail · Garden rescue',
    }))
  })

  it('says "Report this question" on the button', () => {
    render(tools())
    expect(screen.getByText('Report this question')).toBeInTheDocument()
  })

  it('is not shown to a signed-out learner, or for a question it cannot name', () => {
    mocks.user = null
    render(tools())
    expect(screen.queryByText('Report this question')).toBeNull()
    expect(screen.getByRole('button', { name: 'Text size: Normal' })).toBeInTheDocument()
    cleanup()
    mocks.user = { uid: 'learner-1' }
    render(tools({ questionKey: '' }))
    expect(screen.queryByText('Report this question')).toBeNull()
    cleanup()
    render(tools({ gameId: undefined }))
    expect(screen.queryByText('Report this question')).toBeNull()
  })
})

describe('Aa text size', () => {
  it('offers three sizes, keeps the choice on the device and shows it on the button', () => {
    render(tools())
    const aa = screen.getByRole('button', { name: 'Text size: Normal' })
    expect(aa).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(aa)
    const menu = screen.getByRole('group', { name: 'Text size' })
    expect([...menu.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Normal', 'Large', 'Largest'])
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Large' }))
    expect(screen.queryByRole('group', { name: 'Text size' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Text size: Large' })).toBeInTheDocument()
    expect(window.localStorage.getItem(GAME_TEXT_SIZE_KEY)).toBe('1')
    expect(getGameTextSize()).toBe(1)
  })

  it('Escape closes the menu without changing the size', () => {
    render(tools())
    fireEvent.click(screen.getByRole('button', { name: 'Text size: Normal' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Text size' })).toBeNull()
    expect(getGameTextSize()).toBe(0)
  })

  it('a saved size is read back, and a broken one falls back to Normal', () => {
    window.localStorage.setItem(GAME_TEXT_SIZE_KEY, '2')
    resetGameTextSizeForTests()
    expect(getGameTextSize()).toBe(2)
    window.localStorage.setItem(GAME_TEXT_SIZE_KEY, 'huge')
    resetGameTextSizeForTests()
    expect(getGameTextSize()).toBe(0)
  })

  it('reaches the page only while a round is on screen', () => {
    const root = document.documentElement
    const { unmount } = render(<GameTopBar onExit={() => {}} done={0} total={5} score={0} />)
    expect(root.hasAttribute(GAME_TEXT_ATTR)).toBe(false)
    render(tools())
    fireEvent.click(screen.getByRole('button', { name: 'Text size: Normal' }))
    fireEvent.click(screen.getByRole('button', { name: 'Largest' }))
    expect(root.getAttribute(GAME_TEXT_ATTR)).toBe('2')
    unmount()
    expect(root.hasAttribute(GAME_TEXT_ATTR)).toBe(false)
    // Still chosen, for the next round.
    expect(getGameTextSize()).toBe(2)
    setGameTextSize(0)
  })

  it('grows the reading text and leaves Normal alone', () => {
    const css = readFileSync('src/features/games/gamesProto.css', 'utf8')
    expect(css).toMatch(/html\[data-lhx-text='1'\] \.lhx \.lhx-qline,[\s\S]*?\{ font-size: 19\.5px; \}/)
    expect(css).toMatch(/html\[data-lhx-text='2'\] \.lhx \.lhx-st-para \{ font-size: 21\.5px; \}/)
    expect(css).not.toMatch(/data-lhx-text='0'/)
  })
})

describe('every question game carries the tools', () => {
  for (const file of ['WordPowerGame.jsx', 'PunctuationProGame.jsx', 'StoryTrailGame.jsx', 'LabelItGame.jsx', 'FractionLadderGame.jsx']) {
    it(`${file}`, () => {
      const source = readFileSync(`src/features/games/components/${file}`, 'utf8')
      expect(source).toMatch(/<GameTools\n/)
      expect(source).toMatch(/questionKey=\{/)
    })
  }
})
