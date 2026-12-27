/**
 * ZedExams' own books, on the teacher's side. Pinned here:
 *   • the shelf asks the server for nothing while the books are shut to
 *     teachers, and says what the page gave it to say; an admin sees them first;
 *   • a locked unit is marked, opens on the lock, and its pages are never asked
 *     for; the lock's button goes to the payment screen;
 *   • when the server refuses a page after all, the contents are read again;
 *   • a page that did not load says so and can be tried again;
 *   • the search tells an unpaid teacher what it looked through.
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
vi.mock('../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: flags }, live: true }) }))
vi.mock('../../shared/components/SeoHelmet', () => ({ default: () => null }))
const api = vi.hoisted(() => ({ fetchShelf: vi.fn(), fetchContents: vi.fn(), fetchPage: vi.fn(), fetchSearch: vi.fn(), fetchSmallPicture: vi.fn() }))
vi.mock('./services/bookApi', () => api)

import { paywall } from '../../engines/payment-engine/paywall'
import { BooksShelf } from './index'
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
  localStorage.clear()
  localStorage.setItem('zedexams:book-hint', '1')
  paywall.hide()
  Object.values(api).forEach((fn) => fn.mockReset())
  api.fetchShelf.mockResolvedValue({ books: [onShelf(false)], forAdminsOnly: false })
  api.fetchContents.mockResolvedValue(contents(false))
  api.fetchPage.mockImplementation(async (_book, page) => new Blob([`page ${page}`], { type: 'image/webp' }))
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
