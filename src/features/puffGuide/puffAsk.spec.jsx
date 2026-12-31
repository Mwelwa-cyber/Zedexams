import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ now: {} }))
const settings = vi.hoisted(() => ({ now: {} }))
const native = vi.hoisted(() => ({ now: false }))
const server = vi.hoisted(() => vi.fn())
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth.now }))
vi.mock('../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => settings.now }))
vi.mock('../../shared/hooks/useConsentAnswered', () => ({ default: () => true }))
vi.mock('../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../utils/runtime.js', async (real) => ({ ...(await real()), isNativePlatform: () => native.now }))
vi.mock('../teacherSettings', () => ({ TeacherSetup: () => null }))
vi.mock('./components/PuffFigure', () => ({ default: () => <i />, PuffResting: () => <i /> }))
vi.mock('../../services/puffAsk.js', () => ({ askPuff: server, soundOf: () => new Blob(['x']) }))
const talk = vi.hoisted(() => ({ said: [], hushed: 0, find: null }))
vi.mock('../../shared/characters/voice/talk.js', () => ({
  createTalk: (voices) => ({
    speak: (who, words, wait, how) => { talk.said.push([words, how?.recorded === true]) }, hush: () => { talk.hushed++ }, isTalking: () => false, said: () => 0, ready: () => {},
    isRecorded: (who, words) => Boolean(voices.find(who, words.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim())),
  }),
}))
vi.mock('../../services/friendVoices.js', () => ({ createVoices: () => ({ bring: async () => {}, find: () => null }) }))

const { default: PuffGuide } = await import('./components/PuffGuide')
const { theAsking, theGuide } = await import('./lib/theGuide')
const { setPuffPref } = await import('./lib/puffPrefs')
const { ASK, MIC } = await import('./lib/askLines')

const TEACHER = { currentUser: { uid: 't1', metadata: { creationTime: 'Mon, 06 Jan 2025 10:00:00 GMT' } }, userProfile: { role: 'teacher', displayName: 'Grace Phiri' }, isAdmin: false, isTeacher: true }
const flags = (answers) => { settings.now = { settings: { featureFlags: { puffForTeachers: true, puffAnswersForTeachers: answers } }, live: true } }
function Where() { return <b data-testid="where">{useLocation().pathname}</b> }
const show = (path = '/teacher') => render(<MemoryRouter initialEntries={[path]}><Where /><PuffGuide /></MemoryRouter>)
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const box = () => screen.getByRole('textbox', { name: /Ask Puff/ })
const bubble = () => document.querySelector('.puff-bubble').textContent
const settle = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve() })
const ask = async (words) => { fireEvent.change(box(), { target: { value: words } }); press('Ask'); await settle() }
const open = async () => { press('Puff, your guide'); await settle() }

let replies
beforeEach(() => {
  auth.now = TEACHER
  flags(true)
  native.now = false
  talk.said = []; talk.hushed = 0
  replies = { left: { left: 5, plan: 'free' }, ask: { status: 'answer', id: 'answer-1', words: 'Open Assessments. Then choose your class.', part: 'assessment-papers', fresh: true, left: 4 }, voice: { status: 'ready', audioBase64: '', seconds: 3 } }
  server.mockReset()
  server.mockImplementation(async (data) => replies[data.do])
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  delete window.SpeechRecognition
})
afterEach(() => {
  act(() => { theGuide.corner(); setPuffPref('on', true); setPuffPref('aloud', true); theAsking.use(null) })
  cleanup()
})

describe('asking Puff', () => {
  it('is not there while its switch is off, except for an admin', async () => {
    flags(false)
    show()
    await open()
    expect(screen.queryByRole('textbox', { name: /Ask Puff/ })).toBeNull()
    expect(server).not.toHaveBeenCalled()
    cleanup()
    act(() => theGuide.corner())
    auth.now = { ...TEACHER, isAdmin: true, isTeacher: false }
    show()
    await open()
    expect(box()).toBeInTheDocument()
  })
  it('shows the question, the answer, how many are left, and the way to the page', async () => {
    show()
    await open()
    expect(screen.getByText('5 questions left today')).toBeInTheDocument()
    await ask('How do I set a paper?')
    expect(server).toHaveBeenCalledWith({ do: 'ask', question: 'How do I set a paper?', page: 'home' })
    expect(screen.getByText('How do I set a paper?')).toBeInTheDocument()
    expect(bubble()).toBe(replies.ask.words)
    expect(screen.getByText('4 questions left today')).toBeInTheDocument()
    expect(talk.said.at(-1)).toEqual([replies.ask.words, true])
    expect(box().value).toBe('')
    press('Open Assessments')
    expect(screen.getByTestId('where').textContent).toMatch(/^\/teacher\/assessment-papers\//)
    expect(bubble()).toBe('Here is Assessments.')
  })
  it('opens a page without a question to the server', async () => {
    show()
    await open()
    server.mockClear()
    await ask('Open the class register')
    expect(server).not.toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).not.toBe('/teacher')
  })
  it('offers the list of pages when there is none by that name', async () => {
    show()
    await open()
    await ask('Open the kitchen')
    expect(bubble()).toBe(ASK.noPage)
    press('See all the pages')
    expect(screen.getByRole('dialog', { name: 'Which part?' })).toBeInTheDocument()
  })
  it('at the limit tells a Free teacher about Pro', async () => {
    replies.ask = { status: 'limit', plan: 'free', left: 0 }
    show()
    await open()
    await ask('How do I set a paper?')
    expect(bubble()).toContain(ASK.limitPro)
    expect(screen.getByText('No questions left today')).toBeInTheDocument()
    expect(box().placeholder).toBe('Ask me to open a page')
    press('See the plans')
    expect(screen.getByTestId('where').textContent).toBe('/teacher/subscription')
  })
  it('points to Help & Support when Puff is not sure, and says when the AI is back', async () => {
    replies.ask = { status: 'unsure', part: null, left: 5 }
    show()
    await open()
    await ask('How do I add a shop?')
    expect(screen.getByRole('button', { name: 'Open Help & Support' })).toBeInTheDocument()
    replies.ask = { status: 'resting', until: '1 January', left: 5 }
    await ask('How do I set a paper?')
    expect(screen.getByText('New questions open again on 1 January.')).toBeInTheDocument()
  })
  it('offers the page it knows first when it is not sure, with Help & Support beside it', async () => {
    replies.ask = { status: 'unsure', part: 'lesson-plans', left: 5 }
    show('/teacher/lesson-plans/new')
    await open()
    await ask('how do I create a lesson plan')
    const labels = () => [...document.querySelectorAll('.puff-answers button')].map((b) => [b.textContent, b.className])
    expect(labels()).toEqual([['Show me step by step', 'puff-main'], ['Open Help & Support', '']])
    replies.ask = { status: 'unsure', part: 'schemes', left: 5 }
    await ask('Can a scheme sing?')
    expect(labels()).toEqual([['Open Schemes of Work', 'puff-main'], ['Open Help & Support', '']])
    press('Open Schemes of Work')
    expect(screen.getByTestId('where').textContent).not.toBe('/teacher/lesson-plans/new')
  })
  it('goes through the page step by step when the teacher is on it already', async () => {
    replies.ask = { ...replies.ask, part: 'schemes' }
    show('/teacher/generate/scheme-of-work')
    await open()
    await ask('How do I make a scheme?')
    press('Show me step by step')
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument()
  })
  it('writes its own lines without another voice, and has no Hear again for them', async () => {
    replies.ask = { status: 'off', left: 5 }
    show()
    await open()
    talk.said = []
    await ask('Who won the match?')
    expect(bubble()).toBe(ASK.off)
    expect(talk.said).toEqual([])
    expect(screen.queryByRole('button', { name: /^Hear/ })).toBeNull()
  })
  it('stays on the screen while a teacher types, with Enter to ask', async () => {
    show()
    await open()
    expect(document.querySelector('.puff-panel').className).toContain('zx-hide-on-keyboard')
    fireEvent.focus(box())
    expect(document.querySelector('.puff-panel').className).toContain('is-typing')
    expect(document.querySelector('.puff-panel').className).not.toContain('zx-hide-on-keyboard')
    fireEvent.change(box(), { target: { value: 'How do I set a paper?' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    await settle()
    expect(bubble()).toBe(replies.ask.words)
  })
})

describe('the microphone', () => {
  let ears
  class Ears { constructor() { ears = this } start() { this.onstart() } stop() { this.onend() } abort() { this.dropped = true } }
  const hear = (words) => act(() => ears.onresult({ results: [[{ transcript: words }]] }))
  it('is not in the Android app, nor in a browser that cannot hear', async () => {
    show()
    await open()
    expect(screen.queryByRole('button', { name: 'Speak your question' })).toBeNull()
    fireEvent.focus(box())
    expect(screen.getByText('To speak, press the microphone on your keyboard.')).toBeInTheDocument()
    window.SpeechRecognition = Ears
    native.now = true
    cleanup()
    act(() => theGuide.corner())
    show()
    await open()
    expect(screen.queryByRole('button', { name: 'Speak your question' })).toBeNull()
  })
  it('puts the words in the box, stops Puff, and never asks by itself', async () => {
    window.SpeechRecognition = Ears
    show()
    await open()
    server.mockClear()
    const before = talk.hushed
    press('Speak your question')
    expect(talk.hushed).toBeGreaterThan(before)
    expect(screen.getByText(MIC.listening)).toBeInTheDocument()
    hear('how do I set')
    hear('how do I set a paper')
    expect(box().value).toBe('how do I set a paper')
    press('Speak your question')
    expect(screen.getByText(MIC.ready)).toBeInTheDocument()
    expect(server).not.toHaveBeenCalled()
    press('Ask')
    await settle()
    expect(server).toHaveBeenCalledWith(expect.objectContaining({ do: 'ask', question: 'how do I set a paper' }))
  })
  it('stops by itself after a silence, and says what went wrong', async () => {
    window.SpeechRecognition = Ears
    show()
    await open()
    vi.useFakeTimers()
    press('Speak your question')
    hear('print the register')
    act(() => { vi.advanceTimersByTime(3600) })
    vi.useRealTimers()
    expect(screen.getByText(MIC.ready)).toBeInTheDocument()
    press('Speak your question')
    act(() => { ears.onerror({ error: 'not-allowed' }); ears.onend() })
    expect(screen.getByText(MIC.refused)).toBeInTheDocument()
  })
  it('gives way to the teacher’s own hand, and is off once Puff is closed', async () => {
    window.SpeechRecognition = Ears
    show()
    await open()
    press('Speak your question')
    const first = ears
    fireEvent.change(box(), { target: { value: 'typed' } })
    expect(first.dropped).toBe(true)
    press('Speak your question')
    press('Close')
    expect(ears.dropped).toBe(true)
  })
})
