/**
 * ZedExams' own books, on the teacher's side. Pinned here:
 *   • the shelf asks the server for nothing while the books are shut to
 *     teachers, and says what the page gave it to say; an admin sees them first;
 *   • a locked unit is marked, opens on the lock, and its pages are never asked
 *     for; the lock's button goes to the payment screen;
 *   • when the server refuses a page after all, the contents are read again;
 *   • a page that did not load says so and can be tried again;
 *   • the search tells an unpaid teacher what it looked through;
 *   • a workbook opens on its front cover with the answers off, wherever the
 *     teacher was before, and a page on its way says that it is loading;
 *   • a workbook: the paper is chosen before anything can be downloaded, each
 *     size gives its own pages and its own cover, a file never goes through a
 *     Storage link, and the answers are asked for only by somebody who has them.
 *
 * Turning the pages needs a real screen: scripts/test-teacher-books-layout.mjs.
 * The server's side of the lock: functions/teacherBooks/teacherBooks.test.js.
 * The book here is made up (this repository is public).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

let account
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => account }))
let flags
let settingsLoaded
vi.mock('../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: flags }, live: true, loaded: settingsLoaded }) }))
vi.mock('../../shared/components/SeoHelmet', () => ({ default: () => null }))
const api = vi.hoisted(() => ({ fetchShelf: vi.fn(), fetchContents: vi.fn(), fetchPage: vi.fn(), fetchCover: vi.fn(), fetchFile: vi.fn(), fetchSearch: vi.fn(), fetchSmallPicture: vi.fn() }))
vi.mock('./services/bookApi', () => api)
const disk = vi.hoisted(() => ({ saveFileHere: vi.fn(), saveBlob: vi.fn() }))
vi.mock('../../utils/saveBlob', () => disk)

import { paywall } from '../../engines/payment-engine/paywall'
import { BooksShelf } from './index'
import { writePlace } from './lib/bookCore'
import BookPage from './pages/BookPage'
import BookReaderPage from './pages/BookReaderPage'
import BookSearchPage from './pages/BookSearchPage'

const HOME = '/teacher/notes-guides'
const unit = (n, from, open) => ({
  n, title: `Example ${n}`, topic: 1, from, to: from + 9,
  ...(open ? { test: from + 7, answers: from + 8, notes: from + 9, headings: [[from + 1, 'Example lesson']] } : {}),
})
const contents = (whole) => ({
  id: 'made-up', title: 'An example book', pages: 35, freeUnits: 2, freeTo: 24, whole,
  topics: [{ n: 1, title: 'Example topic', colour: '#123456' }],
  units: [unit(1, 5, true), unit(2, 15, true), unit(3, 25, whole)],
})
const onShelf = (whole) => ({ id: 'made-up', title: 'An example book', pages: 35, units: 3, freeUnits: 2, whole })

let where
function Where() { const { pathname, search } = useLocation(); where = pathname + search; return null }
const open = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <Where />
    <Routes>
      <Route path={HOME} element={<BooksShelf><p>coming soon</p></BooksShelf>} />
      <Route path={`${HOME}/:bookId`} element={<BookPage />} />
      <Route path={`${HOME}/:bookId/read`} element={<BookReaderPage />} />
      <Route path={`${HOME}/:bookId/find`} element={<BookSearchPage />} />
    </Routes>
  </MemoryRouter>,
)

let someone = 0
beforeEach(() => {
  someone += 1 // the contents are kept per reader, so every test is somebody new
  account = { currentUser: { uid: `teacher${someone}` }, userProfile: { role: 'teacher', teacherPlan: 'free' }, isAdmin: false }
  flags = { booksForTeachers: true }
  settingsLoaded = true
  localStorage.clear()
  localStorage.setItem('zedexams:book-hint', '1')
  paywall.hide()
  Object.values({ ...api, ...disk }).forEach((fn) => fn.mockReset())
  api.fetchShelf.mockResolvedValue({ books: [onShelf(false)], forAdminsOnly: false })
  api.fetchContents.mockResolvedValue(contents(false))
  api.fetchPage.mockImplementation(async (_book, page) => new Blob([`page ${page}`], { type: 'image/webp' }))
  api.fetchCover.mockImplementation(async () => new Blob(['cover'], { type: 'image/webp' }))
  api.fetchSmallPicture.mockResolvedValue('blob:small')
  api.fetchSearch.mockResolvedValue({ total: 0, split: false, units: [], hits: [] })
  let n = 0
  URL.createObjectURL = vi.fn(() => { n += 1; return `blob:${n}` })
  URL.revokeObjectURL = vi.fn()
  // jsdom draws nothing: a picture is ready as soon as it is there.
  Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => {} })
})

const asked = () => api.fetchPage.mock.calls.map((c) => c[1])

describe('the shelf', () => {
  it('asks for nothing while the books are shut to teachers', async () => {
    flags = {}
    open(HOME)
    expect(screen.getByText('coming soon')).toBeTruthy()
    await Promise.resolve()
    expect(api.fetchShelf).not.toHaveBeenCalled()
  })

  it('waits, rather than saying books are coming, until the settings have come', async () => {
    flags = {}
    settingsLoaded = false
    open(HOME)
    expect(screen.getByRole('status')).toHaveTextContent('Opening your books')
    expect(screen.queryByText('coming soon')).toBeNull()
    expect(api.fetchShelf).not.toHaveBeenCalled()
  })

  it('shows grey cards while the books are on their way', async () => {
    let arrive
    api.fetchShelf.mockReturnValue(new Promise((r) => { arrive = r }))
    const { container } = open(HOME)
    expect(container.querySelector('[aria-busy="true"] .tbk-ghost')).toBeTruthy()
    expect(screen.getByRole('status')).toHaveTextContent('Opening your books')
    await act(async () => { arrive({ books: [onShelf(false)], forAdminsOnly: false }) })
    expect(await screen.findByText('Open the book')).toBeTruthy()
    expect(container.querySelector('.tbk-ghost')).toBeNull()
  })

  it('shows an admin the books first, and says so', async () => {
    flags = {}
    account = { ...account, isAdmin: true, userProfile: { role: 'admin' } }
    api.fetchShelf.mockResolvedValue({ books: [onShelf(true)], forAdminsOnly: true })
    open(HOME)
    expect(await screen.findByRole('note')).toHaveTextContent('Only admins see these books for now')
    expect(screen.getByRole('button', { name: /An example book/ })).toBeTruthy()
  })

  it('says books are coming when the server has none', async () => {
    api.fetchShelf.mockResolvedValue({ books: [], forAdminsOnly: false })
    open(HOME)
    expect(await screen.findByText('coming soon')).toBeTruthy()
  })

  it('names the free units, offers the kept place, and opens the book', async () => {
    localStorage.setItem(`zedexams:book-place:${account.currentUser.uid}:made-up`, '17')
    open(HOME)
    expect(await screen.findByText(/Units 1 and 2 are free to read/)).toBeTruthy()
    expect(await screen.findByText('Open page 17')).toBeTruthy()
    fireEvent.click(screen.getByText('Open the book'))
    expect(where).toBe(`${HOME}/made-up`)
  })

  it('says what a book is in its own words when it has them', async () => {
    api.fetchShelf.mockResolvedValue({ books: [{ ...onShelf(false), about: 'A made-up guide for the teacher.' }], forAdminsOnly: false })
    open(HOME)
    expect(await screen.findByText(/A made-up guide for the teacher\. 3 units, 35 pages\./)).toBeTruthy()
    expect(screen.queryByText(/Learner’s Book with answers/)).toBeNull()
  })

  it('can be tried again when it did not load', async () => {
    api.fetchShelf.mockRejectedValueOnce(new Error('offline'))
    open(HOME)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Open the book')).toBeTruthy()
  })
})

describe('the units', () => {
  it('marks the locked ones for a teacher who has not paid', async () => {
    open(`${HOME}/made-up`)
    expect(await screen.findByRole('button', { name: 'Unit 3: Example 3, comes with Pro' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unit 2: Example 2' })).toBeTruthy()
  })

  it('marks nothing for a teacher who has', async () => {
    api.fetchContents.mockResolvedValue(contents(true))
    open(`${HOME}/made-up`)
    expect(await screen.findByRole('button', { name: 'Unit 3: Example 3' })).toBeTruthy()
    expect(screen.queryByText('Pro')).toBeNull()
    expect(screen.queryByText('Free')).toBeNull()
  })
})

describe('reading', () => {
  it('loads the open page and its neighbours, and never one past the lock', async () => {
    open(`${HOME}/made-up/read?page=24`)
    await waitFor(() => expect(asked()).toContain(24))
    await waitFor(() => expect(asked()).toContain(23))
    expect(asked().every((p) => p <= 24)).toBe(true)
    expect(screen.getByText('Unit 2: Example 2')).toBeTruthy()
  })

  it('opens a locked page on the lock, asks for no page, and leads to the payment screen', async () => {
    open(`${HOME}/made-up/read?page=30`)
    expect(await screen.findByRole('heading', { name: 'Unit 3 comes with Pro' })).toBeTruthy()
    expect(document.querySelector('[data-page]')).toBeNull()
    expect(api.fetchPage).not.toHaveBeenCalled()
    expect(paywall.isActive()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /Upgrade to Pro/ }))
    expect(paywall.isActive()).toBe(true)
  })

  it('opens the unit as soon as it is paid for', async () => {
    const view = open(`${HOME}/made-up/read?page=30`)
    await screen.findByRole('heading', { name: 'Unit 3 comes with Pro' })
    api.fetchContents.mockResolvedValue(contents(true))
    account = { ...account, userProfile: { role: 'teacher', teacherPlan: 'pro' } }
    view.rerender(
      <MemoryRouter initialEntries={[`${HOME}/made-up/read?page=30`]}>
        <Where />
        <Routes>
          <Route path={HOME} element={<p />} />
          <Route path={`${HOME}/:bookId`} element={<BookPage />} />
          <Route path={`${HOME}/:bookId/read`} element={<BookReaderPage />} />
          <Route path={`${HOME}/:bookId/find`} element={<BookSearchPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => expect(asked()).toContain(30))
    expect(screen.queryByRole('heading', { name: 'Unit 3 comes with Pro' })).toBeNull()
  })

  it('reads the contents again, once, when the server refuses a page', async () => {
    api.fetchPage.mockRejectedValue(Object.assign(new Error('no'), { status: 403, reason: 'locked' }))
    open(`${HOME}/made-up/read?page=6`)
    await waitFor(() => expect(api.fetchContents).toHaveBeenCalledTimes(2))
    await act(async () => { await new Promise((done) => { setTimeout(done, 50) }) })
    expect(api.fetchContents).toHaveBeenCalledTimes(2)
  })

  it('says a page did not load, and tries it again', async () => {
    api.fetchPage.mockRejectedValue(new Error('offline'))
    open(`${HOME}/made-up/read?page=15`)
    expect((await screen.findAllByText(/Page 15 did not load/, {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    api.fetchPage.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again', hidden: true })[0])
    await waitFor(() => expect(screen.queryByText(/Page 15 did not load/)).toBeNull())
  })

  it('says so when the book is not there', async () => {
    api.fetchContents.mockRejectedValue(Object.assign(new Error('no'), { status: 404 }))
    open(`${HOME}/nothing/read?page=1`)
    expect(await screen.findByText('This book is not open to you yet.')).toBeTruthy()
  })
})

describe('the search', () => {
  it('tells an unpaid teacher which units were looked through', async () => {
    open(`${HOME}/made-up/find?q=nothing`)
    expect(await screen.findByText('No page in Units 1 and 2 has “nothing”. The other units come with Pro.')).toBeTruthy()
  })

  it('opens the page that was found', async () => {
    api.fetchSearch.mockResolvedValue({ total: 1, split: false, units: [], hits: [{ page: 17, unit: 2, heading: [['Example lesson', false]], words: [['An ', false], ['example', true]] }] })
    open(`${HOME}/made-up/find?q=example`)
    expect(await screen.findByText(/1 page has “example”/)).toBeTruthy()
    expect(document.querySelector('mark').textContent).toBe('example')
    fireEvent.click(document.querySelector('.tbk-hit'))
    expect(where).toBe(`${HOME}/made-up/read?page=17`)
  })
})

// ── A made-up workbook ──────────────────────────────────────────────────
const printing = (plan) => {
  const last = plan === 'max' ? 9 : 0
  const one = (paper, n, from, to, cover) => ({
    id: `${paper}-${n}`, n, title: `Unit ${n}`, from, to, sheets: 3, saveAs: `Example ${paper} ${n}.pdf`, open: n <= last, comesWith: n <= last ? null : 'Max',
    cover: cover ? { id: `${paper}-${n}-cover`, saveAs: `Example ${paper} ${n} cover.pdf` } : null,
  })
  const key = (paper) => ({ id: `${paper}-answers`, saveAs: `Example ${paper} answers.pdf`, open: plan === 'max', comesWith: plan === 'max' ? null : 'Max' })
  return [
    { paper: 'a3', folds: 'A4', books: [one('a3', 1, 1, 14, true)], answers: key('a3') },
    { paper: 'a4', folds: 'A5', books: [one('a4', 1, 1, 10, true), one('a4', 2, 11, 20, false)], answers: key('a4') },
  ]
}
const card = { id: 'made-up-work', kind: 'workbook', title: 'An example workbook', short: 'Example Workbook', forWhom: '', term: 1, goesWith: 'made-up', units: [1, 3], papers: ['a3', 'a4'], section: null, canPrint: true, printWith: null }
const early = { ...card, id: 'made-up-early', title: 'An early workbook', short: 'Early Workbook', forWhom: '3 to 4 years', goesWith: null, units: [], section: 'early-childhood' }
const workbook = (plan) => ({
  ...card, pages: 24, numbered: 20, add: 0, edition: 'A4', whole: plan !== 'free', freeTo: plan === 'free' ? 6 : 24, shape: null, middle: false,
  canPrint: plan === 'max', printWith: plan === 'max' ? null : 'Max',
  answers: { has: true, open: plan !== 'free', comesWith: 'Pro' }, parent: { id: 'made-up', title: 'An example book' },
  topics: [{ n: 1, title: '', colour: '' }],
  units: [
    { n: 1, title: 'Example one', topic: 1, from: 1, to: 10, headings: [[1, 'Example work']], inBook: 5 },
    { n: 3, title: 'Example three', topic: 1, from: 11, to: 20, headings: [], inBook: 25 },
    { n: 90, title: 'Notes for the teacher', plain: true, topic: 1, from: 21, to: 24, headings: [], inBook: 0 },
  ],
  prints: printing(plan),
})
const WORK = `${HOME}/made-up-work`
const pdf = () => new Blob(['pdf'], { type: 'application/pdf' })

describe('the workbooks', () => {
  it('stand under their own book on the shelf, the early ones apart', async () => {
    api.fetchShelf.mockResolvedValue({ books: [onShelf(true), card, early], forAdminsOnly: false })
    open(HOME)
    const under = await screen.findByRole('region', { name: 'Workbooks for this book' })
    expect(under).toHaveTextContent('Term 1')
    expect(under).toHaveTextContent('Example Workbook')
    expect(under).toHaveTextContent('Units 1 and 3')
    expect(under).not.toHaveTextContent('Early Workbook')
    expect(screen.getByRole('region', { name: 'Early childhood' })).toHaveTextContent('3 to 4 years')
    fireEvent.click(screen.getByRole('button', { name: 'Open An example workbook' }))
    expect(where).toBe(WORK)
  })

  it('can be shown one grade or class at a time, the early ones by class', async () => {
    const graded = { ...onShelf(true), id: 'grade-9-made-up', title: 'A graded book' }
    const one = (id, className) => ({ ...early, id, className, short: `${className} Workbook`, title: `${className} workbook` })
    api.fetchShelf.mockResolvedValue({ books: [graded, one('e1', 'Class A'), one('e2', 'Class B')], forAdminsOnly: false })
    open(HOME)
    const classes = await screen.findByRole('group', { name: 'Show the books for' })
    expect([...classes.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All', 'Grade 9', 'Class A', 'Class B'])
    expect(screen.getByRole('region', { name: 'Early childhood: Class A' })).toHaveTextContent('Class A Workbook')
    expect(screen.getByRole('region', { name: 'Early childhood: Class B' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Class B' }))
    expect(where).toBe(`${HOME}?class=Class+B`)
    expect(screen.queryByText('A graded book')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Early childhood: Class A' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Class B' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(where).toBe(HOME)
    expect(screen.getByText('A graded book')).toBeTruthy()
  })

  it('show no grade buttons while the shelf has one grade or none', async () => {
    api.fetchShelf.mockResolvedValue({ books: [onShelf(true), card, early], forAdminsOnly: false })
    open(HOME)
    await screen.findByRole('region', { name: 'Workbooks for this book' })
    expect(screen.queryByRole('group', { name: 'Show the books for' })).toBeNull()
  })

  it('are on the page of their book too', async () => {
    api.fetchContents.mockResolvedValue({ ...contents(true), workbooks: [card] })
    open(`${HOME}/made-up`)
    expect(await screen.findByRole('region', { name: 'Workbooks for this book' })).toHaveTextContent('Example Workbook')
  })

  it('tell which book and unit they go with, and open that unit', async () => {
    api.fetchContents.mockResolvedValue(workbook('pro'))
    open(WORK)
    expect(await screen.findByText('It goes with this book')).toBeTruthy()
    expect(screen.getByText(/you read the pages of the A4 print/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Unit 3 in the Learner’s Book' }))
    expect(where).toBe(`${HOME}/made-up/read?page=25`)
  })

  it('let nothing be downloaded before the paper is chosen', async () => {
    api.fetchContents.mockResolvedValue(workbook('max'))
    open(`${WORK}?print=paper`)
    expect(await screen.findByRole('heading', { name: 'Which paper will you print on?' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Download/ })).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('The two books have different pages')
  })

  it.each([['a3', 'A3', 14], ['a4', 'A4', 10]])('%s gives the pages, the cover and the answers of that size only', async (paper, name, to) => {
    api.fetchContents.mockResolvedValue(workbook('max'))
    api.fetchFile.mockImplementation(async () => pdf())
    open(`${WORK}?print=paper`)
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`${name} paper`) }))
    expect(where).toBe(`${WORK}?print=${paper}`)
    const all = screen.getAllByRole('button', { name: /^Download/ })
    expect(all.every((b) => b.getAttribute('aria-label').includes(name))).toBe(true)
    const called = paper === 'a3' ? 'The workbook' : 'Workbook 1'
    for (const words of [`Download: ${called}, ${name}, pages 1 to ${to}`, `Download: the cover of ${called}, ${name}, pages 1 to ${to}`, `Download: the teacher’s copy with the answers, ${name}`]) {
      fireEvent.click(screen.getByRole('button', { name: words }))
      await waitFor(() => expect(screen.queryByRole('button', { name: words })).toBeNull())
    }
    expect(api.fetchFile.mock.calls).toEqual([['made-up-work', `${paper}-1`], ['made-up-work', `${paper}-1-cover`], ['made-up-work', `${paper}-answers`]])
    expect(disk.saveFileHere.mock.calls.map((c) => c[1])).toEqual([`Example ${paper} 1.pdf`, `Example ${paper} 1 cover.pdf`, `Example ${paper} answers.pdf`])
    expect(disk.saveBlob).not.toHaveBeenCalled()
  })

  it.each(['free', 'pro'])('tell a teacher on %s that printing comes with Max, before any paper is chosen', async (plan) => {
    api.fetchContents.mockResolvedValue(workbook(plan))
    open(WORK)
    fireEvent.click(await screen.findByRole('button', { name: /Print it on A3 or A4\s*Max/ }))
    expect(where).toBe(`${WORK}?print=paper`)
    expect(screen.getByRole('heading', { name: 'Printing comes with Max' })).toBeTruthy()
    expect(screen.queryByText('Which paper will you print on?')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Download/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See the Max plan' }))
    expect(where).toBe('/pricing')
    expect(api.fetchFile).not.toHaveBeenCalled()
  })

  it('say where the cards to cut out are, in a workbook that has them at the end', async () => {
    api.fetchContents.mockResolvedValue({ ...workbook('max'), cards: true })
    open(`${WORK}?print=a4`)
    expect(await screen.findByText(/The last page before the back cover has cards to cut out/)).toBeTruthy()
    expect(screen.queryByText(/The middle sheet is for you/)).toBeNull()
  })

  describe('worksheets', () => {
    const SET = `${HOME}/made-up-sheets`
    const set = (plan) => ({
      ...workbook(plan), id: 'made-up-sheets', title: 'Class: Example worksheets', short: 'Class: Worksheets', forWhom: '3 to 4 years', goesWith: null, parent: null, worksheets: 5, pages: 5, numbered: 5,
      freeTo: plan === 'free' ? 3 : 5, whole: plan !== 'free', edition: '', answers: { has: false, open: false, comesWith: 'Pro' },
      units: [
        { n: 1, word: 'Topic', title: 'Example topic', topic: 1, from: 1, to: 2, headings: [[1, 'Draw it'], [2, 'Trace it']] },
        { n: 2, word: 'Topic', title: 'Another topic', topic: 1, from: 3, to: 5, headings: [[3, 'Match it'], [4, 'Count it'], [5, 'Colour it']].slice(0, plan === 'free' ? 1 : 3) },
      ],
      prints: [{ paper: 'a4', folds: null, answers: null, books: [{ id: 'a4-1', n: 1, title: '', from: 1, to: 5, sheets: 5, saveAs: 'Example worksheets.pdf', cover: null, open: plan === 'max', comesWith: plan === 'max' ? null : 'Max' }] }],
      inFile: plan === 'max' ? { kids: [3, 4, 5, 6, 7], pages: 8, root: 9, size: 10, xref: 1 } : null,
    })

    it('stand on the shelf with one button, to choose from', async () => {
      api.fetchShelf.mockResolvedValue({ books: [onShelf(true), early, { ...early, id: 'made-up-sheets', title: 'Class: Example worksheets', short: 'Class: Worksheets', worksheets: 5 }], forAdminsOnly: false })
      open(HOME)
      const shelf = await screen.findByRole('region', { name: 'Early childhood' })
      expect(shelf).toHaveTextContent('5 sheets to choose from, on A4')
      expect(screen.queryByRole('button', { name: /^Print Class: Example worksheets/ })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Choose from Class: Example worksheets, 3 to 4 years' }))
      expect(where).toBe(SET)
    })

    it('are ticked by topic and come as one file with only those pages, and no paper is asked about', async () => {
      api.fetchContents.mockResolvedValue(set('max'))
      const whole = Object.assign(pdf(), { arrayBuffer: async () => new TextEncoder().encode('the whole pdf').buffer })
      api.fetchFile.mockResolvedValue(whole)
      open(SET)
      expect(await screen.findByRole('heading', { name: 'Another topic' })).toBeTruthy()
      expect(screen.queryByText(/A3/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Tick all: Another topic' }))
      fireEvent.click(screen.getByRole('checkbox', { name: 'Print sheet 1: Draw it' }))
      fireEvent.click(screen.getByRole('checkbox', { name: 'Print sheet 4: Count it' }))
      fireEvent.click(screen.getByRole('button', { name: 'Download' }))
      await screen.findByText('Saved on your device.')
      expect(api.fetchFile.mock.calls).toEqual([['made-up-sheets', 'a4-1']])
      const [blob, name] = disk.saveFileHere.mock.calls[0]
      expect(name).toBe('Example worksheets, 3 sheets.pdf')
      expect(blob.type).toBe('application/pdf')
      expect(blob.size).toBeGreaterThan(whole.size)
      expect(disk.saveBlob).not.toHaveBeenCalled()
    })

    it.each(['free', 'pro'])('can be looked at but not printed on %s', async (plan) => {
      api.fetchContents.mockResolvedValue(set(plan))
      open(SET)
      expect(await screen.findByRole('note')).toHaveTextContent('Printing comes with Max')
      expect(screen.queryByRole('checkbox')).toBeNull()
      expect(screen.queryByText('Colour it') === null).toBe(plan === 'free')
      fireEvent.click(screen.getByRole('button', { name: 'Look at sheet 3: Match it' }))
      expect(where).toBe(`${SET}/read?page=3`)
    })
  })

  it('an address with a paper in it opens nothing for a teacher who does not print', async () => {
    api.fetchContents.mockResolvedValue(workbook('pro'))
    open(`${WORK}?print=a4`)
    expect(await screen.findByRole('heading', { name: 'Printing comes with Max' })).toBeTruthy()
    expect(screen.queryByText(/Workbook 1/)).toBeNull()
  })

  it('mark printing on the shelf with the plan it comes with', async () => {
    api.fetchShelf.mockResolvedValue({ books: [onShelf(true), { ...card, canPrint: false, printWith: 'Max' }], forAdminsOnly: false })
    open(HOME)
    expect(await screen.findByRole('button', { name: 'Print An example workbook, comes with Max' })).toBeTruthy()
  })

  it('a file that does not come says so and can be tried again; a refused one reads the plan again', async () => {
    api.fetchContents.mockResolvedValue(workbook('max'))
    api.fetchFile.mockRejectedValueOnce(new Error('offline'))
    open(`${WORK}?print=a4`)
    fireEvent.click(await screen.findByRole('button', { name: 'Download: Workbook 1, A4, pages 1 to 10' }))
    expect(await screen.findByText(/That file did not come/)).toBeTruthy()
    expect(disk.saveFileHere).not.toHaveBeenCalled()
    const reads = api.fetchContents.mock.calls.length
    api.fetchFile.mockRejectedValueOnce(Object.assign(new Error('no'), { reason: 'locked' }))
    fireEvent.click(screen.getByText('Try again'))
    await waitFor(() => expect(api.fetchContents.mock.calls.length).toBe(reads + 1))
  })

  // 22 is a page of the notes at the end: the button used to go back there and show nothing else.
  it.each([null, 5, 22])('open on the front cover with the answers off, when the kept page is %s', async (kept) => {
    if (kept) localStorage.setItem(`zedexams:book-place:${account.currentUser.uid}:made-up-work`, String(kept))
    api.fetchContents.mockResolvedValue(workbook('pro'))
    open(WORK)
    // The picture of the cover, and the button.
    const ways = await screen.findAllByRole('button', { name: 'Open the workbook' })
    expect(ways).toHaveLength(2)
    fireEvent.click(ways[1])
    expect(where).toBe(`${WORK}/read?page=0`)
    await waitFor(() => expect(api.fetchCover).toHaveBeenCalled())
    expect(document.querySelector('.tbk-sheet.is-on [data-page]').dataset.page).toBe('0')
    expect(screen.getByRole('button', { name: 'Learner’s page' }).getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(asked()).toEqual(expect.arrayContaining([1, 2])))
    expect(asked()).not.toContain(0)
    expect(asked()).not.toContain(22)
    expect(api.fetchPage.mock.calls.every((c) => !c[3])).toBe(true)
  })

  it('are gone on with from the shelf too, beside the book, newest first', async () => {
    const uid = account.currentUser.uid
    writePlace(uid, 'made-up', 17)
    writePlace(uid, 'made-up-work', 12)
    api.fetchShelf.mockResolvedValue({ books: [onShelf(true), card], forAdminsOnly: false })
    api.fetchContents.mockImplementation(async (id) => (id === 'made-up-work' ? workbook('pro') : contents(true)))
    open(HOME)
    expect(await screen.findByText('Open page 12')).toBeTruthy()
    expect(await screen.findByText('Open page 17')).toBeTruthy()
    const cards = [...document.querySelectorAll('.tbk-continue')]
    expect(cards.map((c) => c.classList.contains('is-small'))).toEqual([false, true])
    expect(cards[0]).toHaveTextContent('Continue reading')
    fireEvent.click(cards[1])
    expect(where).toBe(`${HOME}/made-up/read?page=17`)
  })

  it('offer the kept page beside it, and looking at the cover does not lose it', async () => {
    const key = `zedexams:book-place:${account.currentUser.uid}:made-up-work`
    localStorage.setItem(key, '12')
    api.fetchContents.mockResolvedValue(workbook('pro'))
    const first = open(`${WORK}/read`)
    await waitFor(() => expect(api.fetchCover).toHaveBeenCalled())
    expect(localStorage.getItem(key)).toBe('12')
    first.unmount()
    open(WORK)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue on page 12' }))
    expect(where).toBe(`${WORK}/read?page=12`)
  })

  it('open one unit on that unit, and start again with the answers off', async () => {
    api.fetchContents.mockResolvedValue(workbook('pro'))
    const first = open(`${WORK}/read?page=12`)
    fireEvent.click(await screen.findByRole('button', { name: 'With answers' }))
    await waitFor(() => expect(api.fetchPage.mock.calls.some((c) => c[3] === true)).toBe(true))
    first.unmount()
    api.fetchPage.mockClear()
    open(WORK)
    fireEvent.click(await screen.findByRole('button', { name: 'Open Unit 3: Example three' }))
    expect(where).toBe(`${WORK}/read?page=11`)
    await waitFor(() => expect(asked()).toContain(11))
    expect(api.fetchPage.mock.calls.every((c) => !c[3])).toBe(true)
  })

  it('say that a page is loading, in the notes too', async () => {
    api.fetchContents.mockResolvedValue(workbook('pro'))
    api.fetchPage.mockImplementation(() => new Promise(() => {}))
    open(`${WORK}/read?page=22`)
    await waitFor(() => expect(document.querySelector('.tbk-sheet.is-on .tbk-wait')).toHaveTextContent(/Loading…\s*Notes for the teacher/))
  })

  it('show the same page with the answers, and back', async () => {
    api.fetchContents.mockResolvedValue(workbook('pro'))
    open(`${WORK}/read?page=12`)
    await waitFor(() => expect(asked()).toContain(12))
    expect(api.fetchPage.mock.calls.every((c) => !c[3])).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: 'With answers' }))
    await waitFor(() => expect(api.fetchPage.mock.calls.some((c) => c[1] === 12 && c[3] === true)).toBe(true))
    expect(where).toBe(`${WORK}/read?page=12`)
    fireEvent.click(screen.getByRole('button', { name: 'Learner’s page' }))
    await waitFor(() => expect(api.fetchPage.mock.calls.at(-1)[3]).toBe(false))
  })

  it('keep the answers, and every page after the sample, from a teacher who has not paid', async () => {
    const seen = vi.fn()
    const off = paywall.subscribe((s) => seen(s?.reason))
    api.fetchContents.mockResolvedValue(workbook('free'))
    open(`${WORK}/read?page=6`)
    await waitFor(() => expect(asked()).toContain(6))
    fireEvent.click(await screen.findByRole('button', { name: 'With answers' }))
    expect(seen).toHaveBeenLastCalledWith('book-locked')
    off()
    expect(api.fetchPage.mock.calls.every((c) => c[1] <= 6 && !c[3])).toBe(true)
    expect(await screen.findByRole('heading', { name: 'The rest of the workbook comes with Pro' })).toBeTruthy()
  })
})
