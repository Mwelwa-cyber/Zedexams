/**
 * Behaviour tests for PastPaperStudio.jsx — the /admin/papers wizard.
 *
 * Scope: the publish write, now that the Quiz step is optional. This is the
 * one place in the feature where getting it wrong is expensive and silent —
 * the fields written here are what every learner surface reads to decide
 * whether to show a "Start Quiz" button.
 *
 * Three things are pinned:
 *   - publishing with the Quiz step skipped writes quizStatus 'pending' and
 *     quizId null (never the id of the empty quiz the Studio was authoring);
 *   - publishing with a real quiz writes quizId + quizStatus 'attached'
 *     together in ONE update, not two;
 *   - a quiz with no questions is never attached, whichever route reached
 *     step 4.
 *
 * Firestore, Storage and the import callable are mocked; the wizard is driven
 * through the `?step=` deep link the admin list uses.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

// The Upload step renders the asset previews, and the PDF preview constructs a
// ResizeObserver, which jsdom does not implement. Without this the removal
// tests below take the whole FILE red on an unhandled exception even when
// every assertion passes.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// getAppCheckClientState is what describeUploadError consults to tell an
// attestation refusal from a rules denial (both arrive as
// `storage/unauthorized`). Attested + initialised here, so these tests keep
// exercising the permissions wording.
vi.mock('../../../firebase/config', () => ({
  default: {},
  auth: {},
  db: {},
  storage: {},
  getAppCheckClientState: () => ({
    native: false,
    recaptchaKeyConfigured: true,
    initialized: true,
  }),
}))
// One mock per callable name, so a test can reach the one the Studio holds.
const mockCallables = vi.hoisted(() => ({}))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_fns, name) => (mockCallables[name] ??= vi.fn().mockResolvedValue({ data: {} })),
}))

// The linked quiz exists and holds `quizQuestionCount` questions.
let quizQuestionCount = 0
let quizExists = true
// How many of them came in from an import with no answer.
let quizUnanswered = 0
vi.mock('firebase/firestore', () => ({
  collection: (...path) => ({ path }),
  doc: (...path) => ({ path, id: 'generated-quiz-id' }),
  getDoc: vi.fn(async () => ({ exists: () => quizExists })),
  getDocs: vi.fn(async () => ({
    size: quizQuestionCount,
    docs: Array.from({ length: quizQuestionCount }, (_, i) => ({
      data: () => ({ type: 'mcq', correctAnswer: 0, answerKnown: i >= quizUnanswered }),
    })),
  })),
  query: (ref) => ref,
  deleteField: () => 'DELETE_FIELD',
  serverTimestamp: () => 'ts',
  setDoc: vi.fn(async () => {}),
}))

const mockUpdatePaper = vi.fn(async () => {})
const mockGetPaper = vi.fn()
const mockUploadAsset = vi.fn()
const mockCreatePaper = vi.fn(async () => 'new-paper')
const mockDeletePdf = vi.fn(async () => {})
// The duplicate probe: null means "no other paper holds this key".
const mockFindPaperByKey = vi.fn(async () => null)
vi.mock('../../../utils/pastPapers', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    createPaper: (...a) => mockCreatePaper(...a),
    getPaper: (...a) => mockGetPaper(...a),
    updatePaper: (...a) => mockUpdatePaper(...a),
    deletePaper: vi.fn(),
    // Must resolve: handleRemoveAsset calls `deletePaperPdf(path).catch(…)`,
    // so a bare vi.fn() returning undefined throws on `.catch` and the removal
    // reports failure without ever reaching updatePaper. No test exercised the
    // remove path until the published-paper guard below, which is why this
    // went unnoticed.
    deletePaperPdf: (...a) => mockDeletePdf(...a),
    resolvePaperUrl: vi.fn(async () => ''),
    uploadPaperAsset: (...a) => mockUploadAsset(...a),
    findPaperByKey: (...a) => mockFindPaperByKey(...a),
  }
})

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin-1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockNavigate = vi.fn()
let searchQuery = 'step=publish'
let routeParams = { paperId: 'paper-1' }
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => routeParams,
    useSearchParams: () => [new URLSearchParams(searchQuery), vi.fn()],
  }
})

import { getDoc, setDoc } from 'firebase/firestore'
import { ToastProvider } from '../../../shared/components/Toast'
import PastPaperStudio from './PastPaperStudio'

function savedPaper(overrides = {}) {
  return {
    id: 'paper-1',
    title: 'Grade 7 Maths 2024',
    grade: '7',
    subject: 'mathematics',
    year: 2024,
    examBoard: 'ECZ',
    status: 'draft',
    // A paper is never published without a source, so every fixture that
    // reaches Publish carries one.
    source: 'ecz',
    isOfficial: true,
    sourceConfidence: 'explicit',
    assets: [{
      path: 'papers/admin-1/paper-1/assets/0-p.pdf',
      filename: 'p.pdf',
      size: 1024,
      contentType: 'application/pdf',
    }],
    ...overrides,
  }
}

function renderStudio() {
  return render(<MemoryRouter><ToastProvider><PastPaperStudio /></ToastProvider></MemoryRouter>)
}

/** The one updatePaper call that carries `status` — the publish/unpublish write. */
function publishWrite() {
  const calls = mockUpdatePaper.mock.calls.filter(([, fields]) => 'status' in fields)
  expect(calls).toHaveLength(1)
  return calls[0][1]
}

beforeEach(() => {
  vi.clearAllMocks()
  // clearAllMocks only clears CALLS — a queued mockRejectedValueOnce would
  // otherwise leak into the next test and fail it somewhere unrelated.
  mockUploadAsset.mockReset()
  quizQuestionCount = 0
  quizExists = true
  quizUnanswered = 0
  routeParams = { paperId: 'paper-1' }
  searchQuery = 'step=publish'
  mockFindPaperByKey.mockReset()
  mockFindPaperByKey.mockResolvedValue(null)
})

describe('PastPaperStudio — publishing without a quiz', () => {
  it('publishes a skipped paper as pending, with quizId null', async () => {
    const user = userEvent.setup()
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Publish paper/ }))

    const fields = publishWrite()
    expect(fields.status).toBe('published')
    expect(fields.quizStatus).toBe('pending')
    expect(fields.quizId).toBeNull()
  })

  it('parks the authoring quiz instead of attaching it or orphaning it', async () => {
    // The Studio mints a quiz the moment step 3 opens. Publishing pending must
    // remember it (so re-entering resumes that quiz) without ever promoting it
    // to `quizId` — it has no questions in it.
    const user = userEvent.setup()
    mockGetPaper.mockResolvedValue(savedPaper({ pendingQuizId: 'draft-q' }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Publish paper/ }))

    const fields = publishWrite()
    expect(fields.quizId).toBeNull()
    expect(fields.pendingQuizId).toBe('draft-q')
  })

  it('refuses to attach a linked quiz that has no questions', async () => {
    // Reached step 4 with a linked-but-empty quiz (the admin opened the editor
    // and left). An empty quiz behind a live "Start Quiz" button is the exact
    // outcome the pending state exists to prevent.
    const user = userEvent.setup()
    quizQuestionCount = 0
    mockGetPaper.mockResolvedValue(savedPaper({ quizId: 'q-empty', quizStatus: 'attached' }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Save changes|Publish paper/ }))

    const fields = publishWrite()
    expect(fields.quizStatus).toBe('pending')
    expect(fields.quizId).toBeNull()
  })

  it('tells the admin what publishing without a quiz will do, without blocking it', async () => {
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()

    expect(await screen.findByText('No quiz attached yet.')).toBeInTheDocument()
    expect(screen.getByText(/Learners will see this paper/)).toBeInTheDocument()
    // Informational, not an error: the button stays live.
    expect(screen.getByRole('button', { name: /Publish paper/ })).toBeEnabled()
  })
})

describe('PastPaperStudio — publishing with a quiz', () => {
  it('writes quizId and quizStatus together in one update', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 12
    mockGetPaper.mockResolvedValue(savedPaper({ quizId: 'q-real', quizStatus: 'attached' }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Save changes|Publish paper/ }))

    const fields = publishWrite()
    expect(fields.quizId).toBe('q-real')
    expect(fields.quizStatus).toBe('attached')
    // Clearing the parked draft id is part of the same patch — a second write
    // would leave a window where the paper is readable half-attached.
    expect(fields.pendingQuizId).toBeNull()
    expect(fields.status).toBe('published')
  })

  it('resumes the draft quiz parked by an earlier skip rather than minting a second one', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 5
    // The "Add quiz" flow: paper is live and pending, its authoring quiz is in
    // pendingQuizId, and the admin has since filled it in.
    mockGetPaper.mockResolvedValue(savedPaper({
      status: 'published', quizStatus: 'pending', quizId: null, pendingQuizId: 'draft-q',
    }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Save changes/ }))

    const fields = publishWrite()
    expect(fields.quizId).toBe('draft-q')
    expect(fields.quizStatus).toBe('attached')
  })

  it('labels the quiz published in the same write that makes it live', async () => {
    // Regression: publish flipped isPublished + publicAccess but left the
    // quiz's `status` at 'draft'. The Quiz Editor read that label, opened the
    // live quiz as a draft, and its autosave wrote isPublished:false — the
    // paper stayed up and its quiz said "Quiz not available" (Grade 7 English
    // 2020, Dec 2026). The label and the flags must leave here together.
    const user = userEvent.setup()
    quizQuestionCount = 12
    mockGetPaper.mockResolvedValue(savedPaper({ quizId: 'q-real', quizStatus: 'attached' }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Save changes|Publish paper/ }))
    publishWrite()

    const liveWrites = vi.mocked(setDoc).mock.calls
      .map(([, fields]) => fields)
      .filter(fields => fields.isPublished === true)
    expect(liveWrites).toHaveLength(1)
    expect(liveWrites[0].publicAccess).toBe(true)
    expect(liveWrites[0].status).toBe('published')
  })
})

describe('PastPaperStudio — unpublishing a live paper', () => {
  // The button exists so an admin who spots an error can take the paper off
  // the shelf, fix it, and put it back. Each case asks whether it does exactly
  // that and nothing more — a "hide" that half-applies, or that quietly loses
  // work, is worse than no button at all.
  const livePaper = (overrides = {}) => savedPaper({
    status: 'published', quizId: 'q-real', quizStatus: 'attached', ...overrides,
  })

  async function confirmUnpublish(user) {
    await user.click(screen.getByRole('button', { name: 'Unpublish' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Unpublish' }))
  }

  it('takes the paper back to draft', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })

    await confirmUnpublish(user)

    expect(publishWrite().status).toBe('draft')
  })

  it('makes the linked quiz private too, so the /quiz link stops serving it', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })

    await confirmUnpublish(user)

    const quizWrite = vi.mocked(setDoc).mock.calls.at(-1)[1]
    expect(quizWrite.isPublished).toBe(false)
    expect(quizWrite.publicAccess).toBe(false)
    // The label follows the flags down as well as up, so the Quiz Editor and
    // the Content Library never see a "published" quiz learners cannot open.
    expect(quizWrite.status).toBe('draft')
  })

  it('leaves the quiz LINK alone, so publishing again restores the paper as it was', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })

    await confirmUnpublish(user)

    const fields = publishWrite()
    expect('quizId' in fields).toBe(false)
    expect('quizStatus' in fields).toBe(false)
  })

  it('touches no quiz when the paper was published with the Quiz step skipped', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 0
    mockGetPaper.mockResolvedValue(savedPaper({
      status: 'published', quizStatus: 'pending', quizId: null, pendingQuizId: 'draft-q',
    }))
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })

    await confirmUnpublish(user)

    expect(publishWrite().status).toBe('draft')
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('keeps the admin in the Studio and flips the primary button back to Publish', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })

    await confirmUnpublish(user)

    // Fixing the thing that prompted the unpublish is the point — navigating
    // away to the list would put the wizard between the admin and the fix.
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /Publish paper/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument()
    expect(screen.getByText(/Learners can no longer see this paper/)).toBeInTheDocument()
  })

  it('never offers "Delete draft" on a paper that has been live', async () => {
    // Discard DELETES the paper and its uploaded files. Unpublishing must not
    // move a destructive button into reach of an admin who only meant to hide
    // a paper for ten minutes.
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()
    await screen.findByRole('button', { name: 'Unpublish' })
    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument()

    await confirmUnpublish(user)

    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument()
  })

  it('offers no Unpublish on a paper that was never published', async () => {
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()
    await screen.findByRole('button', { name: /Publish paper/ })
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument()
    // …and a draft still gets its Discard action.
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeInTheDocument()
  })

  it('writes nothing until the confirm dialog is confirmed', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()

    await user.click(await screen.findByRole('button', { name: 'Unpublish' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('says the paper is live, and stops saying so once it is not', async () => {
    const user = userEvent.setup()
    quizQuestionCount = 8
    mockGetPaper.mockResolvedValue(livePaper())
    renderStudio()

    expect(await screen.findByText('Live to learners')).toBeInTheDocument()
    await confirmUnpublish(user)
    expect(await screen.findByText('Not published')).toBeInTheDocument()
    expect(screen.queryByText('Live to learners')).not.toBeInTheDocument()
  })
})

describe('PastPaperStudio — upload failures', () => {
  // Storage returns `storage/unauthorized` for every arm of the rule alike —
  // wrong role, unverified email, suspended account, disallowed type — and its
  // message names only the path. That opacity is what made a role gap in
  // storage.rules read as a broken uploader for a whole afternoon.
  const pdf = (name = 'paper.pdf') =>
    new File([new Uint8Array([1, 2, 3])], name, { type: 'application/pdf' })

  function fileInput() {
    return document.querySelector('input[type="file"]')
  }

  async function renderUploadStep() {
    searchQuery = 'step=upload'
    mockGetPaper.mockResolvedValue(savedPaper({ assets: [] }))
    renderStudio()
    await screen.findByText(/Drag & drop files here/)
  }

  it('explains what to check instead of restating the storage path', async () => {
    const user = userEvent.setup()
    mockUploadAsset.mockRejectedValue(Object.assign(
      new Error("Firebase Storage: User does not have permission to access 'papers/u/p/assets/0-paper.pdf'. (storage/unauthorized)"),
      { code: 'storage/unauthorized' },
    ))
    await renderUploadStep()

    await user.upload(fileInput(), pdf())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/admin \(or teacher\) role/)
    expect(alert).toHaveTextContent(/verified email/)
    expect(alert).not.toHaveTextContent('papers/u/p/assets')
    // The token refresh is the remedy that actually fixes the common case —
    // storage.rules reads the role from the ID token's `role` claim and only
    // falls back to a cross-service Firestore lookup when the token has none,
    // so a session predating the role change is refused on a correct account.
    // It must be OFFERED FIRST, not left as a closing afterthought: an admin
    // who reads "check your role" and stops has been sent somewhere there is
    // nothing to find.
    expect(alert).toHaveTextContent(/sign(ing)? out and back in once/i)
    const text = alert.textContent
    expect(text.search(/sign(ing)? out and back in/i))
      .toBeLessThan(text.search(/admin \(or teacher\) role/))
  })

  it('keeps the files that uploaded before the one that failed', async () => {
    // A scanned paper is 30 images. Dropping nine good uploads because the
    // tenth was refused means re-doing the whole batch.
    const user = userEvent.setup()
    mockUploadAsset
      .mockResolvedValueOnce({
        path: 'papers/u/p/assets/0-page-1.jpg',
        filename: 'page-1.jpg',
        size: 10,
        contentType: 'image/jpeg',
      })
      .mockRejectedValueOnce(Object.assign(new Error('nope'), { code: 'storage/unauthorized' }))
    await renderUploadStep()

    await user.upload(fileInput(), [pdf('page-1.jpg'), pdf('page-2.jpg')])

    expect(await screen.findByText('page-1.jpg')).toBeInTheDocument()
    const assetWrites = mockUpdatePaper.mock.calls.filter(([, f]) => 'assets' in f)
    expect(assetWrites.at(-1)[1].assets).toHaveLength(1)
  })

  it('passes a non-permission failure through in the words the SDK used', async () => {
    const user = userEvent.setup()
    mockUploadAsset.mockRejectedValue(new Error('Network request failed'))
    await renderUploadStep()

    await user.upload(fileInput(), pdf())

    expect(await screen.findByRole('alert')).toHaveTextContent('Network request failed')
  })
})

describe('PastPaperStudio — the Add quiz deep link', () => {
  it('opens on the Quiz step with Upload and Details already saved', async () => {
    searchQuery = 'step=quiz'
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'published', quizStatus: 'pending' }))
    renderStudio()

    expect(await screen.findByText('Quiz for this paper')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Skip for now/ })).toBeInTheDocument()
  })

  it('ignores an unrecognised step and opens at the beginning', async () => {
    searchQuery = 'step=banana'
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()

    expect(await screen.findByText(/Drag & drop files here/)).toBeInTheDocument()
  })
})

describe('PastPaperStudio — the step buttons', () => {
  it('a tap on Publish while the quiz is not done opens the Quiz step, not nothing', async () => {
    searchQuery = ''
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()
    await screen.findByText(/Drag & drop files here/)
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText('Quiz for this paper')).toBeInTheDocument()
  })
})

describe('PastPaperStudio — a published paper cannot lose its last file', () => {
  // publish() has always refused to go live with no files. handleRemoveAsset()
  // had no matching check, so the same invariant could be broken from the other
  // end: the paper stayed listed in the archive and opened blank.
  beforeEach(() => { searchQuery = 'step=upload' })

  async function removeFirstFile() {
    const user = userEvent.setup()
    const remove = await screen.findAllByRole('button', { name: /remove/i })
    await user.click(remove[0])
    const question = screen.queryByRole('alertdialog')
    if (question) await user.click(within(question).getByRole('button', { name: 'Remove file' }))
  }

  it('refuses the removal and writes nothing', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'published' }))
    renderStudio()
    await removeFirstFile()

    expect(await screen.findByText(/must have at least one file/i)).toBeInTheDocument()
    // The write is the thing that matters: a message with the asset removed
    // anyway would be the bug with a label on it.
    expect(mockUpdatePaper).not.toHaveBeenCalled()
  })

  it('offers the way out rather than silently unpublishing', async () => {
    // A silent auto-unpublish would take the paper off the shelf without the
    // admin asking or seeing — a worse outcome than a blocked button.
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'published' }))
    renderStudio()
    await removeFirstFile()

    expect(await screen.findByText(/unpublish it first, or replace this file/i)).toBeInTheDocument()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
  })

  it('allows the removal on a draft, which is how a wrong upload is replaced', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'draft' }))
    renderStudio()
    await removeFirstFile()

    await vi.waitFor(() => expect(mockUpdatePaper).toHaveBeenCalled())
    expect(mockUpdatePaper.mock.calls[0][1].assets).toEqual([])
  })
})

describe('PastPaperStudio — a paper cannot publish without a source', () => {
  it('refuses to publish a paper with no source, and writes nothing', async () => {
    // Learners could open it, and nothing on it would say whether it is a real
    // ECZ paper or a mock.
    const user = userEvent.setup()
    mockGetPaper.mockResolvedValue(savedPaper({ source: null, sourceConfidence: 'unknown' }))
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Publish paper/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Choose a source/i)
    // The admin is taken to the field that is missing, and it is marked.
    expect(screen.getByLabelText(/^Source/)).toHaveAttribute('aria-invalid', 'true')
    expect(mockUpdatePaper.mock.calls.filter(([, f]) => 'status' in f)).toHaveLength(0)
  })

  it('refuses to publish onto a paperKey another paper already holds', async () => {
    // Acceptance criterion 4 — re-uploading an identical paper is blocked.
    const user = userEvent.setup()
    mockFindPaperByKey.mockResolvedValue({ id: 'other-paper', title: 'Grade 7 Mathematics — ECZ · 2024' })
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()

    await user.click(await screen.findByRole('button', { name: /Publish paper/ }))

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument()
    expect(mockUpdatePaper.mock.calls.filter(([, f]) => 'status' in f)).toHaveLength(0)
  })
})

describe('PastPaperStudio — Import with AI runs once per press', () => {
  // An import runs for minutes and is the most expensive AI call there is.
  // The button used to check `importing` only after awaiting the linked-quiz
  // lookup, so two quick clicks both started a full, paid import.
  it('starts ONE import when the button is clicked twice before anything re-renders', async () => {
    searchQuery = 'step=quiz'
    mockGetPaper.mockResolvedValue(savedPaper({ quizId: 'quiz-1' }))
    const importCall = mockCallables.importPastPaperQuestions
    let finish
    importCall.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    renderStudio()

    const button = await screen.findByRole('button', { name: /Import with AI/ })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(importCall).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 25))
    expect(importCall).toHaveBeenCalledTimes(1)
    finish({ data: { questionsWritten: 0 } })
  })

  it('shows the server\'s "already running" refusal in plain words', async () => {
    searchQuery = 'step=quiz'
    mockGetPaper.mockResolvedValue(savedPaper({ quizId: 'quiz-1' }))
    mockCallables.importPastPaperQuestions.mockRejectedValueOnce(Object.assign(
      new Error('An import is already running for this paper (started 3 minutes ago). Wait for it to finish, then refresh the page to see the questions.'),
      { code: 'functions/failed-precondition' },
    ))
    renderStudio()

    fireEvent.click(await screen.findByRole('button', { name: /Import with AI/ }))
    expect(await screen.findByText(/already running for this paper \(started 3 minutes ago\)/)).toBeInTheDocument()
  })
})

describe('PastPaperStudio — the linked quiz could not be read', () => {
  const live = () => savedPaper({ status: 'published', quizId: 'quiz-1', quizStatus: 'attached' })
  const writes = () => mockUpdatePaper.mock.calls.filter(([, f]) => 'status' in f || 'quizId' in f || 'pendingQuizId' in f)

  it('says so, and refuses to publish while it still cannot be read', async () => {
    mockGetPaper.mockResolvedValue(live())
    getDoc.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    renderStudio()
    expect(await screen.findByText(/We could not load this paper.s quiz/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not check this paper's quiz/i)
    expect(writes()).toHaveLength(0)
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('keeps the same quiz attached once it can be read again', async () => {
    quizQuestionCount = 40
    mockGetPaper.mockResolvedValue(live())
    getDoc.mockRejectedValueOnce(new Error('offline'))
    renderStudio()
    await screen.findByText(/We could not load this paper.s quiz/)

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(writes().at(-1)?.[1]).toMatchObject({ quizId: 'quiz-1', quizStatus: 'attached' }))
  })
})

describe('PastPaperStudio — a corrected grade reaches the quiz', () => {
  it.each([['6', '6'], ['12', 'DELETE_FIELD']])('grade %s writes %s on the quiz', async (grade, written) => {
    quizQuestionCount = 5
    mockGetPaper.mockResolvedValue(savedPaper({ grade, quizId: 'quiz-1' }))
    renderStudio()
    await userEvent.click(await screen.findByRole('button', { name: /Publish paper/ }))
    await waitFor(() => expect(setDoc).toHaveBeenCalled())
    expect(setDoc.mock.calls.at(-1)[1].grade).toBe(written)
  })

  it('reaches it as soon as the details are saved, before Save changes', async () => {
    searchQuery = 'step=upload'
    quizQuestionCount = 5
    mockGetPaper.mockResolvedValue(savedPaper({ grade: '6', quizId: 'quiz-1', status: 'published' }))
    renderStudio()
    await userEvent.click(await screen.findByRole('button', { name: /Continue/ }))
    await userEvent.click(await screen.findByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(setDoc).toHaveBeenCalled())
    expect(setDoc.mock.calls[0][0].path).toContain('quiz-1')
    expect(setDoc.mock.calls[0][1]).toEqual({ subject: savedPaper().subject, grade: '6' })
  })
})

describe('PastPaperStudio — an older paper whose PDF is in pdfPath', () => {
  it('publishes with no assets', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ assets: [], pdfPath: 'papers/old.pdf' }))
    renderStudio()
    await userEvent.click(await screen.findByRole('button', { name: /Publish paper/ }))
    await waitFor(() => expect(mockUpdatePaper.mock.calls.some(([, f]) => f.status === 'published')).toBe(true))
  })
})

describe('PastPaperStudio — changes made while a file uploads', () => {
  it('does not bring back a file removed during the upload', async () => {
    searchQuery = 'step=upload'
    mockGetPaper.mockResolvedValue(savedPaper())
    let finish
    mockUploadAsset.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    renderStudio()
    await screen.findByText('p.pdf')

    await userEvent.upload(document.querySelector('input[type="file"]'), new File([new Uint8Array([1])], 'new.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    await userEvent.click(screen.getAllByRole('button', { name: /remove/i })[0])
    await userEvent.click(await screen.findByRole('button', { name: 'Remove file' }))
    await waitFor(() => expect(screen.queryByText('p.pdf')).not.toBeInTheDocument())
    finish({ path: 'papers/a/p/assets/1-x-new.jpg', filename: 'new.jpg', size: 1, contentType: 'image/jpeg' })

    await screen.findByText('new.jpg')
    await waitFor(() => {
      const saves = mockUpdatePaper.mock.calls.filter(([, f]) => 'assets' in f)
      expect(saves.at(-1)[1].assets.map((a) => a.filename)).toEqual(['new.jpg'])
    })
  })
})

describe('PastPaperStudio — opening New paper', () => {
  beforeEach(() => { routeParams = {}; searchQuery = '' })
  const upload = (name = 'maths.pdf', type = 'application/pdf') => userEvent.upload(
    document.querySelector('input[type="file"]'), new File([new Uint8Array([1])], name, { type }), { applyAccept: false },
  )

  it('creates nothing until there is something to keep', async () => {
    const { unmount } = renderStudio()
    expect(await screen.findByText(/Drag & drop files here/)).toBeInTheDocument()
    expect(screen.getByText(/Nothing is saved until you do/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument()
    unmount()
    expect(mockCreatePaper).not.toHaveBeenCalled()
  })

  it('creates one paper for the first file, moves to its own address and keeps the file on screen', async () => {
    mockUploadAsset.mockResolvedValue({ path: 'a/1.pdf', filename: 'maths.pdf', size: 1, contentType: 'application/pdf' })
    renderStudio()
    await screen.findByText(/Drag & drop files here/)
    await upload()

    expect(await screen.findByText('maths.pdf')).toBeInTheDocument()
    expect(mockCreatePaper).toHaveBeenCalledTimes(1)
    expect(mockUploadAsset.mock.calls[0][0].paperId).toBe('new-paper')
    expect(mockNavigate).toHaveBeenCalledWith('/admin/papers/new-paper/edit', { replace: true })
    expect(mockGetPaper).not.toHaveBeenCalled()
  })

  it('does not load the page again when the address becomes the new paper', async () => {
    mockUploadAsset.mockResolvedValue({ path: 'a/1.pdf', filename: 'maths.pdf', size: 1, contentType: 'application/pdf' })
    mockNavigate.mockImplementation((to) => { if (to === '/admin/papers/new-paper/edit') routeParams = { paperId: 'new-paper' } })
    renderStudio()
    await screen.findByText(/Drag & drop files here/)
    await upload()
    expect(await screen.findByText('Edit past paper')).toBeInTheDocument()
    expect(screen.getByText('maths.pdf')).toBeInTheDocument()
    expect(mockGetPaper).not.toHaveBeenCalled()
    mockNavigate.mockReset()
  })

  it('creates nothing for a file it cannot take, and says which one', async () => {
    renderStudio()
    await screen.findByText(/Drag & drop files here/)
    await upload('photo.heic', 'image/heic')
    expect(await screen.findByRole('alert')).toHaveTextContent('“photo.heic” was not added.')
    expect(mockCreatePaper).not.toHaveBeenCalled()
  })
})

describe('PastPaperStudio — typed details are not lost', () => {
  it('saves a draft by itself once it has a source', async () => {
    searchQuery = 'step=details'
    mockGetPaper.mockResolvedValue(savedPaper())
    renderStudio()
    fireEvent.change(await screen.findByLabelText(/^Total marks/), { target: { value: '50' } })
    await waitFor(() => expect(mockUpdatePaper.mock.calls.at(-1)?.[1]).toMatchObject({ totalMarks: 50 }), { timeout: 3000 })
    expect(await screen.findByText('Details saved.')).toBeInTheDocument()
  })

  it('does not send half-made changes to learners from a live paper, and asks before they are lost', async () => {
    searchQuery = 'step=details'
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'published' }))
    renderStudio()
    fireEvent.change(await screen.findByLabelText(/^Total marks/), { target: { value: '50' } })
    await new Promise((resolve) => { setTimeout(resolve, 1100) })
    expect(mockUpdatePaper).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('link', { name: 'Close' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Leave without saving?')
  })

  it('marks Source, and shows the message, when Continue is pressed without one', async () => {
    searchQuery = 'step=details'
    const seen = vi.fn()
    window.HTMLElement.prototype.scrollIntoView = seen
    mockGetPaper.mockResolvedValue(savedPaper({ source: null }))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: /Continue/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Choose a source/)
    expect(screen.getByLabelText(/^Source/)).toHaveAttribute('aria-invalid', 'true')
    expect(seen).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(2))
    delete window.HTMLElement.prototype.scrollIntoView
  })
})

describe('PastPaperStudio — removing a file', () => {
  beforeEach(() => { searchQuery = 'step=upload' })
  const second = { path: 'papers/a/p/2.jpg', filename: 'page2.jpg', size: 1, contentType: 'image/jpeg' }

  it('asks first, naming the file, and says learners lose it on a live paper', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ status: 'published', assets: [...savedPaper().assets, second] }))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove page2.jpg' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('page2.jpg')
    expect(dialog).toHaveTextContent(/Learners can see this paper now/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(mockDeletePdf).not.toHaveBeenCalled()
  })

  it('keeps the stored file when the paper could not be saved', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ assets: [...savedPaper().assets, second] }))
    mockUpdatePaper.mockRejectedValueOnce(new Error('offline'))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove page2.jpg' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove file' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be removed/)
    expect(mockDeletePdf).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Remove page2.jpg' })).toBeInTheDocument()
  })

  it('deletes the stored file after the paper was saved without it', async () => {
    mockGetPaper.mockResolvedValue(savedPaper({ assets: [...savedPaper().assets, second] }))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove page2.jpg' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove file' }))
    await waitFor(() => expect(mockDeletePdf).toHaveBeenCalledWith(second.path))
    expect(mockUpdatePaper.mock.invocationCallOrder[0]).toBeLessThan(mockDeletePdf.mock.invocationCallOrder[0])
  })
})

describe('PastPaperStudio — a quiz with unanswered questions', () => {
  it('does not go live, and says how many and where to answer them', async () => {
    quizQuestionCount = 50
    quizUnanswered = 20
    mockGetPaper.mockResolvedValue(savedPaper({ pendingQuizId: 'draft-q' }))
    renderStudio()
    expect(await screen.findByText('20 questions have no answer yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Publish paper/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/20 questions have no answer yet/)
    expect(setDoc).not.toHaveBeenCalled()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
  })

  it('can still put the paper up with the quiz to follow', async () => {
    quizQuestionCount = 50
    quizUnanswered = 1
    mockGetPaper.mockResolvedValue(savedPaper({ pendingQuizId: 'draft-q' }))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: /quiz later/ }))
    await waitFor(() => expect(publishWrite()).toMatchObject({ status: 'published', quizId: null, pendingQuizId: 'draft-q' }))
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('reads the quiz again before publishing, so answers chosen in another tab count', async () => {
    quizQuestionCount = 50
    quizUnanswered = 20
    mockGetPaper.mockResolvedValue(savedPaper({ pendingQuizId: 'draft-q' }))
    renderStudio()
    await screen.findByText('20 questions have no answer yet.')
    quizUnanswered = 0
    fireEvent.click(screen.getByRole('button', { name: /Publish paper/ }))
    await waitFor(() => expect(publishWrite()).toMatchObject({ quizId: 'draft-q' }))
    expect(await screen.findByText('Grade 7 Mathematics 2024 is live')).toBeInTheDocument()
  })
})
