import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ now: {} }))
const settings = vi.hoisted(() => ({ now: { settings: { featureFlags: { puffForTeachers: true } }, live: true } }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth.now }))
vi.mock('../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => settings.now }))
vi.mock('../../shared/hooks/useConsentAnswered', () => ({ default: () => true }))
vi.mock('../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../teacherSettings', () => ({ TeacherSetup: ({ onClose }) => <div data-puff-step="name"><button type="button" onClick={onClose}>Exit setup</button></div> }))
vi.mock('./components/PuffFigure', () => ({ default: () => <i />, PuffResting: () => <i /> }))
const talk = vi.hoisted(() => ({ said: [], talking: false, share: 0, tell: null }))
const brought = vi.hoisted(() => [])
vi.mock('../../shared/characters/voice/talk.js', () => ({
  createTalk: (voices, tell) => { talk.tell = tell; return { speak: (who, words) => { talk.said.push(words) }, hush: () => {}, isTalking: () => talk.talking, said: () => talk.share } },
}))
vi.mock('../../services/friendVoices.js', () => ({ createVoices: (sets) => ({ bring: async () => { brought.push(...sets[0].packs) }, find: () => null }) }))

const { default: PuffGuide } = await import('./components/PuffGuide')
const { learned, theGuide } = await import('./lib/theGuide')
const { setPuffPref } = await import('./lib/puffPrefs')
const { usePuffAvailable } = await import('./lib/usePuff')
const { findPlace, isChosen, pageNow } = await import('./lib/findPlace')
const { createLamp } = await import('./lib/lamp')
const { LINES } = await import('./lib/lines')
const { createLearned } = await import('./lib/learned')
const { partOf } = await import('./lib/partAt')
const { PARTS } = await import('./lib/parts')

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
      <nav><Link to="/teacher/generate/weekly-forecast">Weekly Forecast</Link><Link to="/teacher/generate/scheme-of-work">Schemes of Work</Link><Link to="/teacher">Home</Link></nav>
      <PuffGuide />
    </MemoryRouter>,
  )
}
const Scheme = () => (
  <div>
    <fieldset><legend>Curriculum</legend><button type="button" aria-pressed="false">Competency-Based Curriculum (CBC)</button><button type="button" aria-pressed="true">Previous Curriculum</button></fieldset>
    <label htmlFor="g">Class / Grade</label><select id="g" defaultValue=""><option value="">Choose</option><option value="G5">Grade 5</option><option value="G6">Grade 6</option></select>
    <label htmlFor="s">Subject</label><select id="s" defaultValue=""><option value="">Choose</option><option value="M">Mathematics</option></select>
    <button type="button">Review term topics</button>
    <p>Something of the page</p>
  </div>
)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  learned.use(null)
  auth.now = OLD
  talk.said = []; talk.talking = false; talk.share = 0
  window.CSS ??= {}
  window.CSS.escape ??= (s) => s
  window.scrollBy = () => {}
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
  const steps = (path, studio, name) => { show(path, studio); press('Puff, your guide'); press(`Explain ${name}`); press('Step by step') }
  const choose = (id, value) => fireEvent.change(document.getElementById(id), { target: { value } })
  it('waits at a choice that is filled in already until the teacher keeps it, and at one that is not', () => {
    steps('/teacher/generate/scheme-of-work', <Scheme />, 'Schemes of Work')
    expect(bubble()).toBe('Choose the curriculum.')
    pass(20000)
    expect(bubble()).toBe('Choose the curriculum.')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    press('Keep it')
    expect(bubble()).toBe('Choose your class.')
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
    pass(20000)
    expect(bubble()).toBe('Choose your class.')
    choose('g', 'G5')
    pass(1500)
    expect(bubble()).toBe('Choose your class.') // there is time to see it
    pass(1000)
    expect(bubble()).toBe('Choose your subject.')
    expect(screen.getByText('Step 3 of 8')).toBeInTheDocument()
    press('Back')
    expect(bubble()).toBe('Choose your class.')
    pass(20000)
    expect(bubble()).toBe('Choose your class.')
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeInTheDocument()
  })
  it('does not go on while a teacher is still changing it', () => {
    steps('/teacher/generate/scheme-of-work', <Scheme />, 'Schemes of Work')
    press('Keep it')
    choose('g', 'G5'); pass(1500)
    fireEvent.click(document.getElementById('g')); pass(9000)
    expect(bubble()).toBe('Choose your class.')
    choose('g', ''); pass(1500)
    choose('g', 'G5'); pass(2000)
    expect(bubble()).toBe('Choose your class.')
    pass(400)
    expect(bubble()).toBe('Choose your subject.')
  })
  it('goes back to a step whose box is pressed, explains it and waits, and goes on from there', () => {
    steps('/teacher/generate/scheme-of-work', <Scheme />, 'Schemes of Work')
    press('Keep it')
    choose('g', 'G5'); pass(2500)
    expect(bubble()).toBe('Choose your subject.')
    const chosen = vi.fn()
    document.getElementById('g').addEventListener('click', chosen)
    fireEvent.click(document.getElementById('g')); pass(400)
    expect(chosen).toHaveBeenCalled() // the page has its press too
    expect(bubble()).toBe('Choose your class.')
    expect(theGuide.lit().id).toBe('g')
    pass(20000)
    expect(bubble()).toBe('Choose your class.')
    choose('g', 'G6'); pass(2500)
    expect(bubble()).toBe('Choose your subject.')
    // A choice that is made by the press itself: it is explained, not taken for the answer.
    fireEvent.click(screen.getByRole('button', { name: 'Previous Curriculum' })); pass(9000)
    expect(bubble()).toBe('Choose the curriculum.')
    press('Keep it')
    expect(bubble()).toBe('Choose your class.')
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeInTheDocument()
  })
  it('goes along to a later step too, and past a button that was pressed', () => {
    steps('/teacher/generate/scheme-of-work', <Scheme />, 'Schemes of Work')
    fireEvent.click(document.getElementById('s')); pass(500)
    expect(bubble()).toBe('Choose your subject.')
    fireEvent.click(screen.getByRole('button', { name: 'Review term topics' })); pass(300)
    expect(screen.getByText('Step 5 of 8')).toBeInTheDocument()
    pass(1000)
    expect(bubble()).toBe(partOf('schemes').steps[5][1])
  })
  it('leaves a press on anything else alone', () => {
    steps('/teacher/generate/scheme-of-work', <Scheme />, 'Schemes of Work')
    fireEvent.click(screen.getByText('Something of the page')); pass(3000)
    expect(bubble()).toBe('Choose the curriculum.')
  })
  it('waits for more where several can be ticked', () => {
    const Days = () => {
      const [on, setOn] = useState({ Monday: true, Tuesday: true })
      return <fieldset><legend>Teaching days this week</legend>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => <button key={d} type="button" aria-pressed={Boolean(on[d])} onClick={() => setOn({ ...on, [d]: !on[d] })}>{d}</button>)}</fieldset>
    }
    show('/teacher/generate/weekly-focus', <Days />)
    act(() => theGuide.explain('weekly-focus')); press('Step by step')
    for (let i = 0; i < 5; i += 1) press('Next')
    const words = partOf('weekly-focus').steps[5][1]
    expect(bubble()).toBe(words)
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday' })); pass(9000)
    expect(bubble()).toBe(words)
    fireEvent.click(screen.getByRole('button', { name: 'Thursday' })); pass(9000)
    expect(bubble()).toBe(words)
    press('Keep it')
    expect(bubble()).toBe(partOf('weekly-focus').steps[6][1])
  })
  it('does not take "Change" for a choice', () => {
    const Folded = () => <div><fieldset><legend>Curriculum</legend><span>CBC</span><button type="button">Change</button></fieldset></div>
    steps('/teacher/generate/scheme-of-work', <Folded />, 'Schemes of Work')
    pass(9000)
    fireEvent.click(screen.getByRole('button', { name: 'Change' })); pass(9000)
    expect(bubble()).toBe('Choose the curriculum.')
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeInTheDocument()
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

describe('Puff and another studio', () => {
  const open = (name) => { fireEvent.click(screen.getByRole('link', { name })); pass(400) }
  it('goes along with its box open, explains a new part once, and then only on request', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    press('Puff, your guide'); press('Explain Schemes of Work'); pass(2000)
    open('Weekly Forecast')
    expect(bubble()).toBe(partOf('weekly-focus').what)
    pass(2000)
    talk.said.length = 0
    open('Schemes of Work')
    expect(bubble()).toBe(LINES.known)
    expect(talk.said).toEqual([LINES.known]) // and that only once a day
    open('Weekly Forecast')
    expect(bubble()).toBe(LINES.known)
    expect(talk.said).toEqual([LINES.known])
    open('Schemes of Work')
    act(() => talk.tell.late())
    expect(document.querySelector('.puff-note')).toBeNull() // no voice is awaited for a line that is only written
    press('Explain Schemes of Work again')
    expect(talk.said).toEqual([LINES.known, partOf('schemes').what])
  })
  it('leaves the steps of the studio that was left', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    press('Puff, your guide'); press('Explain Schemes of Work'); press('Step by step')
    open('Weekly Forecast')
    expect(screen.queryByText(/^Step \d/)).toBeNull()
    expect(bubble()).toBe(partOf('weekly-focus').what)
  })
  it('stays with its steps when the button it asked for opens the page, or the page opens by itself', () => {
    show('/teacher/generate/scheme-of-work', <div><Scheme /><Link to="/teacher/library">Open it</Link></div>)
    press('Puff, your guide'); press('Explain Schemes of Work'); press('Step by step')
    pass(9000)
    act(() => theGuide.connect(() => {}, () => ({ pathname: '/teacher/library', search: '' })))
    expect(screen.getByText('Step 1 of 8')).toBeInTheDocument()
  })
  it('says nothing by itself from its corner', () => {
    show('/teacher/generate/scheme-of-work', <Scheme />)
    open('Weekly Forecast')
    expect(talk.said).toEqual([])
    press('Puff, your guide')
    expect(screen.getByRole('button', { name: 'Explain Weekly Forecast' })).toBeInTheDocument()
  })
  it('speaks its small lines once a day', () => {
    show('/teacher')
    press('Puff, your guide'); press('Close'); press('Puff, your guide')
    expect(talk.said).toEqual([LINES.help])
    expect(bubble()).toBe(LINES.help)
    press('Hear it')
    expect(talk.said).toEqual([LINES.help, LINES.help])
    press('Close')
    vi.setSystemTime(Date.now() + 26 * 3600000)
    press('Puff, your guide')
    expect(talk.said).toHaveLength(3)
  })
  it('remembers for each person who signs in on the device', () => {
    learned.use('a'); learned.learn('schemes', 'what'); learned.use('b')
    expect(learned.knows('schemes')).toBe(false)
    learned.use('a')
    expect(learned.knows('schemes')).toBe(true)
  })
})

describe('a teacher who is stuck', () => {
  const offer = () => screen.queryByText(LINES.offer)
  const start = () => show('/teacher/generate/scheme-of-work', <Scheme />)
  it('is offered help on a form that stays empty, without a sound, and is shown the first empty box', () => {
    start()
    pass(30000)
    expect(offer()).toBeNull()
    pass(17000)
    expect(offer()).toBeInTheDocument()
    expect(talk.said).toEqual([])
    press('Yes, show me')
    expect(bubble()).toBe('Choose your class.')
  })
  it('hears the offer only soon after Puff was heard, and never with the sound off', () => {
    start()
    act(() => talk.tell.heard())
    pass(46000)
    expect(talk.said).toEqual([LINES.offer])
    cleanup(); pass(4000); localStorage.clear(); learned.use(null); talk.said.length = 0
    start()
    act(() => { talk.tell.heard(); setPuffPref('aloud', false) })
    pass(46000)
    expect(offer()).toBeInTheDocument()
    expect(talk.said).toEqual([])
  })
  it('is left alone while working, and once it is filled in', () => {
    start()
    for (let i = 0; i < 6; i += 1) { fireEvent.wheel(document.body); pass(20000) }
    expect(offer()).toBeNull()
    document.getElementById('g').value = 'G5'; document.getElementById('s').value = 'M'
    pass(120000)
    expect(offer()).toBeNull()
  })
  it('is not asked again after a no, nor every time', () => {
    start()
    pass(46000); press('No, thanks'); pass(300000)
    expect(offer()).toBeNull()
    vi.setSystemTime(Date.now() + 3 * 86400000); pass(100000)
    expect(offer()).toBeNull()
  })
  it('loses the offer when the form is begun, or after a minute, and has it once a day', () => {
    start()
    pass(46000)
    expect(offer()).toBeInTheDocument()
    fireEvent.input(document.getElementById('g'), { target: { value: 'G5' } }); pass(200)
    expect(offer()).toBeNull()
    pass(200000)
    expect(offer()).toBeNull()
    vi.setSystemTime(Date.now() + 86400000); pass(46000)
    expect(offer()).toBeInTheDocument()
    pass(61000)
    expect(offer()).toBeNull()
  })
  it('is not offered what they do alone', () => {
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Review term topics' }))
    expect(learned.knows('schemes', 'steps')).toBe(false) // it is not the last button
    page('<div class="tshell-root"></div>')
    learned.learn('schemes', 'steps')
    pass(100000)
    expect(offer()).toBeNull()
  })
  it('gets three offers a day at the most, and none for a month after three noes', () => {
    let time = 100 * 86400000
    const one = createLearned({ now: () => time })
    one.use('x')
    for (const id of ['a', 'b', 'c']) { expect(one.mayOffer(id)).toBe(true); one.offered(id); one.answered(id, false) }
    expect(one.mayOffer('d')).toBe(false)
    time += 2 * 86400000
    expect(one.mayOffer('d')).toBe(false)
    time += 30 * 86400000
    expect(one.mayOffer('d')).toBe(true)
    expect(one.mayOffer('a')).toBe(false)
  })
})

describe('Puff’s voice on a slow network', () => {
  const note = () => document.querySelector('.puff-note')?.textContent
  it('says that it is on its way, or did not come, and takes that back as soon as Puff is heard', () => {
    show('/teacher')
    press('Puff, your guide')
    expect(note()).toBeUndefined()
    act(() => talk.tell.late())
    expect(note()).toMatch(/on its way/)
    act(() => talk.tell.heard())
    expect(note()).toBeUndefined()
    act(() => { talk.tell.unheard(); talk.tell.noVoice() })
    expect(note()).toMatch(/did not come through.*press Hear again/)
    expect(document.body.textContent).not.toMatch(/device has no/)
    act(() => talk.tell.heard())
    expect(note()).toBeUndefined()
  })
  it('gives time to read a line that is not heard', () => {
    show('/teacher')
    act(() => { theGuide.lookAround(); talk.tell.unheard() })
    const words = bubble()
    pass(words.split(' ').length * 330 - 400)
    expect(bubble()).toBe(words)
    pass(2000)
    expect(bubble()).not.toBe(words)
  })
  it('has its first words before it is pressed, but never before the page itself, nor when the sound is off', () => {
    show('/teacher')
    brought.length = 0
    pass(2000)
    expect(brought).toEqual([])
    pass(1000)
    expect(brought).toEqual([expect.stringMatching(/^puff-guide-1-/), expect.stringMatching(/^puff-guide-2-/)])
    brought.length = 0
    act(() => setPuffPref('aloud', false))
    pass(9000)
    expect(brought).toEqual([])
  })
})

describe('the light', () => {
  // A page 2000 high in a window of 660, with Puff's panel over the last 200 of it.
  let y = 0
  let time = 0
  let glide = null
  const at = (top, height, left = 20) => { const el = document.createElement('button'); el.getBoundingClientRect = () => ({ left, top: top - y, width: 300, height, right: left + 300, bottom: top - y + height }); document.body.append(el); return el }
  let panel
  let lamp
  const frame = (el) => {
    time += 16
    if (glide) { const k = Math.min(1, (time - glide.t) / 400); y = glide.from + (glide.to - glide.from) * k; if (k === 1) glide = null }
    return lamp.look(el, panel)
  }
  /** Every light that is drawn has to be round `el` and nothing else. */
  const watch = (el, ms) => {
    let last = null
    for (const end = time + ms; time < end;) {
      last = frame(el)
      if (!last || last === 'coming') continue
      const r = el.getBoundingClientRect()
      expect(last.top).toBeGreaterThanOrEqual(r.top - 6)
      expect(last.top + last.height).toBeLessThanOrEqual(r.bottom + 6)
      expect(last.top + last.height).toBeLessThanOrEqual('up' in panel.dataset ? 660 : 460)
    }
    return last
  }
  beforeEach(() => {
    y = 0; time = 0; glide = null
    window.innerHeight = 660; window.innerWidth = 380
    window.scrollBy = ({ top, behavior }) => { const to = Math.max(0, Math.min(1340, y + top)); if (behavior === 'instant') y = to; else glide = { from: y, to, t: time } }
    panel = document.createElement('div')
    Object.defineProperty(panel, 'offsetHeight', { value: 200 })
    panel.getBoundingClientRect = () => ('up' in panel.dataset ? { left: 10, right: 370, top: 72, bottom: 272 } : { left: 10, right: 370, top: 460, bottom: 660 })
    lamp = createLamp({ now: () => time, calm: () => false })
  })
  it('is never drawn on the way: it opens on the next box when the page stands still', () => {
    const first = at(200, 60)
    const next = at(1100, 60)
    expect(watch(first, 600)).toMatchObject({ top: 195, height: 70 })
    expect(frame(next)).toBe('coming')
    expect(watch(next, 1200)).toMatchObject({ height: 70 })
  })
  it('stays on its box when a finger moves the page, and goes out when the box is out of sight', () => {
    const el = at(900, 60)
    watch(el, 1200)
    lamp.letGo()
    for (let i = 0; i < 40; i += 1) { y += 12; watch(el, 16) }
    expect(watch(el, 400)).toBeNull()
    for (let i = 0; i < 40; i += 1) { y -= 12; watch(el, 16) }
    expect(watch(el, 400)).toMatchObject({ height: 70 })
  })
  it('follows its box when words above it come in late', () => {
    let more = 0
    const el = at(300, 60)
    const was = el.getBoundingClientRect
    el.getBoundingClientRect = () => { const r = was(); return { ...r, top: r.top + more, bottom: r.bottom + more } }
    watch(el, 600)
    more = 70
    expect(watch(el, 1200)).toMatchObject({ height: 70 })
  })
  it('asks Puff out of the way of a bar that stays at the bottom', () => {
    const el = at(0, 50)
    el.getBoundingClientRect = () => ({ left: 20, right: 320, width: 300, top: 600, bottom: 650, height: 50 })
    expect(watch(el, 1500)).toMatchObject({ top: 595 })
    expect('up' in panel.dataset).toBe(true)
  })
})

describe('what is lit while Puff speaks', () => {
  const Setup = () => <div><label htmlFor="d">Date</label><input id="d" /><button type="button" id="n">Next: Topic</button></div>
  const wanted = (words) => { const part = partOf('lesson-plans'); return part.steps.findIndex((s) => s[1] === words) }
  it('goes along with the voice when a line names two things, one at a time, and waits on what is to be pressed', () => {
    show('/teacher/lesson-plans/new', <Setup />)
    act(() => theGuide.explain('lesson-plans'))
    press('Step by step')
    const n = wanted('Check the date, then press Next: Topic.')
    for (let i = 0; i < n; i += 1) press('Next')
    expect(bubble()).toBe('Check the date, then press Next: Topic.')
    talk.talking = true; talk.share = 0.1; pass(400)
    expect(theGuide.lit().id).toBe('d')
    talk.share = 0.7; pass(400)
    expect(theGuide.lit().id).toBe('n')
    talk.talking = false; pass(400)
    expect(theGuide.lit().id).toBe('n')
    fireEvent.change(document.getElementById('d'), { target: { value: '18' } })
    pass(1000)
    expect(bubble()).toBe('Check the date, then press Next: Topic.')
    fireEvent.click(document.getElementById('n'))
    pass(1000)
    expect(bubble()).toBe('Choose the topic.')
  })
  it('has every line of every part name its own places in the order it says them', () => {
    for (const part of PARTS) {
      const lines = [...part.steps.map((s) => [s[1], s[3]]), ...part.asks.map((a) => [a[2], a[3]]), ...part.more.map((m) => [m[1], m[2]])]
      for (const [words, looks] of lines) {
        if (!looks) continue
        let last = 0
        for (let i = 1; i < looks.length; i += 2) { expect(words.indexOf(looks[i]), words).toBeGreaterThan(last); last = words.indexOf(looks[i]) }
        for (let i = 0; i < looks.length; i += 2) if (looks[i]) expect(part.places[looks[i]], `${part.id} ${looks[i]}`).toBeDefined()
      }
    }
  })
  it('does not take a page, or another button, for the thing it looks for', () => {
    const root = page('<div class="all"><h1>Studio</h1><div><h2>Import paper</h2></div><button>Create with AI</button><div class="box"><label>Subjects and maximum marks</label><p>These follow the class.</p><input></div><a>Add Teaching Assignment</a><input id="other"></div>')
    expect(findPlace(root, ['button', 'AI'])).toBeNull()
    expect(findPlace(root, ['select', 'Teaching Assignment'])).toBeNull()
    expect(findPlace(root, ['list', 'Subjects and maximum marks']).className).toBe('box')
    expect(findPlace(root, ['list', 'Import paper']).tagName).toBe('DIV')
    expect(findPlace(root, ['list', 'Import paper']).className).toBe('')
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
