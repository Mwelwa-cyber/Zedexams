/**
 * Zedphonics as a child meets it: a whole lesson, the alphabet and the front
 * page. The sums are covered by lib/*.test.js; this is what is on the screen.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paywall } from '../../../engines/payment-engine/paywall'
import { LINES } from '../lib/lines'
import { spotAt, traceStrokes } from '../lib/traceCore'
import { TRACE_LETTERS } from '../lib/traceLetters'
import { GUIDE_PARTS } from '../lib/teacher/guideParts'
import { NOTES } from '../lib/teacher/phonicsNotes'
import { LESSONS } from '../lib/zedphonicsContent'
import WordMap from '../components/WordMap'
import { ZedphonicsAlphabetPage, ZedphonicsBirdsPage, ZedphonicsCheckPage, ZedphonicsEverydayPage, ZedphonicsGuidePage, ZedphonicsHomePage, ZedphonicsLessonPage, ZedphonicsOpenPage, ZedphonicsPicturesPage, ZedphonicsSoundsPage, ZedphonicsStoriesPage, ZedphonicsTeacherPage, ZedphonicsWordsPage, ZedphonicsWorksheetsPage } from './Zedphonics'

const LINE_OF = Object.fromEntries(Object.entries(LINES).map(([text, url]) => [url, text]))

const account = vi.hoisted(() => ({ currentUser: { uid: 'tester' } }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => account }))
// A child of a teacher’s class is ZedphonicsClass.spec.jsx; nothing here may reach the database.
const store = vi.hoisted(() => ({ finishLesson: vi.fn(), passCheck: vi.fn(), addClass: vi.fn(), anyLost: vi.fn(), listChildren: vi.fn(), listClasses: vi.fn(), saveChild: vi.fn() }))
vi.mock('../lib/class/classStore', () => store)
const file = vi.hoisted(() => ({ downloadSheet: vi.fn(async () => {}), printSheet: vi.fn() }))
vi.mock('../lib/worksheets/sheetFile', async (real) => ({ ...(await real()), ...file }))

// No sound is recorded yet; a test may record one.
const recorded = vi.hoisted(() => ({}))
vi.mock('../lib/recordings', () => ({ recordingFor: (slot) => recorded[slot] || null }))

const spoken = []
const open = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/admin/zedphonics" element={<ZedphonicsHomePage />} />
      <Route path="/zedphonics" element={<ZedphonicsOpenPage />} />
      <Route path="/zedphonics/alphabet" element={<ZedphonicsAlphabetPage open />} />
      <Route path="/admin/zedphonics/alphabet" element={<ZedphonicsAlphabetPage />} />
      <Route path="/admin/zedphonics/birds" element={<ZedphonicsBirdsPage />} />
      <Route path="/admin/zedphonics/pictures" element={<ZedphonicsPicturesPage />} />
      <Route path="/admin/zedphonics/words" element={<ZedphonicsWordsPage />} />
      <Route path="/admin/zedphonics/check/:stage" element={<ZedphonicsCheckPage />} />
      <Route path="/admin/zedphonics/everyday" element={<ZedphonicsEverydayPage />} />
      <Route path="/admin/zedphonics/stories" element={<ZedphonicsStoriesPage />} />
      <Route path="/admin/zedphonics/teacher" element={<ZedphonicsTeacherPage />} />
      <Route path="/admin/zedphonics/teacher/guide" element={<ZedphonicsGuidePage />} />
      <Route path="/admin/zedphonics/teacher/sounds" element={<ZedphonicsSoundsPage />} />
      <Route path="/admin/zedphonics/worksheets" element={<ZedphonicsWorksheetsPage />} />
      <Route path="/admin/zedphonics/lesson/:sound" element={<ZedphonicsLessonPage />} />
      {[['teacher', ZedphonicsTeacherPage], ['teacher/guide', ZedphonicsGuidePage], ['teacher/sounds', ZedphonicsSoundsPage], ['worksheets', ZedphonicsWorksheetsPage]].map(([path, Page]) => (
        <Route key={path} path={`/zedphonics/${path}`} element={<Page />} />
      ))}
    </Routes>
  </MemoryRouter>,
)
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const next = () => press('Next')
// The front page's five doors: a door hops, then opens.
const door = (name) => { press(name); wait(700) }
const arrows = (n) => { for (let i = 0; i < n; i += 1) fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' }) }
const wait = (ms) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  spoken.length = 0
  window.SpeechSynthesisUtterance = function Utterance(text) { this.text = text }
  window.speechSynthesis = { speak: (u) => spoken.push(u.text), cancel: () => {}, getVoices: () => [{ lang: 'en-GB' }] }
  // A recorded line counts as said, like a line in the device's own voice; other recordings only play.
  vi.stubGlobal('Audio', function Clip(url) { this.play = () => { if (LINE_OF[url]) spoken.push(LINE_OF[url]); this.onplaying?.(); queueMicrotask(() => this.onended?.()); return Promise.resolve() }; this.pause = () => {} })
})
afterEach(() => {
  cleanup()
  for (const reach of Object.values(store)) expect(reach).not.toHaveBeenCalled()
  vi.useRealTimers()
  delete window.speechSynthesis
  delete window.SpeechSynthesisUtterance
})

describe('a lesson', () => {
  it('goes from hearing t to building sat, and is remembered', () => {
    open('/admin/zedphonics/lesson/t')
    expect(screen.getByRole('heading', { name: 'Tap and say it: t, t, t' })).toBeTruthy()
    // No recording yet: the letter is silent and says so. Never the device voice.
    press('Hear the sound t')
    expect(screen.getByText(/Sound to come/)).toBeTruthy()
    expect(spoken).toEqual([])
    press('Hear tomato')
    expect(spoken).toEqual(['tomato'])

    next()
    expect(screen.getByRole('slider', { name: 'Trace the letter t, from number 1' })).toBeTruthy()

    next()
    press('sun')
    expect(screen.getByText('Try again')).toBeTruthy()
    press('tomato')
    press('tap')
    expect(screen.getByText('You found them!')).toBeTruthy()

    next()
    expect(screen.getByRole('heading', { name: 'Listen to the sounds' })).toBeTruthy()
    next()
    expect(screen.getByRole('heading', { name: 'Slide slowly' })).toBeTruthy()
    arrows(3)

    next()
    expect(screen.getByRole('heading', { name: 'Slide fast and say it' })).toBeTruthy()
    // Nothing on the page gives the word away until the child has read it.
    const page = document.body
    expect(page.querySelector('[data-reveal="open"]')).toBeNull()
    expect(page.querySelector('[data-reveal] .zph-pic')).toBeNull()
    arrows(4)
    expect(page.querySelector('[data-reveal="open"] .zph-pic')).toBeTruthy()

    next()
    // A wrong letter only says try again; the right ones build the word.
    press('Letter t')
    expect(screen.getByText('Try again')).toBeTruthy()
    press('Letter s'); press('Letter a'); press('Letter t')
    expect(screen.getByText('You made sat!')).toBeTruthy()

    next()
    expect(screen.getByRole('heading', { name: 'Well done!' })).toBeTruthy()
    expect(screen.getByText('You know 1 sound')).toBeTruthy()
    press('My sounds')
    expect(screen.getByRole('heading', { name: 'Learn my sounds' })).toBeTruthy()
    press('All my sounds')
    press(/^Letter sounds/)
    expect(screen.getByRole('link', { name: 'The sound t, done' })).toBeTruthy()
  })

  it('goes straight on to the next letter, and only the last one ends at My sounds', () => {
    open('/admin/zedphonics/lesson/m')
    const toTheEnd = () => { while (screen.queryByRole('button', { name: 'Next' })) next() }
    toTheEnd()
    expect(screen.getByRole('button', { name: 'My sounds' })).toBeTruthy()
    press('Next letter')
    // On to the next group, from its first step, with m remembered.
    expect(screen.getByRole('heading', { name: 'Tap and say it: o, o, o' })).toBeTruthy()
    toTheEnd()
    expect(screen.getByText('You know 2 sounds')).toBeTruthy()

    cleanup()
    open(`/admin/zedphonics/lesson/${LESSONS.at(-1).sound}`)
    toTheEnd()
    expect(screen.queryByRole('button', { name: 'Next letter' })).toBeNull()
    // The last letter leads to the check that opens the words.
    press('Quick check')
    expect(screen.getByRole('main', { name: 'Quick check, Letter sounds' })).toBeTruthy()
  })

  it('asks what ends with x, and keeps qu together', () => {
    open('/admin/zedphonics/lesson/x')
    next(); next()
    expect(screen.getByRole('heading', { name: 'Which ones end with x?' })).toBeTruthy()
    press('axe'); press('box')
    expect(screen.getByText('You found them!')).toBeTruthy()

    cleanup()
    open('/admin/zedphonics/lesson/q')
    expect(screen.getByRole('heading', { name: 'Tap and say it: qu, qu, qu' })).toBeTruthy()
    while (screen.queryByRole('button', { name: 'Next' }) && !screen.queryByRole('button', { name: 'Letter qu' })) next()
    press('Letter qu'); press('Letter i'); press('Letter z')
    expect(screen.getByText('You made quiz!')).toBeTruthy()
  })

  it('reads words with one ending, and shows them together only at the end', () => {
    open('/admin/zedphonics/lesson/at')
    expect(screen.getByRole('heading', { name: 'Listen to the sounds' })).toBeTruthy()
    for (const word of ['cat', 'hat', 'mat', 'rat']) {
      next()
      expect(screen.getByRole('slider', { name: `Slide slowly: ${word}` })).toBeTruthy()
      expect(screen.queryByRole('heading', { name: 'Read them all' })).toBeNull()
      next()
      expect(document.querySelector('[data-reveal] .zph-pic')).toBeNull()
    }
    next(); next()
    expect(screen.getByRole('heading', { name: 'Read them all' })).toBeTruthy()
    expect(document.querySelector('.zph-all .zph-pic')).toBeNull()
    for (const word of ['cat', 'hat', 'mat', 'rat']) press(`Read ${word}`)
    expect(screen.getByText('You read them all!')).toBeTruthy()
    expect(document.querySelectorAll('.zph-all .zph-pic')).toHaveLength(3)
    next(); next()
    expect(screen.getByText('You read 4 words')).toBeTruthy()
    press('Next words')
    expect(screen.getByRole('main', { name: 'Words with an' })).toBeTruthy()
  })

  it('teaches sh: hear it, say it five times, then read words with it', () => {
    open('/admin/zedphonics/lesson/sh')
    expect(screen.getByRole('heading', { name: 'Two letters, one sound' })).toBeTruthy()
    next()
    expect(screen.getByText('Tap a star each time you say it')).toBeTruthy()
    for (let i = 0; i < 5; i += 1) press('Star 5')
    expect(screen.getByText('Five times!')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Star/, pressed: true })).toHaveLength(5)
    next(); next()
    // Three marks for the finger, not four: sh is one sound.
    expect(screen.getByRole('slider', { name: 'Slide slowly: ship' }).getAttribute('aria-valuemax')).toBe('3')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You can read words with sh')).toBeTruthy()
    expect(spoken.join(' ')).not.toMatch(/\bsh\b/)
    press('Next sound')
    expect(screen.getByRole('main', { name: 'The sound ch' })).toBeTruthy()
  })

  it('keeps the tracing on the letter, in the order of its numbers', () => {
    open('/admin/zedphonics/lesson/d')
    next()
    const pad = screen.getByRole('slider', { name: 'Trace the letter d, from number 1' })
    const [, , w, h] = pad.getAttribute('viewBox').split(' ').map(Number)
    pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h })
    const touch = (kind, [x, y]) => fireEvent(pad, Object.assign(new MouseEvent(`pointer${kind}`, { bubbles: true, clientX: x, clientY: y }), { pointerId: 1, isPrimary: true }))
    const inked = () => document.querySelectorAll('[data-ink]').length
    const [one, two] = traceStrokes(TRACE_LETTERS.d)

    // Number 2 first: nothing is drawn, and it says where to start.
    touch('down', two.points[0])
    expect(screen.getByText('Start at number 1')).toBeTruthy()
    expect(spoken).toEqual(['Start at number 1'])
    touch('up', two.points[0])
    expect(inked()).toBe(0)

    // Halfway round, then off the letter: the mark waits on the letter.
    touch('down', one.points[0])
    for (let at = 0; at < one.length / 2; at += 10) { const p = spotAt(one, at); touch('move', [p.x, p.y]) }
    const there = pad.getAttribute('aria-valuenow')
    expect(Number(there)).toBeGreaterThan(20)
    touch('move', [5, 5])
    expect(screen.getByText('Stay on the letter')).toBeTruthy()
    touch('up', [5, 5])
    expect(pad.getAttribute('aria-valuenow')).toBe(there)

    // Back on where it was left, up to number 2 and down without lifting.
    const from = spotAt(one, one.length / 2 - 10)
    touch('down', [from.x, from.y])
    for (const s of [one, two]) for (let at = s === one ? one.length / 2 : 0; at <= s.length; at += 10) { const p = spotAt(s, at); touch('move', [p.x, p.y]) }
    touch('move', two.points.at(-1))
    expect(screen.getByText('You traced it!')).toBeTruthy()
    expect([pad.dataset.traced, inked()]).toEqual(['yes', 2])
    press('Again')
    expect(inked()).toBe(0)
  })

  it('never reads a single letter aloud with the device voice', () => {
    open('/admin/zedphonics/lesson/s')
    press('Hear: Tap the letter, and say its sound')
    next(); next()
    press('Hear: Which ones start with this sound?')
    expect(spoken).toHaveLength(2)
    for (const line of spoken) expect(line).not.toMatch(/\b[b-z]\b/i)
  })

  it('teaches a blend as one part of its words', () => {
    open('/admin/zedphonics/lesson/spl')
    expect(screen.getByRole('main', { name: 'The blend spl, as in splash' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Say them close together' })).toBeTruthy()
    expect(screen.getByText('As in splash')).toBeTruthy()
    next(); next(); next()
    // spl, a, sh: three marks for six letters.
    expect(screen.getByRole('slider', { name: 'Slide slowly: splash' }).getAttribute('aria-valuemax')).toBe('3')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You can read words with spl')).toBeTruthy()
    press('Next blend')
    expect(screen.getByRole('main', { name: 'The blend spr, as in spring' })).toBeTruthy()
  })

  it('shows what magic e does, then slides it as one quiet part', () => {
    open('/admin/zedphonics/lesson/a_e')
    expect(screen.getByRole('heading', { name: 'Magic e' })).toBeTruthy()
    // cap and cape stand side by side from the start, and say themselves when tapped.
    press('Hear cap')
    press('Hear cape')
    press('Hear: The last letter is quiet. It tells the other letter to say its long sound.')
    expect(spoken.slice(0, 2)).toEqual(['cap', 'cape'])
    expect(document.querySelector('.zph-rule').textContent).toContain('It tells a to say its long sound')
    next()
    expect(screen.getByRole('heading', { name: 'Hear the long sound' })).toBeTruthy()
    next(); next(); next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: cake' }).getAttribute('aria-valuemax')).toBe('3')
    expect(screen.getByRole('button', { name: 'Hear ke' }).querySelector('.zph-quiet').textContent).toBe('e')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You can read words with a_e')).toBeTruthy()
    press('Next sound')
    expect(screen.getByRole('main', { name: 'The sound i_e, as in bike' })).toBeTruthy()
    for (const line of spoken) expect(line).not.toMatch(/\b[b-z]\b/i)
  })

  it('shows one vowel sound with each of its spellings, and reads words with them all', () => {
    open('/admin/zedphonics/lesson/ee')
    expect(screen.getByRole('heading', { name: 'One sound, three spellings' })).toBeTruthy()
    // The letters wait for a recording; the words say themselves.
    for (const letters of ['ee', 'ea', 'ie']) press(`Hear the sound ${letters}`)
    expect(screen.getByText(/Sound to come/)).toBeTruthy()
    expect(spoken).toEqual([])
    press('Hear tree'); press('Hear sea'); press('Hear chief')
    expect(spoken).toEqual(['tree', 'sea', 'chief'])
    next(); next(); next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: see' }).getAttribute('aria-valuemax')).toBe('2')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You can read words with ee, ea and ie')).toBeTruthy()
    press('Next sound')
    expect(screen.getByRole('main', { name: 'The sound ay, as in day' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'One sound, two spellings' })).toBeTruthy()
    for (const line of spoken) expect(line).not.toMatch(/\b[b-z]\b/i)
  })

  it('keeps a vowel and its r as one part, and a word of two beats on one line', () => {
    open('/admin/zedphonics/lesson/er-end')
    expect(screen.getByRole('main', { name: 'The sound er, as in sister' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Two letters, one sound' })).toBeTruthy()
    press('Hear sister')
    expect(spoken).toEqual(['sister'])
    next(); next(); next(); next(); next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: river' }).getAttribute('aria-valuemax')).toBe('4')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You can read words with er')).toBeTruthy()
    cleanup()
    // The last lesson of its stage.
    open('/admin/zedphonics/lesson/or-doctor')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.queryByRole('button', { name: 'Next sound' })).toBeNull()
  })

  it('shows what changes the sound of c before its words', () => {
    open('/admin/zedphonics/lesson/c-soft')
    expect(screen.getByRole('heading', { name: 'Look at the next letter' })).toBeTruthy()
    expect(document.querySelector('.zph-rule p').textContent).toBe('c says s when e, i or y comes next.')
    press('Hear: Look at the letter that comes next. It changes the sound.')
    press('Hear cat')
    press('Hear city')
    // Never a letter by its name.
    expect(spoken).toEqual(['Look at the letter that comes next. It changes the sound.', 'cat', 'city'])
    next()
    expect(document.querySelector('.zph-rule')).toBeNull()
  })

  it('puts an ending on a word the child knows, and says the word but never the letters', () => {
    open('/admin/zedphonics/lesson/ing')
    expect(screen.getByRole('main', { name: 'The ending ing, as in jumping' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'See how the word changes' })).toBeTruthy()
    expect(document.querySelector('.zph-rule p').textContent).toBe('ing at the end means it is happening.')
    next()
    expect(screen.getByRole('heading', { name: 'It goes at the end' })).toBeTruthy()
    next(); next()
    spoken.length = 0
    press('Hear jump')
    press('Hear ing')
    expect(spoken).toEqual(['jump'])
    next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: jumping' }).getAttribute('aria-valuemax')).toBe('2')
  })

  it('shows how a word is made short, with no sound of its own to say', () => {
    open('/admin/zedphonics/lesson/short-not')
    expect(screen.getByRole('main', { name: 'Short words with not' })).toBeTruthy()
    next()
    expect(screen.getByRole('heading', { name: 'Listen to the parts' })).toBeTruthy()
    while (screen.queryByRole('button', { name: 'Next' })) next()
    expect(screen.getByText('You read 4 words')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Quick check' })).toBeTruthy()
  })

  it('teaches three letters with one sound, after the vowel too', () => {
    open('/admin/zedphonics/lesson/dge')
    expect(screen.getByRole('main', { name: 'The sound dge, as in bridge' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Three letters, one sound' })).toBeTruthy()
    next(); next(); next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: edge' }).getAttribute('aria-valuemax')).toBe('2')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    press('Next sound')
    expect(screen.getByRole('main', { name: 'The sound tch, as in match' })).toBeTruthy()
  })

  it('ends with a sentence, said and with its picture only once it has been read', () => {
    open('/admin/zedphonics/lesson/sh')
    while (!screen.queryByRole('heading', { name: 'Slide and read' })) next()
    expect(screen.getByText('Sentence 1 of 2')).toBeTruthy()
    const line = screen.getByRole('slider', { name: 'Slide and read: The fish is on the dish.' })
    expect(line.getAttribute('aria-valuemax')).toBe('6')
    expect([...line.querySelectorAll('b')].map((b) => b.textContent)).toEqual(['sh', 'sh'])
    press('Hear fish')
    expect(document.querySelector('.zph-read .zph-pic')).toBeNull()
    fireEvent.keyDown(line, { key: 'ArrowRight' })
    expect(document.querySelector('.zph-read.is-done .zph-pic')).toBeTruthy()
    press('Read it again')
    expect(screen.getByRole('slider', { name: 'Slide and read: The fish is on the dish.' })).toBeTruthy()
    next()
    expect(screen.getByText('Sentence 2 of 2')).toBeTruthy()
  })

  it('teaches other spellings, each word in its own parts', () => {
    open('/admin/zedphonics/lesson/tion')
    expect(screen.getByRole('main', { name: 'The sound tion, as in station' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Four letters, one sound' })).toBeTruthy()
    next(); next()
    expect(screen.getByRole('button', { name: 'Hear st, a, tion, then station' })).toBeTruthy()
    next()
    expect(screen.getByRole('slider', { name: 'Slide slowly: station' }).getAttribute('aria-valuemax')).toBe('3')
    while (screen.queryByRole('button', { name: 'Next' })) next()
    press('Next sound')
    expect(screen.getByRole('main', { name: 'The sound le, as in apple' })).toBeTruthy()
    open('/admin/zedphonics/lesson/y-fly')
    expect(screen.getByRole('heading', { name: 'A letter with another sound' })).toBeTruthy()
  })

  it('opens the lessons of letter group 2, with a tick for a word that has no picture', () => {
    open('/admin/zedphonics?stage=1')
    press('The next group')
    fireEvent.click(screen.getByRole('link', { name: 'The sound d' }))
    expect(screen.getByRole('heading', { name: 'Tap and say it: d, d, d' })).toBeTruthy()
    next(); next(); next(); next(); next()
    expect(screen.getByRole('slider', { name: 'Slide fast and say it: dad' })).toBeTruthy()
    arrows(4)
    expect(screen.getByText('You read dad')).toBeTruthy()
    expect(document.querySelector('[data-reveal] .zph-pic')).toBeNull()
  })

  it('sends an unknown sound to the front page', () => {
    open('/admin/zedphonics/lesson/nope')
    expect(screen.getByRole('heading', { name: 'Zedphonics' })).toBeTruthy()
  })
})

describe('the alphabet', () => {
  const played = []
  beforeEach(() => {
    played.length = 0
    Object.assign(recorded, Object.fromEntries([['a:short', 'a'], ['a:long', 'long-a'], ['b', 'b'], ['c:hard', 'c']].map(([slot, name]) => [`sound:${slot}`, `/${name}.mp3`])))
    vi.stubGlobal('Audio', function Clip(url) { this.play = () => { played.push(url.match(/([a-z-]+)\.mp3/)[1]); this.onplaying?.(); return Promise.resolve() }; this.pause = () => {} })
  })
  afterEach(() => { vi.unstubAllGlobals(); Object.keys(recorded).forEach((slot) => delete recorded[slot]) })

  it('teaches the sound and never the name', () => {
    open('/admin/zedphonics/alphabet')
    press('Listen to the sound')
    expect(played).toEqual(['a'])
    expect(document.body.hasAttribute('data-zph-talking')).toBe(true)
    wait(4600)
    expect(document.querySelector('.zph-letter-card').className).toContain('is-done')
    // The second sound of a comes by itself.
    wait(1600)
    expect(screen.getAllByRole('button', { name: 'Hear the long sound of a' })[0].className).toContain('zph-letter-card')
    expect(played).toEqual(['a', 'a', 'long-a'])
    next()
    expect(screen.getByText('Letter 2 of 26')).toBeTruthy()
    expect(spoken).toEqual([])
  })

  it('gives the child a turn to say it, then the sound to check, and never waits for it', () => {
    open('/admin/zedphonics/alphabet')
    next()
    expect(played).toEqual(['b'])
    wait(1600)
    // No voice calls the turn: a mouth stands where the speaker was.
    expect(spoken).toEqual([])
    expect(screen.getByRole('button', { name: 'Your turn. Tap to check the sound' }).querySelector('.zph-mouth')).toBeTruthy()
    expect(played).toEqual(['b'])
    wait(3000)
    expect(played).toEqual(['b', 'b'])
    expect(screen.getByRole('button', { name: 'Listen to the sound' })).toBeTruthy()
    // Going on ends a turn, and it does not come back on the next letter's page.
    press('Again')
    wait(1600)
    next()
    expect(screen.getByRole('button', { name: 'Listen to the sound' })).toBeTruthy()
    expect(played.slice(2)).toEqual(['b', 'c'])
  })

  it('has a quiet round: the same letters, and no sound until the child taps', () => {
    open('/admin/zedphonics/alphabet')
    press('Quiet round')
    wait(9000)
    next()
    wait(9000)
    expect(screen.getByText('Letter 2 of 26')).toBeTruthy()
    expect([played, spoken]).toEqual([[], []])
    press('Your turn. Tap to check the sound')
    expect(played).toEqual(['b'])
    press('Quiet round')
    expect(played).toEqual(['b', 'b'])
  })

  it('has nothing to slide, and a tap on the letter is its sound', () => {
    open('/admin/zedphonics/alphabet')
    next()
    expect([screen.queryByRole('slider'), document.querySelector('.zph-track')]).toEqual([null, null])
    const card = screen.getByRole('button', { name: 'Hear the sound of b' })
    // A long press makes no click: the finger coming up is enough, and its click is not a second sound.
    fireEvent.pointerUp(card)
    fireEvent.click(card)
    expect(played).toEqual(['b', 'b'])
    expect(card.className).toContain('is-done')
    wait(9000)
    expect(played).toEqual(['b', 'b'])
  })

  it('shows all 26 and opens any of them', () => {
    open('/admin/zedphonics/alphabet')
    press('All letters')
    expect(screen.getByText('A to Z')).toBeTruthy()
    press('Capital M and small m')
    expect(screen.getByText('Letter 13 of 26')).toBeTruthy()
    press('The letter before')
    expect(screen.getByText('Letter 12 of 26')).toBeTruthy()
  })
})

describe('Zedphonics for every teacher and learner', () => {
  const doors = () => [...document.querySelectorAll('.zph-door')]

  it('opens the alphabet, and only shows the rest as coming soon', () => {
    open('/zedphonics')
    expect(doors().map((d) => d.getAttribute('aria-disabled'))).toEqual([null, 'true', 'true', 'true', 'true'])
    expect(screen.getAllByText('Coming soon')).toHaveLength(4)
    // A shut door says so and stays shut. Nothing leads to the admin pages.
    doors().slice(1).forEach((d) => fireEvent.click(d))
    wait(1000)
    expect(spoken).toEqual(Array(4).fill('Coming soon'))
    expect(screen.getByRole('heading', { name: 'Zedphonics' })).toBeTruthy()
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/dashboard'])
    fireEvent.click(doors()[0])
    wait(1000)
    expect(screen.getAllByText('Coming soon')).toHaveLength(3)
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/zedphonics/alphabet'])
    fireEvent.click(screen.getByRole('link', { name: 'Start' }))
    expect(screen.getByText('Letter 1 of 26')).toBeTruthy()
    press('Leave the alphabet')
    expect(screen.getByRole('heading', { name: 'The alphabet' })).toBeTruthy()
    press('Back to the front page')
    expect(doors()).toHaveLength(5)
  })

  it('leads an admin to the whole of it', () => {
    account.isAdmin = true
    open('/zedphonics')
    expect(screen.getByRole('link', { name: 'Admin view' }).getAttribute('href')).toBe('/admin/zedphonics')
    delete account.isAdmin
  })
})

describe('the birds game', () => {
  const birds = () => [...document.querySelectorAll('.zph-bird')]
  const sayings = () => birds().map((b) => b.getAttribute('aria-label'))
  const asked = () => document.querySelector('[data-find]').dataset.find
  const find = () => birds().filter((b) => b.getAttribute('aria-label') === asked())
  const catchAll = () => { find().forEach((b) => fireEvent.click(b)); wait(2100) }

  it('takes a bar for a wrong bird, wins one back, and starts the part again when they are gone, points kept', () => {
    open('/admin/zedphonics/birds?group=1')
    const wrong = () => fireEvent.click(birds().find((b) => b.getAttribute('aria-label') !== asked()))
    catchAll()
    expect(screen.getByRole('img', { name: '7 of 7 bars left' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '3 points' })).toBeTruthy()
    // Three right ones in a row win a lost bar back.
    wrong()
    expect(screen.getByRole('img', { name: '6 of 7 bars left' })).toBeTruthy()
    catchAll()
    expect(screen.getByRole('img', { name: '7 of 7 bars left' })).toBeTruthy()
    for (let left = 6; left >= 0; left -= 1) { wrong(); expect(screen.getByRole('img', { name: `${left} of 7 bars left` })).toBeTruthy() }
    expect(screen.getByText('Let\u2019s start again!')).toBeTruthy()
    wait(2600)
    expect(screen.getByRole('img', { name: '7 of 7 bars left' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Turn 1 of 8' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '6 points' })).toBeTruthy()
    expect(document.querySelector('.is-glowing')).toBeNull()
  })

  it('gives a point for each right bird and never takes one away', () => {
    open('/admin/zedphonics')
    door('Games')
    fireEvent.click(screen.getByRole('link', { name: 'Birds game' }))
    expect(spoken.splice(0)).toEqual(['Games'])
    expect(screen.getByRole('heading', { name: 'Pick a group' })).toBeTruthy()
    press('Group 1, Letter sounds')
    expect(document.querySelector('.zph-ask b').textContent).toBe('s')
    expect(sayings()).toHaveLength(12)
    // The letter waits for its recording. The device voice never says it.
    expect(screen.getByText(/Sound to come/)).toBeTruthy()

    // A finger catches a moving bird as it lands, and the click after it is not a second tap.
    const [one] = find()
    fireEvent.pointerDown(one)
    fireEvent.click(one, { detail: 1 })
    expect(screen.getByRole('img', { name: '1 point' })).toBeTruthy()
    // It leaves its letters in stars; a wrong one starts and flies on.
    expect(one.disabled).toBe(true)
    expect(one.querySelector('.zph-burst').textContent).toBe('+1')

    const wrong = birds().find((b) => b.getAttribute('aria-label') !== 's')
    fireEvent.pointerDown(wrong)
    fireEvent.click(wrong, { detail: 1 })
    expect(screen.getByText('Try again')).toBeTruthy()
    expect([wrong.className, wrong.disabled]).toEqual(['zph-bird is-near', false])
    expect(document.querySelector('.is-glowing')).toBeNull()
    fireEvent.click(wrong)
    expect(screen.getByText('Listen again')).toBeTruthy()
    // The two still flying are the ones that glow.
    expect(document.querySelectorAll('.is-glowing')).toHaveLength(2)
    expect(screen.getByRole('img', { name: '1 point' })).toBeTruthy()

    catchAll()
    expect(screen.getByRole('img', { name: '3 points' })).toBeTruthy()
    // s comes back once, with fewer birds.
    expect([asked(), sayings().length]).toEqual(['s', 6])
    catchAll()
    expect([asked(), sayings().length]).toEqual(['a', 12])
    expect(new Set(spoken)).toEqual(new Set(['Tap on this one']))
  })

  it('goes on to the next part, then to the next group, and remembers', () => {
    localStorage.setItem('zedexams:zedphonics:birds:tester', JSON.stringify({ 1: 2 }))
    open('/admin/zedphonics/birds?group=1')
    // The note about the sound gives its place in the strip back.
    wait(2600)
    expect(screen.getByText('Group 1, part 3 of 4')).toBeTruthy()
    for (let i = 0; i < 6; i += 1) catchAll()
    expect(screen.getByRole('heading', { name: 'Part 3 done!' })).toBeTruthy()
    expect(screen.getByText('18 points')).toBeTruthy()
    press('Next letters v w x')
    for (let i = 0; i < 6; i += 1) catchAll()
    expect(screen.getByRole('heading', { name: 'You did every sound in group 1!' })).toBeTruthy()
    // Group 2 is shut until the letters have been checked.
    expect(screen.getByText(/Group 2 opens after Letter sounds/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Quick check' }).getAttribute('href')).toBe('/admin/zedphonics/check/1')
    cleanup()
    localStorage.setItem('zedexams:zedphonics:passed:tester', '1')
    localStorage.setItem('zedexams:zedphonics:birds:tester', JSON.stringify({ 1: 3 }))
    open('/admin/zedphonics/birds?group=1')
    for (let i = 0; i < 6; i += 1) catchAll()
    press('Hear: Shall we go to group 2?')
    expect(spoken.at(-1)).toBe('Shall we go to group 2?')
    press('Go to group 2 mat')
    const at = spoken.length
    // Whole words are said, at the start of a turn and with each right bird.
    // The voice can say a word, so nothing is written, and it is said again until its birds are found.
    const since = () => spoken.slice(at - 1)
    expect(document.querySelector('.zph-ask')).toBeNull()
    expect(since()).toEqual(['Tap on mat'])
    wait(4900)
    expect(since()).toHaveLength(1)
    wait(100)
    expect(since()).toEqual(['Tap on mat', 'mat'])
    // A tap starts the wait anew, and so does coming back to the page.
    fireEvent.click(find()[0])
    wait(300)
    expect(since()).toHaveLength(3)
    wait(4600)
    expect(since()).toHaveLength(3)
    wait(100)
    expect(since()).toEqual(['Tap on mat', 'mat', 'mat', 'mat'])
    const turnTo = (hidden) => { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); act(() => { document.dispatchEvent(new Event('visibilitychange')) }) }
    turnTo(true)
    wait(20000)
    expect(since()).toHaveLength(4)
    turnTo(false)
    delete document.hidden
    wait(5000)
    expect(since()).toHaveLength(5)
    press('Back to the groups')
    expect(screen.getByRole('button', { name: 'Group 1, Letter sounds, done' })).toBeTruthy()
    press('Group 3, Digraphs, not open yet')
    expect(screen.getByRole('status').textContent).toBe('Group 3 opens after CVC words.')
    press('Leave the birds game')
    expect(screen.getByRole('heading', { name: 'Games' })).toBeTruthy()
  })

  it('sings when a bird is tapped, and says the word after the song', async () => {
    const notes = []
    let state = 'suspended'
    const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }
    const node = (more) => ({ connect: (to) => to, gain: param, ...more })
    window.AudioContext = class {
      get state() { return state }
      get currentTime() { return 0 }
      resume() { return lifted ? Promise.resolve().then(() => { state = 'running' }) : new Promise(() => {}) }
      createGain() { return node() }
      createOscillator() { return node({ frequency: { ...param, setValueAtTime: (hz) => notes.push(hz) }, start() {}, stop() {} }) }
    }
    let lifted = false
    try {
      localStorage.setItem('zedexams:zedphonics:passed:tester', '1')
      open('/admin/zedphonics/birds?group=2')
      const before = spoken.length
      const [one, two] = find()
      expect(notes).toEqual([])
      // This phone lets sound start only as the finger lifts.
      fireEvent.pointerDown(one)
      expect(notes).toEqual([])
      lifted = true
      await act(async () => { fireEvent.pointerUp(one) })
      expect(notes.length).toBeGreaterThan(2)
      expect(Math.min(...notes)).toBeGreaterThan(1700)
      expect(spoken).toHaveLength(before)
      wait(300)
      expect(spoken.slice(before)).toEqual([asked()])

      notes.length = 0
      fireEvent.pointerDown(birds().find((b) => b.getAttribute('aria-label') !== asked()))
      expect(notes.length).toBeGreaterThan(0)
      expect(Math.max(...notes)).toBeLessThan(1500)
      wait(300)
      expect(spoken).toHaveLength(before + 1)

      // Someone who has turned the sounds off plays in silence.
      notes.length = 0
      localStorage.setItem('zedexams_sfx_muted', '1')
      fireEvent.pointerDown(two)
      expect(screen.getByRole('img', { name: '2 points' })).toBeTruthy()
      expect(notes).toEqual([])
    } finally {
      delete window.AudioContext
    }
  })

  it('says which sound it wants when the letters have two', () => {
    localStorage.setItem('zedexams:zedphonics:birds:tester', JSON.stringify({ 6: 3 }))
    open('/admin/zedphonics/birds?group=6')
    expect(document.querySelector('.zph-ask b').textContent).toBe('ow')
    expect(spoken).toEqual(['Tap on this one, as in cow'])
  })

  it('plays a sound once it is recorded, and no longer writes the letter', () => {
    const played = []
    // "Tap on" is a recording too: the sound follows when it ends.
    const clips = []
    vi.stubGlobal('Audio', class { constructor(url) { this.url = url; clips.push(this) } play() { played.push(this.url); return Promise.resolve() } pause() {} })
    const TAP = LINES['Tap on']
    recorded['sound:s'] = '/s.mp3'
    try {
      open('/admin/zedphonics/birds?group=1')
      expect(document.querySelector('.zph-ask')).toBeNull()
      expect([spoken, played]).toEqual([[], [TAP]])
      act(() => clips.at(-1).onended())
      expect(played).toEqual([TAP, '/s.mp3'])
      wait(3400)
      expect(played.at(-1)).toBe('/s.mp3')
      press('Hear what to tap')
      expect([spoken, played.at(-1)]).toEqual([[], TAP])
    } finally {
      delete recorded['sound:s']
      vi.unstubAllGlobals()
    }
  })
})

describe('a word on its sounds', () => {
  const show = (word, props) => render(<WordMap word={word} w={800} h={320} {...props} />)
  const tiles = () => screen.getAllByRole('button')
  it('has one line for each sound, as the lessons show it', () => {
    for (const [word, parts] of [[{ text: 'ship', sound: 'sh' }, 'sh i p'], [{ text: 'night', sound: 'igh' }, 'n igh t'], [{ text: 'gate', sound: 'a_e' }, 'g a te'], [{ text: 'frog', sound: 'fr' }, 'fr o g']]) {
      show(word, { sound: vi.fn() })
      expect(tiles().map((b) => b.textContent)).toEqual(parts.split(' '))
      expect(document.querySelectorAll('.zph-track')).toHaveLength(parts.split(' ').length)
      cleanup()
    }
  })
  it('lights the sound under a finger and plays that sound, never the word', () => {
    const sound = vi.fn()
    show({ text: 'ship', sound: 'sh' }, { sound })
    const row = document.querySelector('.zph-map .zph-row')
    row.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100 })
    Object.defineProperty(row, 'offsetWidth', { value: 300 });
    [...row.children].forEach((p, i) => { Object.defineProperty(p, 'offsetLeft', { value: i * 100 }); Object.defineProperty(p, 'offsetWidth', { value: 92 }) })
    fireEvent.pointerDown(row, { clientX: 20, clientY: 50 })
    expect(tiles()[0].className).toContain('is-lit')
    fireEvent.pointerMove(row, { clientX: 60, clientY: 50 })
    fireEvent.pointerMove(row, { clientX: 150, clientY: 50 })
    expect(tiles().map((b) => b.className.includes('is-lit'))).toEqual([false, true, false])
    fireEvent.pointerUp(row)
    fireEvent.pointerMove(row, { clientX: 250, clientY: 50 })
    expect(sound.mock.calls).toEqual([['sound:sh'], ['sound:i:short']])
  })
})

describe('the picture game', () => {
  const word = () => document.querySelector('.zph-map').dataset.word
  const pics = () => [...document.querySelectorAll('.zph-match-pics button')]
  const match = () => pics().find((b) => b.querySelector('img').src.endsWith(`/${word() === 'sit' ? 'sitting' : word()}.webp`))

  it('is shut until a few words were read', () => {
    open('/admin/zedphonics?door=games')
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Birds game', 'Picture game', 'mBuild the word'])
    fireEvent.click(screen.getByRole('link', { name: 'Picture game' }))
    press('Group 1, Letter sounds, not open yet')
    expect(screen.getByRole('status').textContent).toBe('Read a few words in Letter sounds first.')
    expect(screen.getByRole('link', { name: 'Go to the words' }).getAttribute('href')).toBe('/admin/zedphonics?stage=1')
    press('Group 2, CVC words, not open yet')
    expect(screen.getByRole('link', { name: 'Quick check' }).getAttribute('href')).toBe('/admin/zedphonics/check/1')
    cleanup()
    // Its address cannot be used to get round that.
    open('/admin/zedphonics/pictures?group=1')
    expect(screen.getByRole('heading', { name: 'Pick a group' })).toBeTruthy()
  })

  it('never says the word before the child has tried, and is kind about a miss', () => {
    localStorage.setItem('zedexams:zedphonics:done:tester', JSON.stringify(['t', 'i', 'm']))
    open('/admin/zedphonics/pictures')
    press('Group 1, Letter sounds')
    expect([pics().length, spoken]).toEqual([3, ['Read the word. Then tap the picture.']])
    const seen = new Set()
    const first = word()
    const others = pics().filter((b) => b !== match())
    fireEvent.click(others[0])
    expect(screen.getByText('Try again')).toBeTruthy()
    wait(600)
    expect(spoken.at(-1)).toBe('Try again')
    expect(others[0].disabled).toBe(true)
    fireEvent.click(others[1])
    wait(800)
    // Two misses: the one left glows, and the word is said.
    expect(match().className).toContain('is-lit')
    expect(spoken.at(-1)).toBe(first)
    fireEvent.click(match())
    expect(screen.getByRole('img', { name: '0 points' })).toBeTruthy()
    wait(500)
    expect(spoken.at(-1)).toMatch(new RegExp(`^${first}\\. \\S+`))
    const heard = spoken.length
    wait(2400)
    for (let i = 0; i < 3; i += 1) {
      expect(spoken).toHaveLength(heard + i)
      seen.add(word())
      fireEvent.click(match())
      wait(2900)
    }
    // sit, mat, map, and the first one again.
    expect([seen.size, seen.has(first)]).toEqual([3, true])
    expect(screen.getByText('3 points')).toBeTruthy()
    press('Pick another group')
    expect(screen.getByRole('button', { name: 'Group 1, Letter sounds' }).querySelector('[data-stars]').dataset.stars).toBe('1')
  })
})

describe('build the word', () => {
  const tile = (t) => screen.getAllByRole('button', { name: `Letter ${t}` })[0]
  const boxes = () => [...document.querySelectorAll('[data-slot]')].map((b) => b.textContent)

  it('asks for each sound of a word, lights them up, says the word and cheers', () => {
    localStorage.setItem('zedexams:zedphonics:passed:tester', '3')
    open('/admin/zedphonics/words?group=7')
    expect(spoken).toEqual(['What is the first sound in ship?'])
    // The word is not written anywhere, and a miss costs nothing.
    expect(document.querySelector('.zph-word-game').textContent).not.toContain('ship')
    expect(document.querySelector('.zph-ask')).toBeNull()
    fireEvent.click(tile('p'))
    wait(500)
    expect([spoken.at(-1), boxes()]).toEqual(['Try again', ['', '', '']])
    fireEvent.click(tile('sh'))
    wait(500)
    expect([spoken.at(-1), boxes()]).toEqual(['What is the next sound in ship?', ['sh', '', '']])
    press('Box 2, empty')
    expect(spoken.at(-1)).toBe('What is the next sound in ship?')
    fireEvent.click(tile('i'))
    wait(500)
    expect(spoken.at(-1)).toBe('What is the last sound in ship?')
    const said = spoken.length
    fireEvent.click(tile('p'))
    expect(screen.getByRole('img', { name: '1 point' })).toBeTruthy()
    // No sound is recorded yet, so the tiles light up in silence. The picture waits for the word.
    for (const lit of [0, 1, 2]) {
      wait(lit ? 600 : 500)
      expect([...document.querySelectorAll('[data-slot]')].map((b) => b.className.includes('is-sung')).indexOf(true)).toBe(lit)
      expect([spoken.length, document.querySelector('.zph-word-built .zph-pic')]).toEqual([said, null])
    }
    wait(600)
    expect(spoken.at(-1)).toMatch(/^ship\. \S+/)
    expect(document.querySelector('.zph-word-built .zph-pic')).toBeTruthy()
    wait(2500)
    expect(spoken.at(-1)).toBe('What is the first sound in chin?')
    // Never a letter by its name.
    for (const line of spoken) expect(line.replaceAll('\u2019s', '')).not.toMatch(/\b[b-hj-z]\b/)
  })

  it('ends after four words, and goes on to more', () => {
    localStorage.setItem('zedexams:zedphonics:all-open:tester', 'true')
    open('/admin/zedphonics/words?group=2')
    const built = []
    for (let n = 0; n < 4; n += 1) {
      const word = spoken.at(-1).match(/in (\w+)\?$/)[1]
      built.push(word)
      for (const t of word) { fireEvent.click(tile(t)); wait(500) }
      wait(1800 + 2500)
    }
    expect(new Set(built).size).toBe(4)
    expect(screen.getByRole('heading', { name: 'You did it!' })).toBeTruthy()
    press('More words')
    expect(built).not.toContain(spoken.at(-1).match(/in (\w+)\?$/)[1])
  })
})

describe('the quick check', () => {
  const pick = (name) => { press(name); wait(500) }

  it('opens the next stage, and never says which answer was wrong', () => {
    open('/admin/zedphonics/check/1')
    expect(screen.getByRole('heading', { name: 'What does it start with?' })).toBeTruthy()
    // The word is said, never the letter.
    expect(spoken).toEqual(['pen'])
    pick('p')
    pick('k')
    expect(document.body.textContent).not.toMatch(/wrong|try again/i)
    pick('b')
    pick('w')
    expect(screen.getByRole('heading', { name: 'You know these!' })).toBeTruthy()
    expect(screen.getByText('Stage 2, CVC words, is open now.')).toBeTruthy()
    press('Go to CVC words')
    expect(screen.getByRole('heading', { name: 'CVC words' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Words with at, next' })).toBeTruthy()
    expect(spoken).toEqual(['pen', 'goat', 'ball', 'well'])
  })

  it('says kindly what to practise first, and opens that group', () => {
    open('/admin/zedphonics/check/2')
    pick('p')
    press('I don\u2019t know yet')
    press('I don\u2019t know yet')
    pick('w')
    expect(screen.getByRole('heading', { name: 'Read it. Tap the picture.' })).toBeTruthy()
    expect(document.querySelector('.zph-check-top').textContent).toBe('cat')
    pick('Picture 2: cat')
    // The word to read is not given away.
    expect(spoken).not.toContain('cat')
    expect(screen.getByRole('heading', { name: 'Good try!' })).toBeTruthy()
    press('Practise letter group 2')
    expect(screen.getByRole('heading', { name: 'Group 2' })).toBeTruthy()
    expect(localStorage.getItem('zedexams:zedphonics:passed:tester')).toBeNull()
  })

  it('keeps a stage shut until then, with a way in for admins', () => {
    open('/admin/zedphonics?stage=3')
    expect(screen.getByRole('heading', { name: 'Digraphs open after CVC words' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Quick check' }).getAttribute('href')).toBe('/admin/zedphonics/check/2')
    press('Admins: open every stage')
    expect(screen.getByRole('link', { name: 'The sound sh' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Already know these?' }).getAttribute('href')).toBe('/admin/zedphonics/check/3')
    press('Lock again')
    expect(screen.getByRole('heading', { name: 'Digraphs open after CVC words' })).toBeTruthy()
  })

  it('is what comes next once a stage is finished', () => {
    localStorage.setItem('zedexams:zedphonics:done:tester', JSON.stringify(LESSONS.map((l) => l.sound)))
    open('/admin/zedphonics?door=learn')
    expect(screen.getByRole('heading', { name: 'Quick check' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe('/admin/zedphonics/check/1')
  })
})

describe('the everyday words', () => {
  const picks = () => [...document.querySelectorAll('.zph-day-picks button')]
  const cards = () => [...document.querySelectorAll('.zph-day-cards button')].map((b) => b.getAttribute('aria-label'))
  const saved = () => JSON.parse(localStorage.getItem('zedexams:zedphonics:everyday:tester'))

  it('shows the five of the day, says each when tapped, and turns them one by one', () => {
    open('/admin/zedphonics')
    door('Everyday words')
    expect(spoken.splice(0)).toEqual(['Everyday words'])
    expect(screen.getByRole('heading', { name: 'Look, tap and say' })).toBeTruthy()
    expect(cards()).toEqual(['Hear is', 'Hear they', 'Hear and', 'Hear she', 'Hear on'])
    press('Hear they')
    expect(spoken).toEqual(['they'])

    press('One by one')
    expect(screen.getByText('1 of 5')).toBeTruthy()
    press('Next word')
    const card = screen.getByRole('button', { name: 'Hear they' })
    // A swipe to the left turns to the next word, and is not a tap.
    fireEvent.pointerDown(card, { clientX: 200, clientY: 10 })
    fireEvent.pointerUp(card, { clientX: 100, clientY: 10 })
    fireEvent.click(card)
    expect(screen.getByText('3 of 5')).toBeTruthy()
    expect(spoken).toEqual(['they'])
    press('Hear and')
    expect(spoken).toEqual(['they', 'and'])

    press('See all the words')
    expect(document.querySelectorAll('.zph-day-group')).toHaveLength(5)
    expect(screen.getByText('Groups 1 to 5 of 20')).toBeTruthy()
    // A word learnt by sight has no marks under it.
    const marks = (word) => [...document.querySelectorAll('.zph-day-group .zph-marks')].find((m) => m.textContent === word).querySelectorAll('.is-dot, .is-dash').length
    expect([marks('and'), marks('they'), marks('she')]).toEqual([3, 0, 0])
    press('More groups')
    expect(screen.getByText('Groups 6 to 10 of 20')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Group 10' })).toBeTruthy()
    press('Back to today')
    expect(cards()).toHaveLength(5)
  })

  it('says a word to find, brings a missed one back, and remembers the day', () => {
    open('/admin/zedphonics/everyday')
    press('Start')
    const right = (word) => { press(word); expect(screen.getByRole('status').textContent).toBe('Yes!'); wait(900) }
    expect(spoken).toEqual(['is'])
    fireEvent.click(picks().find((b) => b.textContent !== 'is'))
    expect(screen.getByRole('status').textContent).toBe('Try again')
    right('is')
    // The word to find is only said, never written.
    expect(spoken).toEqual(['is', 'they'])
    expect(screen.queryByText(/Grown-up/)).toBeNull()
    press('I don\u2019t know yet')
    expect(screen.getByRole('status').textContent).toBe('It is this one.')
    expect(picks().find((b) => b.className.includes('is-right')).textContent).toBe('they')
    wait(1700)
    for (const word of ['and', 'she', 'on']) right(word)
    expect(screen.getByRole('img', { name: 'Word 6 of 7' })).toBeTruthy()
    right('is'); right('they')
    expect(screen.getByRole('heading', { name: 'Done for today!' })).toBeTruthy()
    const lists = [...document.querySelectorAll('.zph-day-words')].map((l) => l.textContent)
    expect(lists).toEqual(['andsheon', 'isthey'])
    expect(saved()).toMatchObject({ stars: { and: 1, is: 0 }, missed: ['is', 'they'], days: 1 })
    press('My sounds')
    expect(screen.getByRole('heading', { name: 'Zedphonics' })).toBeTruthy()

    // Tomorrow the two that were missed come first, marked.
    cleanup()
    vi.setSystemTime(Date.now() + 26 * 3600 * 1000)
    open('/admin/zedphonics/everyday')
    expect(screen.getByText('Day 2')).toBeTruthy()
    expect(cards()).toEqual(['Hear is, back from last time', 'Hear they, back from last time', 'Hear and', 'Hear she', 'Hear on'])
  })

  it('shows a grown-up the word to say on a phone with no voice', () => {
    delete window.speechSynthesis
    open('/admin/zedphonics/everyday?show=tap')
    expect(screen.getByText(/Grown-up, say:/).textContent).toBe('Grown-up, say: is')
  })

  it('has a birds game of its own with the same five words', () => {
    open('/admin/zedphonics/everyday')
    press('Birds game')
    for (const word of ['is', 'they', 'and', 'she', 'on']) {
      expect(document.querySelector('[data-find]').dataset.find).toBe(word)
      expect([spoken.at(-1), document.querySelector('.zph-ask')]).toEqual([`Tap on ${word}`, null])
      document.querySelectorAll('.zph-bird').forEach((b) => { if (b.getAttribute('aria-label') === word) fireEvent.click(b) })
      wait(2100)
    }
    expect(screen.getByRole('heading', { name: 'You found every word!' })).toBeTruthy()
    expect(screen.getByText('15 points')).toBeTruthy()
    press('Everyday words')
    expect(cards()).toHaveLength(5)
  })
})

describe('the short stories', () => {
  const read = () => { while (screen.queryByRole('slider')) arrows(1); expect(screen.getByText('Listen')).toBeTruthy() }

  it('shows a sentence its picture only once it is read, then fills in the missing words', () => {
    const shown = () => [...document.querySelectorAll('.zph-tale-pic')].map((p) => p.getAttribute('aria-label'))
    open('/admin/zedphonics')
    door('Stories')
    expect(spoken.splice(0)).toEqual(['Stories'])
    expect(shown()).toEqual(['A cat plays with a ball of wool.', 'A boy meets a dog in a garden.'])
    fireEvent.click(screen.getByRole('link', { name: 'Open the story Sam the cat' }))
    for (const [n, pic] of [[1, ['A cat sits in a tin.']], [2, ['A tin is on a mat.']], [3, []]]) {
      expect(screen.getByRole('img', { name: `Sentence ${n} of 3` }).querySelectorAll('.is-done')).toHaveLength(n - 1)
      expect(screen.queryByText('Read it again')).toBeNull()
      expect(shown()).toEqual([])
      read()
      expect(shown()).toEqual(pic)
      next()
    }
    expect(spoken).toEqual(['Sam sat in a tin.', 'The tin is on a mat.', 'Sam can nap.'])
    expect(screen.getByText('The whole story')).toBeTruthy()
    expect(shown()).toEqual(['A cat plays with a ball of wool.'])
    next()

    // The missing word is never said or shown before it is found.
    expect(screen.getByRole('img', { name: 'Sam sat in a, then a missing word' })).toBeTruthy()
    press('Hear it again')
    press('The word cap')
    expect(spoken.slice(3)).toEqual(['Sam sat in a', 'Sam sat in a'])
    expect(document.querySelector('.is-right')).toBeNull()
    press('The word tin')
    expect(spoken.at(-1)).toBe('Sam sat in a tin.')
    expect(document.querySelector('.is-right').textContent).toBe('tin')
    next(); press('The word mat'); next(); press('The word nap'); next()
    expect(screen.getByRole('heading', { name: 'You read the story!' })).toBeTruthy()
    press('One page back')
    expect(screen.getByText('Finish 3 of 3')).toBeTruthy()
    next()
    press('Finish')
    expect(screen.getByRole('link', { name: 'Open the story Sam the cat, read' })).toBeTruthy()
    press('Back to the front page')
    expect(screen.getByRole('heading', { name: 'Zedphonics' })).toBeTruthy()
  })

  it('offers each story after its letter group', () => {
    open('/admin/zedphonics?stage=1')
    fireEvent.click(screen.getByRole('link', { name: /A short story.*Sam the cat/ }))
    expect(screen.getByRole('main', { name: 'Sam the cat' })).toBeTruthy()
    cleanup()
    open('/admin/zedphonics?stage=1&group=2')
    expect(screen.getByRole('link', { name: /A short story/ }).getAttribute('href')).toBe('/admin/zedphonics/stories?story=ted')
    press('The next group')
    expect(screen.queryByRole('link', { name: /A short story/ })).toBeNull()
  })
})

describe('the worksheets', () => {
  const ask = vi.fn()
  let stop
  beforeEach(() => { stop = paywall.subscribe(ask); ask.mockClear(); file.downloadSheet.mockClear(); file.printSheet.mockClear() })
  afterEach(() => { stop(); delete account.isAdmin; delete account.userProfile })

  it('opens from the front page and shows the sheets of the sound picked', () => {
    open('/admin/zedphonics')
    fireEvent.click(screen.getByRole('link', { name: 'For teachers' }))
    fireEvent.click(screen.getByRole('link', { name: /^Worksheets/ }))
    expect(screen.getByRole('img', { name: 'The worksheet Trace the letter s' }).getAttribute('src')).toMatch(/^data:image\/svg/)
    press('Worksheets: the sound sh')
    expect(screen.getAllByRole('article')).toHaveLength(2)
    press('Look at Read the words: sh')
    expect(screen.getByRole('dialog', { name: 'Read the words: sh' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'For teachers' }))
    fireEvent.click(screen.getByRole('link', { name: 'Back to Zedphonics' }))
    expect(screen.getByRole('heading', { name: 'Zedphonics' })).toBeTruthy()
  })

  it('has the sheets of all four letter groups', () => {
    open('/admin/zedphonics/worksheets')
    press('Worksheets: the sound x')
    expect(screen.getByRole('img', { name: 'The worksheet Trace the letter x' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'The worksheet Copy and colour: x' })).toBeTruthy()
    press('Worksheets: Match, letter group 3')
    expect(screen.getAllByRole('img').map((i) => i.alt)).toEqual(['The worksheet Match: h, b, u, f', 'The worksheet Match: l, j, h, b'])
    press('Worksheets: words with og')
    expect(screen.getAllByRole('article')).toHaveLength(1)
  })

  it('fetches an outline that is a file once, puts it in the sheet, and draws our own when it cannot', async () => {
    vi.useRealTimers()
    const sheet = (letter) => screen.getByRole('img', { name: `The worksheet Copy and colour: ${letter}` })
    const inside = (letter) => decodeURIComponent(sheet(letter).getAttribute('src'))
    const get = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'))
    open('/admin/zedphonics/worksheets?topic=v')
    expect(sheet('v').getAttribute('aria-busy')).toBe('true')
    await waitFor(() => expect(sheet('v').getAttribute('aria-busy')).toBe('false'))
    expect(inside('v')).not.toContain('<image')
    get.mockImplementation(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/webp' }) }))
    press('Worksheets: the sound d')
    await waitFor(() => expect(inside('d')).toContain('<image href="data:image/webp;base64,'))
    expect(get.mock.calls.at(-1)[0]).toBe('/images/zedphonics/sheets/duck.webp')
    const before = get.mock.calls.length
    press('Worksheets: the sound s')
    press('Worksheets: the sound d')
    expect(inside('d')).toContain('<image')
    expect(get).toHaveBeenCalledTimes(before)
    get.mockRestore()
  })

  it('asks a teacher who has not paid to pay, and gives out nothing', () => {
    open('/admin/zedphonics/worksheets')
    press('Download Trace the letter s')
    press('Print Trace the letter s')
    expect(ask.mock.calls.map(([e]) => e.reason)).toEqual(['download-locked', 'download-locked'])
    expect(file.downloadSheet).not.toHaveBeenCalled()
    expect(file.printSheet).not.toHaveBeenCalled()
  })

  it.each([['an admin', { isAdmin: true }], ['a teacher on Pro', { userProfile: { teacherPlan: 'pro' } }]])('saves and prints for %s', async (_, who) => {
    Object.assign(account, who)
    open('/admin/zedphonics/worksheets?topic=sam')
    await act(async () => press('Download Sam the cat'))
    press('Print Sam the cat')
    expect(ask).not.toHaveBeenCalled()
    expect(file.downloadSheet.mock.calls[0][0].id).toBe('story-sam')
    expect(file.printSheet.mock.calls[0][0].id).toBe('story-sam')
  })

  it('says so when a file cannot be made', async () => {
    account.isAdmin = true
    file.downloadSheet.mockRejectedValueOnce(new Error('no'))
    open('/admin/zedphonics/worksheets')
    await act(async () => press('Download Trace the letter s'))
    expect(screen.getByRole('status').textContent).toMatch(/did not work/)
  })
})

describe('for teachers', () => {
  const tap = (name) => fireEvent.click(screen.getByRole('link', { name }))
  const saved = () => Object.keys(localStorage).filter((k) => k.includes('zedphonics'))

  it('reads the guide one part at a time, and breaks a word into its sounds', () => {
    open('/admin/zedphonics/teacher')
    tap(/How to teach reading/)
    expect(screen.getByText(/Children read with the sound/)).toBeTruthy()
    press('Break a word into its sounds')
    expect(screen.queryByText(/Children read with the sound/)).toBeNull()
    const tryIt = within(screen.getByRole('region', { name: 'Try it' }))
    fireEvent.click(tryIt.getByRole('button', { name: 'duck' }))
    expect(tryIt.getByRole('status').textContent).toBe('One word')
    fireEvent.click(tryIt.getByRole('button', { name: 'Break it up' }))
    expect(tryIt.getByRole('status').textContent).toBe('3 sounds')
    expect(tryIt.getByRole('img', { name: 'd, u, ck' })).toBeTruthy()
    tap('See how to teach one sound')
    expect(screen.getByRole('heading', { name: 'Pick a sound to teach' })).toBeTruthy()
  })

  it('reads the phonics notes, one after another, and comes back to the list', () => {
    open('/admin/zedphonics/teacher')
    tap(/Phonics notes/)
    expect(screen.getAllByRole('list')).toHaveLength(7)
    tap('Consonant blends')
    expect(screen.getByRole('heading', { name: 'Consonant blends' })).toBeTruthy()
    for (const name of ['What it is', 'Examples', 'How to teach it', 'Common mistake']) expect(screen.getByRole('heading', { name })).toBeTruthy()
    press('Next: Twin letters')
    expect(screen.getByRole('heading', { name: 'Twin letters' })).toBeTruthy()
    press('All the notes')
    tap('What to teach when')
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(13)
    expect(saved()).toEqual([])
    cleanup()
    open('/admin/zedphonics/teacher/guide?note=nope')
    expect(screen.getByRole('heading', { name: 'Phonics notes' })).toBeTruthy()
  })

  it('opens a card for a sound, goes on to the next and back to its stage', () => {
    open('/admin/zedphonics/teacher/sounds')
    press(/Digraphs/)
    tap('How to teach sh as in ship')
    expect(screen.getByRole('heading', { name: 'How to teach sh' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Show it to the class' }).getAttribute('href')).toBe('/admin/zedphonics/lesson/sh?for=class')
    press('Next sound')
    expect(screen.getByRole('heading', { name: 'How to teach ch' })).toBeTruthy()
    press('All the sounds')
    expect(screen.getByRole('button', { name: /Digraphs/ }).getAttribute('aria-expanded')).toBe('true')
  })

  it('offers no lesson where there is none yet', () => {
    open('/admin/zedphonics/teacher/sounds?card=dw')
    expect(screen.getByRole('heading', { name: 'How to teach dw' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Show it to the class' })).toBeNull()
    cleanup()
    open('/admin/zedphonics/teacher/sounds?show=1&stage=4')
    expect(screen.queryByRole('link', { name: 'Show dw as in dwell' })).toBeNull()
  })

  it('shows any lesson to the class with nothing locked, saves nothing, and comes back to the list', () => {
    open('/admin/zedphonics/teacher')
    tap(/Teach a sound to the class/)
    press(/Other spellings/)
    tap('Show kn as in knot')
    expect(screen.queryByRole('heading', { name: 'Pick a sound to teach' })).toBeNull()
    press('Leave the lesson')
    expect(screen.getByRole('button', { name: /Other spellings/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Show it to the class' }).getAttribute('aria-pressed')).toBe('true')
    expect(saved()).toEqual([])
  })

  it('goes back to the teacher from the alphabet and the stories too', () => {
    open('/admin/zedphonics/stories?for=class&story=sam')
    press('Back to the stories')
    press('Back to my sounds')
    expect(screen.getByRole('heading', { name: 'Zedphonics for teachers' })).toBeTruthy()
  })
})

describe('the front page', () => {
  it('says in words how to leave, and a stage how to go back', () => {
    open('/admin/zedphonics')
    // The words are on the screen, not only in a label: an arrow alone was not found.
    expect(screen.getByRole('link', { name: 'Back to admin' }).textContent).toBe('Back to admin')
    expect(screen.getByRole('link', { name: 'Back to admin' }).getAttribute('href')).toBe('/admin')
    expect(screen.getByRole('link', { name: 'ZedExams home' }).getAttribute('href')).toBe('/dashboard')
    door('Learn my sounds')
    press('All my sounds')
    press(/^Letter sounds/)
    expect(screen.getByRole('button', { name: 'Back to all my sounds' }).textContent).toBe('Back')
    press('Back to all my sounds')
    press('Back to Learn my sounds')
    press('Back to the front page')
    expect(screen.getByRole('link', { name: 'Back to admin' })).toBeTruthy()
  })

  it('has five doors and nothing else to choose; a door says its name and opens', () => {
    open('/admin/zedphonics')
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent)).toEqual(expect.arrayContaining(['Stories']))
    expect(screen.getAllByRole('button')).toHaveLength(5)
    press('Write it')
    expect(spoken).toEqual(['Write it'])
    // Only one door opens, however many are touched.
    press('Stories')
    wait(700)
    expect(screen.getByRole('heading', { name: 'Write it' })).toBeTruthy()
  })

  it('offers the next sound, the alphabet and the stages to come', () => {
    localStorage.setItem('zedexams:zedphonics:done:tester', JSON.stringify(['s', 'a']))
    open('/admin/zedphonics?door=learn')
    expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe('/admin/zedphonics/lesson/t')
    expect(screen.getByRole('link', { name: 'The alphabet' })).toBeTruthy()
    // The letter waits for its recording. The device voice never says it.
    press('Hear today\u2019s sound, t')
    expect(spoken).toEqual([])
    expect(screen.getByText(/Sound to come/)).toBeTruthy()
    press('All my sounds')
    const stages = within(screen.getByRole('region', { name: 'All my sounds' }))
    expect(stages.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'sLetter soundsYou are here', '\u2022\u2022\u2022CVC wordsOpens after Letter sounds', 'shDigraphsOpens after CVC words', 'stBlendsOpens after Digraphs', 'a_eMagic eOpens after Blends',
      'aiVowel teamsOpens after Magic e', 'arR soundsOpens after Vowel teams', 'ighTrigraphsOpens after R sounds', 'knOther spellingsOpens after Trigraphs', 'ingWord partsOpens after Other spellings',
    ])
  })

  it('gives a word the child has met to sound out, and opens its lesson at that word', () => {
    open('/admin/zedphonics?door=learn')
    expect(screen.queryByRole('link', { name: 'Sound out a word' })).toBeNull()
    cleanup()

    localStorage.setItem('zedexams:zedphonics:done:tester', JSON.stringify(['s', 'a', 't']))
    open('/admin/zedphonics?door=learn')
    fireEvent.click(screen.getByRole('link', { name: 'Sound out a word' }))
    expect(screen.getByRole('heading', { name: 'Slide slowly' })).toBeTruthy()
    press('Leave the lesson')
    expect(screen.getByRole('heading', { name: 'Learn my sounds' })).toBeTruthy()
  })

  it('writes any of the 26 letters, group by group, and keeps nothing', () => {
    const before = JSON.stringify(localStorage)
    open('/admin/zedphonics?door=write')
    const letters = () => screen.getAllByRole('button', { name: /^Write .$/ }).map((b) => b.textContent).join('')
    const all = []
    for (let n = 0; n < 4; n += 1) { all.push(letters()); press('More letters') }
    expect(all.join('')).toHaveLength(26)
    expect(letters()).toBe(all[0])
    press('Write c')
    const slider = screen.getByRole('slider', { name: 'Trace the letter c, from number 1' })
    for (let n = 0; n < 40 && slider.dataset.traced === 'no'; n += 1) fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider.dataset.traced).toBe('yes')
    expect(screen.getByRole('button', { name: 'Write c' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('You traced it!')).toBeTruthy()
    press('Write it again')
    expect(screen.getByRole('slider').dataset.traced).toBe('no')
    expect(JSON.stringify(localStorage)).toBe(before)
  })

  it('opens the words, and gives a set its picture only once it has been read', () => {
    localStorage.setItem('zedexams:zedphonics:done:tester', JSON.stringify([...LESSONS.map((l) => l.sound), 'at']))
    localStorage.setItem('zedexams:zedphonics:passed:tester', '1')
    open('/admin/zedphonics?door=learn')
    expect(screen.getByRole('heading', { name: 'Today\u2019s words' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe('/admin/zedphonics/lesson/an')
    press('All my sounds')
    press(/^CVC words/)
    expect(screen.getByText('1 of 20 sets of words done')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Words with at, done' }).querySelector('.zph-pic')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Words with an, next' }).querySelector('.zph-pic')).toBeNull()
  })
})

describe('the page every teacher has', () => {
  const links = () => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))
  const tap = (name) => fireEvent.click(screen.getByRole('link', { name }))
  const ask = vi.fn()
  let stop
  beforeEach(() => {
    // An ordinary teacher on the free plan: no admin, nothing paid.
    Object.assign(account, { isTeacher: true, isAdmin: false, userProfile: { role: 'teacher' } })
    stop = paywall.subscribe(ask)
    ask.mockClear(); file.downloadSheet.mockClear(); file.printSheet.mockClear()
  })
  afterEach(() => {
    stop()
    for (const k of ['isTeacher', 'isAdmin', 'userProfile']) delete account[k]
  })

  it('has the alphabet, the worksheets, the notes and the guide, also from the front page', () => {
    open('/zedphonics')
    expect(screen.getByRole('heading', { name: 'Zedphonics for teachers' })).toBeTruthy()
    expect(links()).toEqual(['/teacher', '/zedphonics/alphabet?for=class', '/zedphonics/worksheets', '/zedphonics/teacher/guide?note=all', '/zedphonics/teacher/guide'])
    tap(/The alphabet/)
    expect(screen.getByText('Letter 1 of 26')).toBeTruthy()
    press('Leave the alphabet')
    tap(/Worksheets/)
    expect(screen.getByRole('img', { name: 'The worksheet Trace the letter s' })).toBeTruthy()
    tap('For teachers')
    tap(/How to teach reading/)
    expect(screen.getByText(/Children read with the sound/)).toBeTruthy()
    tap('See how to teach one sound')
    expect(screen.getByText('Tap a sound to read how to teach it.')).toBeTruthy()
    tap('How to teach reading')
    tap('For teachers')
    expect(screen.getByRole('heading', { name: 'Zedphonics for teachers' })).toBeTruthy()
  })

  it('leads nowhere that is not open to them yet, and does not speak of it', () => {
    const check = (path) => {
      cleanup()
      open(path)
      expect(links().filter((to) => !/^\/(zedphonics\/|teacher$)/.test(to)), path).toEqual([])
      expect(document.body.textContent, path).not.toMatch(/Show it to the class|Short story|our lessons|slides?,? (st shares|they share)/i)
    }
    check('/zedphonics/teacher')
    for (const { id } of GUIDE_PARTS) check(`/zedphonics/teacher/guide?part=${id}`)
    for (let n = 1; n <= 10; n += 1) check(`/zedphonics/teacher/sounds?show=1&stage=${n}`)
    for (const id of ['s', 'bl', 'sh']) check(`/zedphonics/teacher/sounds?card=${id}`)
    check('/zedphonics/worksheets')
    for (const id of ['all', ...NOTES.map((n) => n.id)]) check(`/zedphonics/teacher/guide?note=${id}`)
  })

  it('reads the phonics notes from the teachers’ page, and comes back to the guide', () => {
    open('/zedphonics/teacher')
    tap(/Phonics notes/)
    tap('Consonant blends')
    press('Next: Twin letters')
    expect(screen.getByRole('heading', { name: 'Twin letters' })).toBeTruthy()
    press('All the notes')
    tap('How to teach reading')
    tap(`Read the ${NOTES.length} phonics notes`)
    expect(screen.getByRole('heading', { name: 'Phonics notes' })).toBeTruthy()
  })

  it('shows every sheet free, and asks for a paid plan before a file or a print', async () => {
    open('/zedphonics/worksheets')
    press('Download Trace the letter s')
    press('Print Trace the letter s')
    expect(ask.mock.calls.map(([e]) => e.reason)).toEqual(['download-locked', 'download-locked'])
    expect(file.downloadSheet).not.toHaveBeenCalled()
    expect(file.printSheet).not.toHaveBeenCalled()
    cleanup()
    account.userProfile = { role: 'teacher', teacherPlan: 'pro' }
    open('/zedphonics/worksheets')
    await act(async () => press('Download Trace the letter s'))
    expect(file.downloadSheet).toHaveBeenCalledTimes(1)
  })
})
