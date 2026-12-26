/**
 * Spelling Bee challenge — the screens' promises: a friend is found by code
 * and shown by race name only; the invitation can be accepted or turned
 * down; the waiting screen shows the learner's OWN score and never the
 * other player's; the result compares both word by word; and the round
 * sends the TYPED words (the server marks them), all 10 even after a miss.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../lib/gameSounds', () => ({
  playCorrect: vi.fn(), playWrong: vi.fn(),
  // The round's top bar (GameTopBar) has the sound switch.
  isMuted: vi.fn(() => false), toggleMute: vi.fn(() => true),
}))
vi.mock('../lib/spellingSpeech', () => ({
  speakWord: vi.fn(() => Promise.resolve()),
  warmWord: vi.fn(() => Promise.resolve()),
  stopSpeech: vi.fn(),
  speechAvailable: () => true,
}))

let mockUser = { uid: 'me' }
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser, userProfile: { role: 'learner', grade: 7 } }),
}))

const svc = {
  home: null,
  challenge: null,
  friend: null,
  sent: [],
  submitted: null,
  declined: null,
}
vi.mock('../services/spellingBeeService', () => ({
  loadBeeHome: () => Promise.resolve(svc.home),
  findBeeFriend: (code) => Promise.resolve(svc.friend ?? { found: false, reason: 'not_found', code }),
  sendBeeChallenge: (target) => { svc.sent.push(target); return Promise.resolve({ challenge: { id: 'new1' } }) },
  loadBeeChallenge: () => (svc.getError
    ? Promise.reject(Object.assign(new Error('refused'), { reason: svc.getError }))
    : Promise.resolve({ challenge: svc.challenge })),
  submitBeeRound: (id, answers) => { svc.submitted = { id, answers }; return Promise.resolve({ challenge: svc.challenge }) },
  declineBeeChallenge: (id) => { svc.declined = id; return Promise.resolve({ challenge: { ...svc.challenge, state: 'closed' } }) },
}))

import SpellingBee from './SpellingBee'
import SpellingBeePlay from './SpellingBeePlay'

const WORDS = [
  { word: 'library', sentence: 'We borrowed books from the ___.' },
  { word: 'separate', sentence: 'Keep the two groups ___.' },
]
const BASE = {
  id: 'c1', sentByMe: false, myName: 'Brave Heron', theirName: 'Swift Kudu', grade: 7,
  wordCount: 2, createdAtMs: Date.UTC(2026, 11, 17, 16), expiresAtMs: Date.UTC(2026, 11, 19, 16),
  state: 'open', iPlayed: false, theyPlayed: false, myCorrect: null,
}

function mount(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/games/bee" element={<SpellingBee />} />
        <Route path="/games/bee/:challengeId" element={<SpellingBee />} />
        <Route path="/games/bee/:challengeId/play" element={<SpellingBeePlay />} />
        <Route path="/games" element={<div>games hub</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockUser = { uid: 'me' }
  svc.home = { allowed: true, grade: 7, myName: 'Brave Heron', myCode: 'BH7K5', challenges: [] }
  svc.challenge = null
  svc.friend = null
  svc.sent = []
  svc.submitted = null
  svc.declined = null
  svc.getError = null
  localStorage.clear()
})

describe('Spelling Bee hub', () => {
  it('finds a friend by code and sends the challenge by code', async () => {
    svc.friend = { found: true, name: 'Swift Kudu', grade: 7 }
    mount('/games/bee')
    expect(await screen.findByText('Who do you want to challenge?')).toBeTruthy()
    expect(screen.getByText('BH7K5')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your friend’s code'), { target: { value: 'sk-48a' } })
    expect(await screen.findByText('Code found')).toBeTruthy()
    expect(screen.getByText('Swift Kudu')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send the challenge' }))
    await waitFor(() => expect(svc.sent).toEqual([{ mode: 'friend', code: 'SK48A' }]))
  })

  it('sends my code with the page to type it on, and nothing about me', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } })
    mount('/games/bee')
    fireEvent.click(await screen.findByRole('button', { name: 'Send my code' }))
    expect(await screen.findByText(/Copied/)).toBeTruthy()
    const sent = writeText.mock.calls[0][0]
    expect(sent).toContain('BH7K5')
    expect(sent).toMatch(/\/games\/bee$/)
    expect(sent).not.toContain('Brave Heron')
    vi.unstubAllGlobals()
  })

  it('"Any learner" sends without a code', async () => {
    mount('/games/bee')
    fireEvent.click(await screen.findByRole('radio', { name: /Any Grade 7 learner/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Send the challenge' }))
    await waitFor(() => expect(svc.sent).toEqual([{ mode: 'any' }]))
  })

  it('a refusal from the server is shown in words', async () => {
    svc.home = { allowed: false, reason: 'guardian_off' }
    mount('/games/bee')
    expect(await screen.findByText(/A parent or guardian can switch them on/)).toBeTruthy()
  })
})

describe('Spelling Bee challenge screens', () => {
  it('the invitation can be turned down', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1')
    expect(await screen.findByText('Swift Kudu has challenged you to a Spelling Bee')).toBeTruthy()
    expect(screen.getByText(/Sat 19 Dec, 18:00/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(svc.declined).toBe('c1'))
  })

  it('waiting shows my score and never theirs', async () => {
    svc.challenge = {
      ...BASE, iPlayed: true, theyPlayed: false, myCorrect: 1,
      myWords: [{ ...WORDS[0], right: true, answer: 'library' }, { ...WORDS[1], right: false, answer: 'seperate' }],
    }
    mount('/games/bee/c1')
    expect(await screen.findByText('Your round is done')).toBeTruthy()
    expect(screen.getByText('You spelled 1 of 2 words right.')).toBeTruthy()
    expect(screen.getByText('Not played yet')).toBeTruthy()
    expect(screen.getByText('separate')).toBeTruthy()
  })

  it('the result compares both players word by word', async () => {
    svc.challenge = {
      ...BASE, state: 'done', iPlayed: true, theyPlayed: true, myCorrect: 2,
      result: {
        outcome: 'won', myCorrect: 2, theirCorrect: 1, points: 30,
        perWord: [{ word: 'library', me: true }, { word: 'separate', me: true }],
      },
    }
    mount('/games/bee/c1')
    expect(await screen.findByText('You won the bee!')).toBeTruthy()
    expect(screen.getByText('+30 points')).toBeTruthy()
    expect(screen.getByText('2. separate')).toBeTruthy()
    expect(screen.queryByText('Word by word')).toBe(null)
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Word', 'You'])
    fireEvent.click(screen.getByRole('button', { name: 'Challenge Swift Kudu again' }))
    await waitFor(() => expect(svc.sent).toEqual([{ mode: 'rematch', id: 'c1' }]))
  })
})

// A new word clears the letters in an effect; let it run before typing.
const settled = () => act(async () => {})

describe('Spelling Bee round', () => {
  it('spells every word, a miss included, and sends what was typed', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1/play')
    expect(await screen.findByText('Word 1 of 2')).toBeTruthy()
    await settled()
    const type = (word) => { for (const ch of word) fireEvent.click(screen.getByRole('button', { name: `Letter ${ch}` })) }
    type('library')
    fireEvent.click(screen.getByRole('button', { name: 'Check my spelling' }))
    expect(screen.getByText('Right!')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    expect(await screen.findByText('Word 2 of 2')).toBeTruthy()
    await settled()
    type('seperate')
    fireEvent.click(screen.getByRole('button', { name: 'Check my spelling' }))
    expect(screen.getByText(/Not quite/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send my round' })) })
    await waitFor(() => expect(svc.submitted).toEqual({ id: 'c1', answers: ['library', 'seperate'] }))
  })

  it('wears the shared top bar with no score, and Z gives the verdict', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1/play')
    const label = await screen.findByText('Word 1 of 2')
    expect(label.className).toContain('lhx-nt-label')
    const tags = [...document.querySelectorAll('.lhx-nt-tag')].map((el) => el.textContent)
    expect(tags).toEqual(['Spelling Bee', 'against Swift Kudu'])
    // A bee's points are for the result, so the bar shows no running score.
    expect(document.querySelector('.lhx-nt-score')).toBeNull()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
    expect(screen.getByRole('button', { name: /^(Mute|Unmute) game sounds$/ })).toBeTruthy()

    await settled()
    const type = (word) => { for (const ch of word) fireEvent.click(screen.getByRole('button', { name: `Letter ${ch}` })) }
    type('librery')
    fireEvent.click(screen.getByRole('button', { name: 'Check my spelling' }))
    const miss = screen.getByText(/Not quite/).closest('.lhx-zs')
    expect(miss.className).toContain('is-no')
    expect(miss.querySelector('img.lhx-zs-z').getAttribute('src')).toMatch(/zed-oops/)
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    await screen.findByText('Word 2 of 2')
    await settled()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1')
    type('separate')
    fireEvent.click(screen.getByRole('button', { name: 'Check my spelling' }))
    expect(screen.getByText('Right!').closest('.lhx-zs').className).toContain('is-ok')
  })

  it('the top bar\'s way out goes back to the challenge, and nothing is sent', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1/play')
    await screen.findByText('Word 1 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    await waitFor(() => expect(document.querySelector('.lhx-nt-top')).toBeNull())
    expect(svc.submitted).toBe(null)
  })

  it('a reload after the last word sends the saved round instead of waiting for ever', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    localStorage.setItem('zedexams:spelling-bee:c1:me', JSON.stringify({ answers: ['library', 'seperate'] }))
    mount('/games/bee/c1/play')
    await waitFor(() => expect(svc.submitted).toEqual({ id: 'c1', answers: ['library', 'seperate'] }))
  })

  it('on a shared phone, never sends the other player\'s saved answers', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    localStorage.setItem('zedexams:spelling-bee:c1:other', JSON.stringify({ answers: ['library', 'separate'] }))
    mount('/games/bee/c1/play')
    expect(await screen.findByText('Word 1 of 2')).toBeTruthy()
    expect(svc.submitted).toBe(null)
  })

  it('Enter on a focused button or link belongs to it, not to the spelling', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1/play')
    await screen.findByText('Word 1 of 2')
    for (const ch of 'library') fireEvent.keyDown(window, { key: ch })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Leave the round' }), { key: 'Enter' })
    expect(screen.queryByText('Right!')).toBeNull()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.getByText('Right!')).toBeTruthy()
  })

  it('a guardian switch turned off after the challenge arrived stops the round', async () => {
    svc.getError = 'guardian_off'
    mount('/games/bee/c1/play')
    expect(await screen.findByText(/A parent or guardian can switch them on/)).toBeTruthy()
    expect(svc.submitted).toBe(null)
  })

  it('caps typing at the word length and Rub out takes a letter back', async () => {
    svc.challenge = { ...BASE, words: WORDS }
    mount('/games/bee/c1/play')
    await screen.findByText('Word 1 of 2')
    for (const ch of 'librarysss') fireEvent.click(screen.getByRole('button', { name: `Letter ${ch}` }))
    expect(screen.getByLabelText('Your spelling: library')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rub out' }))
    expect(screen.getByLabelText('Your spelling: librar')).toBeTruthy()
  })
})
