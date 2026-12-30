import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ now: {} }))
const settings = vi.hoisted(() => ({ now: { settings: { featureFlags: { puffForTeachers: true } }, live: true } }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth.now }))
vi.mock('../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => settings.now }))
vi.mock('../../shared/hooks/useConsentAnswered', () => ({ default: () => true }))
vi.mock('../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../teacherSettings', () => ({ TeacherSetup: ({ onClose }) => <div data-puff-step="name"><button type="button" onClick={onClose}>Exit setup</button></div> }))
vi.mock('./components/PuffFigure', () => ({ default: () => <i />, PuffResting: () => <i /> }))
const talk = vi.hoisted(() => ({ said: [], talking: false }))
vi.mock('../../shared/characters/voice/talk.js', () => ({
  createTalk: () => ({ speak: (who, words) => { talk.said.push(words) }, hush: () => {}, isTalking: () => talk.talking }),
}))
vi.mock('../../services/friendVoices.js', () => ({ createVoices: () => ({ bring: async () => {}, find: () => null }) }))

const { default: PuffGuide } = await import('./components/PuffGuide')
const { theGuide } = await import('./lib/theGuide')
const { setPuffPref } = await import('./lib/puffPrefs')
const { usePuffAvailable } = await import('./lib/usePuff')
const { findPlace, isChosen, pageNow } = await import('./lib/findPlace')
const { LINES } = await import('./lib/lines')
const { partOf } = await import('./lib/partAt')

const OLD = { currentUser: { uid: 't1', metadata: { creationTime: 'Mon, 06 Jan 2025 10:00:00 GMT' } }, userProfile: { role: 'teacher', displayName: 'Mrs Grace Phiri' }, isAdmin: false, isTeacher: true }
const NEW = { ...OLD, currentUser: { uid: 't2', metadata: { creationTime: new Date().toUTCString() } } }

const page = (html) => { const root = document.createElement('div'); root.innerHTML = html; document.body.append(root); return root }
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms) })
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const bubble = () => document.querySelector('[data-puff] [role="status"]').textContent

function Where() { return <b>{useLocation().pathname}</b> }
function show(path, studio = null) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <div className="tshell-root"><main><Routes><Route path="*" element={studio} /></Routes></main></div>
      <Where />
      <PuffGuide />
    </MemoryRouter>,
  )
}
const Scheme = () => (
  <div>
    <fieldset><legend>Curriculum</legend><button type="button" aria-pressed="false">Competency-Based Curriculum (CBC)</button><button type="button" aria-pressed="true">Previous Curriculum</button></fieldset>
    <label htmlFor="g">Class / Grade</label><select id="g" defaultValue=""><option value="">Choose</option><option value="G5">Grade 5</option></select>
    <label htmlFor="s">Subject</label><select id="s" defaultValue=""><option value="">Choose</option><option value="M">Mathematics</option></select>
  </div>
)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  auth.now = OLD
  talk.said = []; talk.talking = false
  window.CSS ??= {}
  window.CSS.escape ??= (s) => s
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  act(() => { theGuide.corner(); setPuffPref('on', true); setPuffPref('aloud', true) })
  cleanup()
  vi.advanceTimersByTime(4000) // the guide outlives the shell for a moment
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('findPlace', () => {
  it('goes by the words a teacher reads', () => {
    const root = page('<label for="a">Class / Grade *</label><select id="a"></select><button><b>Create tasks</b><span>Ready to print</span></button><p>Create a scheme</p>')
    expect(findPlace(root, ['select', 'Class / Grade']).id).toBe('a')
    expect(findPlace(root, ['button', 'Create tasks']).tagName).toBe('BUTTON')
    expect(findPlace(root, ['button', 'Delete'])).toBeNull()
  })
  it('takes either name of a button that changes its words', () => {
    const root = page('<button>Change photo</button>')
    expect(findPlace(root, ['button', 'Upload photo|Change photo'])).toBe(root.firstChild)
  })
  it('keeps to the page, or to the dialog that is open on it, and never finds Puff itself', () => {
    const root = page('<div class="tshell-root"><nav><a>Class List</a></nav><main><button data-puff>Class List</button><h2>Class List</h2></main></div>')
    expect(pageNow().tagName).toBe('MAIN')
    expect(findPlace(pageNow(), ['button', 'Class List'])).toBeNull()
    expect(findPlace(pageNow(document, true), ['button', 'Class List']).tagName).toBe('A')
    root.insertAdjacentHTML('beforeend', '<div aria-modal="true"><button>Save</button></div>')
    expect(findPlace(pageNow(), ['button', 'Save']).textContent).toBe('Save')
  })
  it('knows a choice that was made already', () => {
    const root = page('<select><option value="">Choose</option><option value="a">A</option></select><div><button aria-pressed="true">New</button></div>')
    expect(isChosen(root.children[0])).toBe(false)
    expect(isChosen(root.children[1])).toBe(true)
    expect(isChosen(null)).toBe(false)
  })
})

describe('Puff in the corner', () => {
  it('explains the page a teacher is on, with two buttons', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    press('Puff, your guide')
    expect(bubble()).toBe(LINES.help)
    press('Explain Schemes of Work')
    expect(bubble()).toBe(partOf('schemes').what)
    expect(screen.getByRole('button', { name: 'Step by step' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Something else' })).toBeInTheDocument()
  })
  it('goes on from a choice that is made already, and waits for one that is not', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    press('Puff, your guide'); press('Explain Schemes of Work'); press('Step by step')
    expect(bubble()).toBe('Choose the curriculum.')
    pass(6000)
    expect(bubble()).toBe('Choose your class.')
    pass(20000)
    expect(bubble()).toBe('Choose your class.')
    fireEvent.change(document.getElementById('g'), { target: { value: 'G5' } })
    pass(1000)
    expect(bubble()).toBe('Choose your subject.')
    expect(screen.getByText('Step 3 of 8')).toBeInTheDocument()
    press('Back')
    expect(bubble()).toBe('Choose your class.')
  })
  it('opens another part and explains it there', () => {
    show('/teacher/library')
    press('Puff, your guide'); press('Pick a part of ZedExams')
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the parts' }), { target: { value: 'marks once' } })
    fireEvent.click(screen.getByRole('button', { name: /^Mark Schedule/ }))
    expect(screen.getByText('/teacher/generate/mark-schedule')).toBeInTheDocument()
    expect(bubble()).toBe(partOf('mark-schedule').what)
  })
  it('explains a page it cannot stand on from where the teacher is, and offers to open it', () => {
    show('/teacher')
    act(() => theGuide.explain('past-papers'))
    expect(screen.getByText('/teacher')).toBeInTheDocument()
    press('Open Past Papers')
    expect(screen.getByText('/papers')).toBeInTheDocument()
  })
  it('says so when the plan shows only a sample', () => {
    show('/teacher/generate/record-of-work', <div data-puff-sample=""><button type="button">Unlock</button></div>)
    act(() => theGuide.explain('record-of-work'))
    pass(3000)
    expect(bubble()).toMatch(/only a sample on your plan/)
    press('Step by step')
    expect(bubble()).toMatch(/only a sample on your plan/)
    expect(theGuide.lit()?.textContent).toBe('Unlock')
  })
  it('puts a light on a box a teacher asks about', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    act(() => theGuide.explain('schemes'))
    press('Something else'); press('What is this box or button?'); press('Subject')
    expect(theGuide.lit().id).toBe('s')
  })
  it('steps behind a dialog, and stays away once it is turned off', () => {
    show('/teacher')
    const dialog = page('<div aria-modal="true"></div>')
    pass(600)
    expect(screen.queryByRole('button', { name: 'Puff, your guide' })).toBeNull()
    dialog.remove(); pass(600)
    expect(screen.getByRole('button', { name: 'Puff, your guide' })).toBeInTheDocument()
    act(() => setPuffPref('on', false))
    pass(5000)
    expect(screen.queryByRole('button', { name: 'Puff, your guide' })).toBeNull()
  })
})

describe('a new teacher', () => {
  it('is welcomed by name, once, and led to the profile', () => {
    auth.now = NEW
    show('/teacher')
    expect(screen.getByRole('dialog')).toHaveTextContent('welcome to ZedExams, Grace')
    press('Start with Puff')
    expect(bubble()).toBe(LINES.name)
    press('Exit setup')
    expect(bubble()).toBe(LINES.quiet)
    cleanup()
    act(() => theGuide.corner())
    show('/teacher')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('can say not now', () => {
    auth.now = NEW
    show('/teacher')
    press('Not now')
    expect(bubble()).toBe(LINES.quiet)
  })
})

describe('who has Puff', () => {
  function Has() { return <b>{String(usePuffAvailable())}</b> }
  const has = (who, featureFlags, live = true) => { auth.now = who; settings.now = { settings: { featureFlags }, live }; const { container, unmount } = render(<Has />); const text = container.textContent; unmount(); return text }
  afterEach(() => { settings.now = { settings: { featureFlags: { puffForTeachers: true } }, live: true } })
  it('teachers once the switch is on, admins always, learners never', () => {
    expect(has(OLD, {})).toBe('false')
    expect(has(OLD, { puffForTeachers: true })).toBe('true')
    expect(has(OLD, { puffForTeachers: true }, false)).toBe('false')
    expect(has({ ...OLD, isAdmin: true }, {})).toBe('true')
    expect(has({ ...OLD, isTeacher: false }, { puffForTeachers: true })).toBe('false')
    expect(has({ isAdmin: false, isTeacher: false }, { puffForTeachers: true })).toBe('false')
  })
})
