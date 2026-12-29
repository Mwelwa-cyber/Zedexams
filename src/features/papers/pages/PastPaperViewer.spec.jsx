/**
 * Behaviour tests for PastPaperViewer.jsx — the past-paper viewer page.
 *
 * Previously untested. These cover the load state machine and — most
 * importantly — the publish/visibility gate, the file's highest-risk logic:
 * an unpublished paper must only be viewable by an admin, and a non-admin
 * hitting one must get the not-found screen with no paper content leaked.
 *   - loading skeletons,
 *   - "Paper not found" for a missing paper,
 *   - the gate: unpublished ⇒ not-found for a learner, but viewable by an admin,
 *   - a published paper renders for a normal learner.
 *
 * The whole pastPapers service (firebase-backed) is mocked, and the preview
 * viewers are lazy + skipped for an asset-less paper, so only the page shell
 * is exercised.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { resolvePaperUrl } from '../../../utils/pastPapers'

// jsdom ships neither observer; the image page list wires an
// IntersectionObserver (visible-page tracking) on mount.
if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  }
}

vi.mock('../../../firebase/config', () => ({
  default: {}, auth: {}, db: {}, storage: {},
  whenAppCheckReady: vi.fn().mockResolvedValue({ initialized: true }),
}))

const mockGetPaper = vi.fn()
const mockSiblings = vi.fn(async () => [])
const mockArchive = vi.fn(async () => [])
vi.mock('../../../utils/pastPapers', () => ({
  getPaper: (...a) => mockGetPaper(...a),
  listMyPaperAttempts: vi.fn().mockResolvedValue([]),
  listPublishedPapers: (...a) => mockSiblings(...a),
  loadPublishedPapers: (...a) => mockArchive(...a),
  resolvePaperUrl: vi.fn().mockResolvedValue(''),
}))

// The one read of the linked quiz document (services/paperQuizCheck.js).
// Default: a published quiz this visitor can open.
const mockCheckPaperQuiz = vi.fn()
vi.mock('../services/paperQuizCheck', () => ({
  checkPaperQuiz: (...a) => mockCheckPaperQuiz(...a),
}))
const mockLoadQuiz = vi.fn()
vi.mock('../../../utils/pastPaperQuiz', () => ({
  QUIZ_LOAD: { OK: 'ok', FAILED: 'failed', UNAVAILABLE: 'unavailable' },
  loadPublicQuiz: (...a) => mockLoadQuiz(...a),
}))
const READABLE_QUIZ = { outcome: 'ok', isPublished: true, questionCount: 50 }

let mockAuth = { currentUser: { uid: 'learner-1' }, isAdmin: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
vi.mock('../../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver: false }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ paperId: 'paper-1' }) }
})

vi.mock('../../../shared/components/PdfPageStream', () => ({
  default: ({ reportTo }) => <p>{`report ${reportTo}`}</p>,
}))

import PastPaperViewer from './PastPaperViewer'

function publishedPaper(overrides = {}) {
  return {
    id: 'paper-1', title: 'Grade 7 Maths 2019', subject: 'Mathematics',
    grade: 7, year: 2019, examBoard: 'ECZ', status: 'published',
    // A published paper carries its source: the Firestore rules refuse a
    // learner read of one that does not, so a fixture without it is a paper
    // this component would never be handed.
    source: 'ecz', isOfficial: true, sourceConfidence: 'explicit',
    ...overrides,
  }
}

// "The paper's header rendered". Probed on the h1 rather than on a phrase in
// the subtitle: it used to be /Past Paper/, from the line the source badge
// replaced, and a probe tied to prose breaks every time the prose is edited.
const HEADER = { level: 1, name: /Grade 7/ }
const findHeader = () => screen.findByRole('heading', HEADER)
const queryHeader = () => screen.queryByRole('heading', HEADER)

function renderViewer() {
  return render(<MemoryRouter><PastPaperViewer /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockAuth = { currentUser: { uid: 'learner-1' }, isAdmin: false }
  mockCheckPaperQuiz.mockResolvedValue(READABLE_QUIZ)
})

describe('PastPaperViewer — load states', () => {
  it('shows loading skeletons before the paper resolves', () => {
    mockGetPaper.mockReturnValue(new Promise(() => {}))
    renderViewer()
    expect(screen.queryByText('Paper not found')).not.toBeInTheDocument()
    expect(queryHeader()).not.toBeInTheDocument()
  })

  it('shows "Paper not found" when the paper is missing', async () => {
    mockGetPaper.mockResolvedValue(null)
    const { container } = renderViewer()
    expect(await screen.findByText('Paper not found')).toBeInTheDocument()
    // On the papers palette, like the paper itself (2026-12-20).
    expect(container.querySelector('.papers-proto.zs-paper')).not.toBeNull()
  })

  // A failed READ (permission-denied from an App Check race, offline, a
  // Firestore blip) is not the same fact as the paper genuinely not
  // existing, and must not be reported with the same "moved or unpublished"
  // copy — see PastPaperViewer.jsx's load effect for the full account.
  it('shows a distinct, retriable message when the read itself fails', async () => {
    mockGetPaper.mockRejectedValue(new Error('permission-denied'))
    const { container } = renderViewer()
    expect(await screen.findByText("Couldn't load this paper")).toBeInTheDocument()
    expect(screen.queryByText('Paper not found')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(container.querySelector('.papers-proto.zs-paper')).not.toBeNull()
  })

  it('a refused read of a paper that is not on the list says so, and offers another', async () => {
    mockGetPaper.mockRejectedValue(Object.assign(new Error('no'), { code: 'permission-denied' }))
    mockArchive.mockResolvedValue([{ id: 'm25', grade: 7, year: 2025, subject: 'mathematics', quizId: 'q' }])
    renderViewer()
    expect(await screen.findByText('Paper not found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'See all past papers' })).toHaveClass('lhx-btn-primary')
    expect(screen.getByRole('link', { name: 'Practise Grade 7 Mathematics 2025' })).toHaveAttribute('href', '/papers/m25/quiz')
    mockArchive.mockResolvedValue([])
  })

  it('retries the read when "Try again" is pressed', async () => {
    mockGetPaper.mockRejectedValueOnce(new Error('permission-denied'))
    mockGetPaper.mockResolvedValueOnce(publishedPaper())
    renderViewer()
    const retry = await screen.findByRole('button', { name: 'Try again' })
    retry.click()
    expect(await findHeader()).toBeInTheDocument()
    expect(mockGetPaper).toHaveBeenCalledTimes(2)
  })
})

describe('PastPaperViewer — a visitor', () => {
  const PDF = { assets: [{ role: 'paper', path: 'p.pdf', contentType: 'application/pdf' }], quizId: 'q' }
  beforeEach(() => {
    window.localStorage.clear()
    mockAuth = { currentUser: null, isAdmin: false }
    mockGetPaper.mockResolvedValue(publishedPaper(PDF))
  })

  it('is not offered Save offline, and both ways in come back to this paper', async () => {
    renderViewer()
    await findHeader()
    expect(screen.queryByRole('button', { name: /Save offline/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?next=%2Fpapers%2Fpaper-1')
    expect(screen.getByRole('link', { name: 'Create free account' })).toHaveAttribute('href', '/register?next=%2Fpapers%2Fpaper-1')
  })

  it('finds the practice they left on this phone', async () => {
    window.localStorage.setItem('zedexams:anonId', 'anon-1')
    window.localStorage.setItem('zedexams:paperQuizRun:paper-1:anon-1:practice', JSON.stringify({ mode: 'practice', answers: { q1: 0 }, savedAtMs: 1 }))
    renderViewer()
    await findHeader()
    await screen.findAllByText('Carry on quiz')
    expect(document.querySelector('a[href="/papers/paper-1/quiz?mode=practice"]')).not.toBeNull()
  })

  it('shares the site’s own address, and copies nothing when they close the share window', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }))
    const writeText = vi.fn()
    Object.assign(navigator, { share, clipboard: { writeText } })
    renderViewer()
    await findHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0][0].url).toBe(`${window.location.origin}/papers/paper-1`)
    await Promise.resolve()
    expect(writeText).not.toHaveBeenCalled()
    delete navigator.share
  })
})

describe('PastPaperViewer — PDF preview resolve failure', () => {
  // The doc-level read can succeed (paper metadata, title, panels all
  // render) while the SEPARATE getDownloadURL() call for the PDF preview
  // fails — a real production case: Storage App Check enforcement can
  // reject that call on the same deferred-attestation race as the doc
  // read, and before this fix the preview area got stuck forever on
  // "Preparing your paper…" with no way out.
  function pdfPaper(overrides = {}) {
    return publishedPaper({ pdfPath: 'papers/paper-1/paper.pdf', ...overrides })
  }

  it('shows a retriable message instead of an endless "Preparing your paper…"', async () => {
    mockGetPaper.mockResolvedValue(pdfPaper())
    vi.mocked(resolvePaperUrl).mockRejectedValue(new Error('storage/unauthorized'))
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect(await screen.findByText("Couldn't load this paper")).toBeInTheDocument()
    expect(screen.queryByText('Preparing your paper…')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('says the paper is not saved when there is no internet, and opens it when the internet is back', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    mockGetPaper.mockResolvedValue(pdfPaper())
    vi.mocked(resolvePaperUrl).mockClear()
    vi.mocked(resolvePaperUrl).mockResolvedValue('https://cdn.test/paper.pdf')
    renderViewer()
    expect(await screen.findByText('This paper is not saved on this phone')).toBeInTheDocument()
    expect(resolvePaperUrl).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    // The page starts listening for "online" just after it draws the message, so
    // an event fired at once can come too early and be missed. Fire until heard.
    await waitFor(() => {
      fireEvent(window, new Event('online'))
      expect(screen.queryByText('This paper is not saved on this phone')).toBeNull()
    })
    expect(resolvePaperUrl).toHaveBeenCalled()
    online.mockRestore()
  })

  it('retries the resolve when "Try again" is pressed and recovers', async () => {
    mockGetPaper.mockResolvedValue(pdfPaper())
    vi.mocked(resolvePaperUrl).mockRejectedValueOnce(new Error('storage/unauthorized'))
    vi.mocked(resolvePaperUrl).mockResolvedValueOnce('https://cdn.test/paper.pdf')
    renderViewer()
    const retry = await screen.findByRole('button', { name: 'Try again' })
    retry.click()
    expect((await screen.findAllByRole('button', { name: /Save offline/ })).length).toBeGreaterThan(0)
    expect(screen.queryByText("Couldn't load this paper")).not.toBeInTheDocument()
  })
})

describe('PastPaperViewer — publish/visibility gate', () => {
  it('hides an unpublished paper from a non-admin (not-found, no leak)', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ status: 'draft' }))
    renderViewer()
    expect(await screen.findByText('Paper not found')).toBeInTheDocument()
    // None of the paper's metadata renders on the gate screen.
    expect(queryHeader()).not.toBeInTheDocument()
  })

  it('lets an admin preview an unpublished paper', async () => {
    mockAuth = { currentUser: { uid: 'admin-1' }, isAdmin: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ status: 'draft' }))
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect(screen.queryByText('Paper not found')).not.toBeInTheDocument()
  })

  it('renders a published paper for a normal learner', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper())
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect(screen.queryByText('Paper not found')).not.toBeInTheDocument()
  })
})

describe('PastPaperViewer — optional quiz (quizStatus)', () => {
  // Every case here asks the same question from a different angle: can the
  // learner reach a quiz that isn't there? The paper itself must always be
  // fully visible — publishing without a quiz gates the quiz, not the paper.
  function quizLinks() {
    return screen.queryAllByRole('link', { name: /quiz/i })
      .filter((el) => el.getAttribute('href')?.endsWith('/quiz'))
  }

  it('offers the quiz when one is attached', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect((await screen.findAllByText('Quiz available')).length).toBeGreaterThan(0)
    expect(quizLinks().length).toBeGreaterThan(0)
    expect(mockCheckPaperQuiz).toHaveBeenCalledWith('q1')
  })

  it('shows "Quiz coming soon" and no quiz link when the quiz is pending', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ quizStatus: 'pending', quizId: null }))
    renderViewer()
    // The paper is live and readable — only the quiz launcher is withheld.
    expect(await findHeader()).toBeInTheDocument()
    expect(screen.getAllByText(/Quiz coming soon/i).length).toBeGreaterThan(0)
    expect(screen.queryByText('Quiz available')).not.toBeInTheDocument()
    expect(quizLinks()).toHaveLength(0)
    // Nothing to check: a pending paper's quiz is never read.
    expect(mockCheckPaperQuiz).not.toHaveBeenCalled()
  })

  it('never links to the draft quiz a pending paper is still carrying', async () => {
    // The Studio parks its authoring quiz on the paper. If the viewer read the
    // raw id, "Start Quiz" would open a quiz with no questions in it.
    mockGetPaper.mockResolvedValue(publishedPaper({
      quizStatus: 'pending', quizId: 'draft-q', pendingQuizId: 'draft-q',
    }))
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect(screen.getAllByText(/Quiz coming soon/i).length).toBeGreaterThan(0)
    expect(quizLinks()).toHaveLength(0)
  })

  it('still offers the quiz on a paper published before quizStatus existed', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'legacy-q' }))
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect((await screen.findAllByText('Quiz available')).length).toBeGreaterThan(0)
    expect(quizLinks().length).toBeGreaterThan(0)
  })

  it('shows "Quiz coming soon" on an old paper that never had a quiz', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper())
    renderViewer()
    expect(await findHeader()).toBeInTheDocument()
    expect(screen.getAllByText(/Quiz coming soon/i).length).toBeGreaterThan(0)
    expect(quizLinks()).toHaveLength(0)
  })
})

describe('PastPaperViewer — a teacher reads the paper without the quiz (2026-12-26)', () => {
  const quizLinks = () => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    .filter((h) => /\/quiz|\/practice/.test(h || ''))

  it('has the paper, its tools and its facts, and no quiz, timed practice or progress', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isAdmin: false, isTeacher: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached', assets: [{ path: 'papers/paper-1/page-1.jpg', contentType: 'image/jpeg' }] }))
    renderViewer()
    await findHeader()
    await waitFor(() => expect(mockCheckPaperQuiz).toHaveBeenCalled())
    await act(async () => {})
    expect(quizLinks()).toEqual([])
    expect(document.body.textContent).not.toMatch(/quiz|timed practice|your progress/i)
    expect(screen.getAllByText('Paper information').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Full screen/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save offline/ })).toBeInTheDocument()
  })

  it('says nothing about a quiz on a paper that has none either', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isAdmin: false, isTeacher: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizStatus: 'pending' }))
    renderViewer()
    await findHeader()
    expect(document.body.textContent).not.toMatch(/quiz/i)
  })

  it('offers a teacher another paper to open, not its quiz, when this one is gone', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isAdmin: false, isTeacher: true }
    mockGetPaper.mockResolvedValue(null)
    mockArchive.mockResolvedValueOnce([{ id: 'p9', grade: 7, subject: 'mathematics', year: 2025, quizId: 'q9' }])
    renderViewer()
    expect(await screen.findByRole('link', { name: /^Open Grade 7 .* 2025$/ })).toHaveAttribute('href', '/papers/p9')
  })

  it('has the marking key in the quiz\'s place, with the answers and no explanations yet', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isAdmin: false, isTeacher: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    const q = (id, order, over) => ({ id, order, text: `Question words ${order}`, options: ['Book', 'Cup', 'Needle', 'Ruler'], correctAnswer: 2, ...over })
    mockLoadQuiz.mockResolvedValue({ outcome: 'ok', questions: [
      q('a', 1, { why: 'Its tip has the smallest area.', explanationStatus: 'approved' }),
      q('b', 2, { explanation: 'A saved note.' }),
      q('c', 3, { correctAnswer: null }),
    ] })
    renderViewer()
    await findHeader()
    expect(mockLoadQuiz).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'Marking key' }))
    const rows = await screen.findAllByRole('listitem')
    expect(mockLoadQuiz).toHaveBeenCalledWith('q1')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent(/C Needle$/)
    expect(rows[1]).toHaveTextContent(/C Needle$/)
    expect(document.body.textContent).not.toMatch(/smallest area|A saved note/)
    expect(rows[2]).toHaveTextContent('No answer recorded yet')
  })

  it('says when the key cannot be loaded, and tries again', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isAdmin: false, isTeacher: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    mockLoadQuiz.mockResolvedValue({ outcome: 'failed', questions: [] })
    renderViewer()
    await findHeader()
    fireEvent.click(screen.getByRole('tab', { name: 'Marking key' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(mockLoadQuiz).toHaveBeenCalledTimes(2))
  })

  it.each([['a learner', { uid: 'l1' }], ['a visitor', null]])('never shows %s the marking key', async (_, currentUser) => {
    mockAuth = { currentUser, isAdmin: false, isTeacher: false }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    await findHeader()
    await act(async () => {})
    expect(screen.queryByText(/marking key/i)).toBeNull()
    expect(mockLoadQuiz).not.toHaveBeenCalled()
  })

  it('leaves an admin, who is a teacher too, the quiz to check', async () => {
    mockAuth = { currentUser: { uid: 'a1' }, isAdmin: true, isTeacher: true }
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    await findHeader()
    await waitFor(() => expect(quizLinks().some((h) => h.endsWith('/quiz'))).toBe(true))
    expect(screen.getAllByText('Your progress').length).toBeGreaterThan(0)
  })
})

describe('PastPaperViewer — a switched-off quiz is shown honestly (2026-12-20)', () => {
  // Grade 7 Social Studies 2018: the paper is attached to a quiz that is
  // switched off (its document cannot be read). The page used to say "Quiz
  // Available", "Questions —" and offer three start buttons, all leading to
  // "Quiz not available".
  function quizLinks() {
    return screen.queryAllByRole('link')
      .filter((el) => el.getAttribute('href')?.endsWith('/quiz'))
  }

  it('says the quiz is not available and offers no way in when it cannot be read', async () => {
    mockCheckPaperQuiz.mockResolvedValue({ outcome: 'unavailable' })
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q-off', quizStatus: 'attached' }))
    renderViewer()
    expect((await screen.findAllByText('Quiz not available yet')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Quiz available')).not.toBeInTheDocument()
    expect(screen.queryByText('Questions')).not.toBeInTheDocument()
    expect(quizLinks()).toHaveLength(0)
  })

  it('offers no way in for an unpublished quiz, even to an admin who can read it', async () => {
    mockAuth = { currentUser: { uid: 'admin-1' }, isAdmin: true }
    mockCheckPaperQuiz.mockResolvedValue({ outcome: 'ok', isPublished: false, questionCount: 50 })
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q-draft', quizStatus: 'attached' }))
    renderViewer()
    expect((await screen.findAllByText('Quiz not available yet')).length).toBeGreaterThan(0)
    expect(quizLinks()).toHaveLength(0)
  })

  it('shows no start button while the quiz is still being checked', async () => {
    mockCheckPaperQuiz.mockReturnValue(new Promise(() => {}))
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    expect((await screen.findAllByText('Checking the quiz…')).length).toBeGreaterThan(0)
    expect(quizLinks()).toHaveLength(0)
  })

  it('says it could not check, and checks again on "Try again"', async () => {
    mockCheckPaperQuiz.mockResolvedValueOnce({ outcome: 'failed' })
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    expect((await screen.findAllByText("Couldn't check the quiz")).length).toBeGreaterThan(0)
    expect(quizLinks()).toHaveLength(0)
    screen.getAllByRole('button', { name: 'Try again' })[0].click()
    expect((await screen.findAllByText('Quiz available')).length).toBeGreaterThan(0)
    expect(mockCheckPaperQuiz).toHaveBeenCalledTimes(2)
  })
})

describe('PastPaperViewer — one way into the quiz', () => {
  it('has no Quiz pill in the top bar and no floating Take Quiz button', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached' }))
    renderViewer()
    expect((await screen.findAllByText('Quiz available')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /^Quiz$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Take the quiz/i })).not.toBeInTheDocument()
    // Every start button says the same thing. jsdom renders both the phone
    // card and the desktop rail (CSS hides one); each holds exactly one.
    const starts = screen.getAllByRole('link', { name: /Start quiz/ })
    expect(starts).toHaveLength(2)
    expect(starts.every((a) => a.getAttribute('href') === '/papers/paper-1/quiz')).toBe(true)
  })

  it('puts the phone quiz card above the paper, not below it', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ quizId: 'q1', quizStatus: 'attached', markSchemePath: 'papers/a/marks.pdf' }))
    renderViewer()
    await screen.findAllByText('Quiz available')
    const firstStart = screen.getAllByRole('link', { name: /Start quiz/ })[0]
    const tab = screen.getByRole('tab', { name: /Question Paper/ })
    // DOCUMENT_POSITION_FOLLOWING: the tab comes after the start button.
    expect(firstStart.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('PastPaperViewer — a tidy page with one way out (2026-12-24)', () => {
  it('has the shared back button and home, and no breadcrumb copies of it', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper())
    renderViewer()
    await findHeader()
    expect(screen.getByRole('button', { name: 'Back to Papers' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument()
  })

  it('shows each tool once, and no Answers tab until there are answers', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({ pdfPath: 'papers/a/p.pdf' }))
    renderViewer()
    await findHeader()
    expect(screen.getAllByRole('button', { name: /Save offline/ })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /Full screen/ })).toHaveLength(1)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('asks before showing the answers', async () => {
    window.localStorage.clear()
    mockGetPaper.mockResolvedValue(publishedPaper({ markSchemePath: 'papers/a/marks.pdf' }))
    renderViewer()
    await findHeader()
    fireEvent.click(screen.getByRole('tab', { name: 'Answers' }))
    expect(screen.getByRole('dialog', { name: 'Show the answers?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep trying first' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Question Paper' })).toHaveAttribute('aria-selected', 'true')
  })

  it('a paper with no quiz offers the newest one in the subject that has a quiz', async () => {
    const row = (id, year, more) => ({ id, year, grade: 7, subject: 'Mathematics', source: 'ecz', ...more })
    mockArchive.mockResolvedValue([
      row('old', 2020, { quizId: 'a', quizStatus: 'attached' }),
      row('best', 2024, { quizId: 'b', quizStatus: 'attached' }),
      row('newer-no-quiz', 2025, { quizStatus: 'pending' }),
      row('other-grade', 2025, { quizId: 'c', quizStatus: 'attached', grade: 12 }),
    ])
    mockGetPaper.mockResolvedValue(publishedPaper({ quizStatus: 'pending', quizId: null }))
    renderViewer()
    const links = await screen.findAllByRole('link', { name: /^Practise .* 2024 instead$/ })
    expect(links[0]).toHaveAttribute('href', '/papers/best/quiz')
    mockArchive.mockResolvedValue([])
  })

  it('goes to the next subject in place of this one, so Back still leaves', async () => {
    mockSiblings.mockResolvedValue([
      { id: 'paper-1', grade: 7, year: 2019, subject: 'Mathematics', source: 'ecz' },
      { id: 'p-sci', grade: 7, year: 2019, subject: 'integrated-science', source: 'ecz' },
    ])
    mockGetPaper.mockResolvedValue(publishedPaper())
    renderViewer()
    const nav = await screen.findByRole('navigation', { name: 'Other subjects' })
    expect(nav.querySelectorAll('a').length).toBeGreaterThan(0)
    expect(screen.queryByText('Back to Subjects')).not.toBeInTheDocument()
    mockSiblings.mockResolvedValue([])
  })
})

describe('PastPaperViewer — the paper\'s time, from the shared resolver', () => {
  it('states a recorded time plainly', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({
      subject: 'social-studies', durationMinutes: 60, quizId: 'q1', quizStatus: 'attached',
    }))
    renderViewer()
    await screen.findAllByText('Quiz available')
    expect(screen.getAllByText('60 min').length).toBeGreaterThan(0)
    expect(screen.queryByText(/about 60 min/)).not.toBeInTheDocument()
  })

  it('says "about" for the ECZ length when the paper records none', async () => {
    mockGetPaper.mockResolvedValue(publishedPaper({
      subject: 'social-studies', quizId: 'q1', quizStatus: 'attached',
    }))
    renderViewer()
    await screen.findAllByText('Quiz available')
    expect(screen.getAllByText('about 75 min').length).toBeGreaterThan(0)
  })
})

describe('PastPaperViewer — mobile scrolling / touch behaviour', () => {
  function imagePaper() {
    return publishedPaper({
      assets: [{ path: 'papers/paper-1/page-1.jpg', contentType: 'image/jpeg' }],
    })
  }

  it('renders page images with pan-x pan-y touch-action (a swipe on the paper always scrolls, never freezes)', async () => {
    vi.mocked(resolvePaperUrl).mockResolvedValue('https://cdn.test/page-1.jpg')
    mockGetPaper.mockResolvedValue(imagePaper())
    renderViewer()
    const img = await screen.findByAltText(/Question paper page 1 of 1/)
    // pan-y keeps single-finger vertical scroll down the stack; pan-x lets a
    // swipe that starts ON the page pan a zoomed page across its own strip.
    expect(img.style.touchAction).toBe('pan-x pan-y')
    // Never `none` — that is what would freeze the scroll, and it is the whole
    // reason this assertion exists.
    expect(img.style.touchAction).not.toBe('none')
    // `pinch-zoom` used to be listed here. It is gone deliberately: the stack
    // implements pinch itself (usePinchZoom), because the Capacitor Android
    // WebView ships with the browser's own pinch switched off, so the keyword
    // bought a learner on the phone nothing while still letting a browser that
    // DOES honour it fight our handler for the same two fingers.
    expect(img.style.touchAction).not.toContain('pinch-zoom')
    // A long-press must not start an image drag that swallows the scroll.
    expect(img.style.userSelect).toBe('none')
  })

  it('keeps the "loading page" overlay non-interactive so it cannot swallow touches', async () => {
    vi.mocked(resolvePaperUrl).mockResolvedValue('https://cdn.test/page-1.jpg')
    mockGetPaper.mockResolvedValue(imagePaper())
    renderViewer()
    // In jsdom the <img> onLoad never fires, so the overlay is still shown —
    // exactly the "invisible overlay over rendered content" risk. It must be
    // pointer-events-none so scroll/tap pass straight through to the page.
    const overlay = await screen.findByText(/Loading page 1/)
    expect(overlay.className).toMatch(/pointer-events-none/)
  })

  it('says when a page could not be loaded instead of leaving it out', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(resolvePaperUrl).mockRejectedValueOnce(new Error('offline')).mockResolvedValue('https://cdn.test/page-1.jpg')
    mockGetPaper.mockResolvedValue(imagePaper())
    renderViewer()
    expect(await screen.findByText(/Page failed to load/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByAltText(/Question paper page 1 of 1/)).toBeInTheDocument()
  })
})

describe('PastPaperViewer — a PDF paper that will not open', () => {
  beforeEach(() => {
    resolvePaperUrl.mockResolvedValue('https://files.test/a.pdf')
    mockGetPaper.mockResolvedValue(publishedPaper({ pdfPath: 'papers/a.pdf' }))
  })

  it('can be reported by a learner', async () => {
    renderViewer()
    expect(await screen.findByText('report /settings/help?report=1')).toBeInTheDocument()
  })

  it('does not send a teacher to a form their Settings does not have', async () => {
    mockAuth = { currentUser: { uid: 't1' }, isTeacher: true, isAdmin: false }
    renderViewer()
    expect(await screen.findByText('report null')).toBeInTheDocument()
  })
})
