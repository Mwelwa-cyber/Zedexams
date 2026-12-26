/**
 * /notes/:id — the two doorways onto ONE note.
 *
 * The guarantee under test is the one that is invisible from the screen:
 * reviewing is not re-learning, so Revise mode must not write reading
 * progress. Revise renders the whole note flat, so a learner who scrolls
 * it to the bottom would otherwise be recorded as having completed a
 * guided pass they never made — and the hub would then tell them they
 * had learned a topic nobody taught them.
 */
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { CONJUNCTIONS_BLOCKS } from '../reader/fixtures/conjunctionsDemo'

const NOTE = {
  id: 'note-1',
  title: 'Conjunctions — Joining Words',
  subject: 'English',
  grade: '7',
  noteFormat: 'study',
  blocks: CONJUNCTIONS_BLOCKS,
}

const recordProgress = vi.fn()

let mockNoteState = null
vi.mock('../hooks/useOfflineNote', () => ({
  useOfflineNote: (id) => mockNoteState || ({ note: id === NOTE.id ? NOTE : { ...NOTE, id }, loading: false, error: null }),
  fetchNoteForCache: vi.fn(),
}))
vi.mock('../hooks/useRecordNoteProgress', () => ({
  useRecordNoteProgress: (note, opts) => recordProgress(note, opts),
}))
// Where the learner stopped. The device marker is the real one
// (localStorage); the account's record is `mockRemote`.
let mockRemote = null
const recordStep = vi.fn()
vi.mock('../hooks/useNoteResume', async () => {
  const { writeLearnStep } = await vi.importActual('../lib/learnStep')
  return {
    useNoteResume: (id) => ({
      remote: mockRemote,
      settled: true,
      recordStep: (step, maxStep) => { writeLearnStep(id, step); recordStep(step, maxStep) },
    }),
  }
})
// Whether the learner's plan is active (AuthContext's canAccessFullContent).
// Paid by default; individual tests flip it to exercise the free preview.
// One flag opens the whole note, its end quiz, quizzes and exams alike.
let mockFullAccess = true
let mockIsAdmin = false
// planState.unlocked stays true for the grace days after a plan ends. The
// note no longer reads it: a test sets it true with mockFullAccess false to
// prove an ended plan still locks the note.
let mockUnlocked = true
const requestUnlock = vi.fn()
vi.mock('../../../services/entitlements', () => ({
  useEntitlements: () => ({ planState: { unlocked: mockUnlocked } }),
  useUnlockFlow: () => ({ requestUnlock, showsPrice: true }),
}))
let mockQuizScores = new Map()
vi.mock('../hooks/useNoteQuizScores', () => ({ useNoteQuizScores: () => mockQuizScores }))
vi.mock('../components/SaveOfflineButton', () => ({
  SaveOfflineButton: () => null,
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

// The next note, at the end of a note. Finding it makes two reads (the subject's
// notes, the learner's finished ones) and asks learnerHome's front door which
// note follows. The door is stubbed: its real module graph starts Firebase,
// and the ordering rule has its own test (`test:next-note`). What is under
// test here is the wiring and what the reader does when it is tapped.
let mockSubjectNotes = []
let mockCompleted = new Set()
const nextSubjectNote = vi.fn()
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'learner-1' }, canAccessFullContent: mockFullAccess, isAdmin: mockIsAdmin }),
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../lib/firestore', () => ({
  fetchLearnerNotesForSubject: vi.fn(async () => mockSubjectNotes),
}))
vi.mock('../lib/progress', () => ({
  fetchCompletedNoteIds: vi.fn(async () => mockCompleted),
}))
vi.mock('../../learnerHome', () => ({
  subjectIdOf: (value) => (value === 'English' ? 'english' : null),
  nextSubjectNote: (args) => nextSubjectNote(args),
}))

const { LearnerNoteRead } = await import('./LearnerNoteRead')

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/notes/:id" element={<LearnerNoteRead />} /></Routes>
    </MemoryRouter>,
  )
}

/** The note passed to the progress recorder on the latest render. */
const trackedNote = () => recordProgress.mock.calls.at(-1)?.[0]
/** The paced-reading state passed with it: sections reached / total. */
const trackedPaced = () => recordProgress.mock.calls.at(-1)?.[1]?.paced

describe('LearnerNoteRead — a hidden grade (HIDDEN_NOTE_GRADES)', () => {
  beforeEach(() => {
    recordProgress.mockClear()
    mockNoteState = { note: { ...NOTE, grade: '4' }, loading: false, error: null }
  })
  afterEach(() => { mockNoteState = null; mockIsAdmin = false })

  it('is not found from a direct link, and records nothing', () => {
    renderAt('/notes/note-1')
    expect(screen.getByRole('heading', { name: 'Note not found' })).toBeTruthy()
    expect(screen.queryByText(NOTE.title)).toBeNull()
    expect(trackedNote()).toBeNull()
  })

  it('still opens for an admin', () => {
    mockIsAdmin = true
    renderAt('/notes/note-1')
    expect(screen.queryByRole('heading', { name: 'Note not found' })).toBeNull()
    expect(screen.getAllByText(NOTE.title).length).toBeGreaterThan(0)
  })
})

describe('LearnerNoteRead — load failure vs a removed note', () => {
  afterEach(() => { mockNoteState = null })

  it('has the way out on screen while the note is still loading', () => {
    mockNoteState = { note: null, loading: true, error: null }
    renderAt('/notes/note-1')
    expect(screen.getByRole('button', { name: 'Back to Notes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument()
  })

  it('a note that failed to load says so — it is not "removed"', () => {
    mockNoteState = { note: null, loading: false, error: new Error('offline') }
    renderAt('/notes/note-1')
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t load/i)
    expect(screen.queryByText(/unpublished or removed/i)).not.toBeInTheDocument()
  })

  it('a note that does not exist still reads as not found', () => {
    mockNoteState = { note: null, loading: false, error: null }
    renderAt('/notes/note-1')
    expect(screen.getByText(/unpublished or removed/i)).toBeInTheDocument()
  })
})

describe('LearnerNoteRead — one note, two doorways', () => {
  beforeEach(() => {
    recordProgress.mockClear()
    window.localStorage.clear()
    mockUnlocked = true
    mockFullAccess = true
  })

  it('a non-paying learner reads the free sections, meets the lock, and is recorded as started but never as finished', () => {
    mockFullAccess = false
    renderAt('/notes/note-1')
    // Was "records nothing" until 2026-12-23: Home and the Notes page then
    // could not bring a free learner back to where they stopped.
    expect(trackedNote()).toBe(NOTE)
    expect(recordProgress.mock.calls.every(([, opts]) => opts.canFinish === false)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('region', { name: /unlock the rest of this note/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Conjunction pairs — words that work as a team/ })).toBeNull()
  })

  it('the lock has a way back to Notes', () => {
    mockFullAccess = false
    render(
      <MemoryRouter initialEntries={['/notes/note-1?mode=revise']}>
        <Routes>
          <Route path="/notes/:id" element={<LearnerNoteRead />} />
          <Route path="/notes" element={<p>All the notes</p>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(document.querySelector('.lhx-note-lock-back'))
    expect(screen.getByText('All the notes')).toBeInTheDocument()
  })

  it('a paying learner sees no lock', () => {
    renderAt('/notes/note-1')
    expect(recordProgress.mock.calls.at(-1)[1].canFinish).toBe(true)
    expect(screen.queryByRole('region', { name: /unlock the rest of this note/i })).toBeNull()
  })

  it('records reading progress in Learn mode', () => {
    renderAt('/notes/note-1')
    expect(trackedNote()).toBe(NOTE)
  })

  it('records nothing in Revise mode', () => {
    renderAt('/notes/note-1?mode=revise')
    expect(trackedNote()).toBeNull()
  })

  it('stops recording the moment the learner flips to Revise', () => {
    renderAt('/notes/note-1')
    expect(trackedNote()).toBe(NOTE)
    fireEvent.click(screen.getByRole('tab', { name: /revise/i }))
    expect(trackedNote()).toBeNull()
  })

  it('resumes recording when the learner goes back to Learn', () => {
    renderAt('/notes/note-1?mode=revise')
    fireEvent.click(screen.getByRole('tab', { name: /learn/i }))
    expect(trackedNote()).toBe(NOTE)
  })

  it('opens both doorways onto the same words', () => {
    // Not two copies: the Revise view carries the note's own paragraph.
    renderAt('/notes/note-1?mode=revise')
    expect(screen.getByText(/works like glue/)).toBeInTheDocument()
    expect(screen.getAllByText(/KEY POINTS/).length).toBe(3)
  })

  it('remembers how far the Learn pass got, across visits', () => {
    const first = renderAt('/notes/note-1')
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    first.unmount()

    // Reopening from the Notes tab offers to finish the pass, and the
    // guided view resumes where it stopped rather than at section 1.
    renderAt('/notes/note-1?mode=revise')
    fireEvent.click(screen.getByRole('button', { name: /learn this properly/i }))
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Conjunction pairs — words that work as a team/ })).toBeNull()
  })

  it('a learner whose plan has ended meets the lock too, even in the grace days', () => {
    // planState still says unlocked during grace; quizzes and exams are
    // already closed, so the note must close with them.
    mockUnlocked = true
    mockFullAccess = false
    renderAt('/notes/note-1')
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('region', { name: /unlock the rest of this note/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Conjunction pairs — words that work as a team/ })).toBeNull()
  })
})

describe('LearnerNoteRead — up next', () => {
  beforeEach(() => {
    recordProgress.mockClear()
    nextSubjectNote.mockReset()
    window.localStorage.clear()
    mockUnlocked = true
    mockFullAccess = true
    mockCompleted = new Set(['note-9'])
    mockSubjectNotes = [{ id: 'note-1' }, { id: 'note-2' }]
  })
  afterEach(() => { mockSubjectNotes = []; mockCompleted = new Set() })

  it('offers the note that follows this one, and opens it as a fresh Learn pass', async () => {
    nextSubjectNote.mockImplementation(({ currentId }) => (
      currentId === 'note-1' ? { id: 'note-2', title: 'Adverbs' } : null
    ))
    renderAt('/notes/note-1?mode=revise')
    const button = await screen.findByRole('button', { name: 'Next note: Adverbs' })
    expect(screen.getByTestId('note-end')).toContainElement(button)
    // The rule is asked about THIS note, with the subject's notes and the
    // learner's finished ones.
    expect(nextSubjectNote).toHaveBeenCalledWith({
      subjectId: 'english', grade: '7', notes: mockSubjectNotes,
      currentId: 'note-1', completedIds: mockCompleted,
    })
    fireEvent.click(button)
    // The next note starts at its first section, in Learn — not in the
    // Revise view the finished note was left in.
    expect(await screen.findByRole('button', { name: /let's begin/i })).toBeInTheDocument()
    expect(trackedNote()).toMatchObject({ id: 'note-2' })
    expect(screen.queryByTestId('note-end')).toBeNull()
  })

  it('offers the way back when nothing follows', async () => {
    nextSubjectNote.mockReturnValue(null)
    renderAt('/notes/note-1?mode=revise')
    const end = screen.getByTestId('note-end')
    expect(end).toHaveTextContent('Finding your next note…')
    await vi.waitFor(() => expect(end).not.toHaveTextContent('Finding your next note…'))
    expect(end.querySelector('.lhx-btn-primary')).toHaveTextContent('Back to Notes')
  })

  it('does not look for the next note until the learner is at the end', async () => {
    nextSubjectNote.mockReturnValue({ id: 'note-2', title: 'Adverbs' })
    renderAt('/notes/note-1')
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    expect(nextSubjectNote).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    expect(await screen.findByRole('button', { name: 'Next note: Adverbs' })).toBeInTheDocument()
  })

  it('a locked preview ends at the lock, with no next note asked for', async () => {
    mockFullAccess = false
    nextSubjectNote.mockReturnValue({ id: 'note-2', title: 'Adverbs' })
    renderAt('/notes/note-1?mode=revise')
    expect(await screen.findByRole('region', { name: /unlock the rest of this note/i })).toBeInTheDocument()
    expect(screen.queryByTestId('note-end')).toBeNull()
    expect(nextSubjectNote).not.toHaveBeenCalled()
  })
})

describe('LearnerNoteRead — carry on where you stopped', () => {
  beforeEach(() => {
    recordProgress.mockClear()
    recordStep.mockClear()
    window.localStorage.clear()
    mockUnlocked = true
    mockFullAccess = true
    mockRemote = null
  })
  afterEach(() => { mockNoteState = null; mockRemote = null })

  it('asks a learner who stopped part-way, with a recap of the last section read', () => {
    window.localStorage.setItem('zedexams:note-learn-step:note-1', '1')
    renderAt('/notes/note-1')
    const prompt = screen.getByTestId('resume-prompt')
    expect(prompt).toHaveTextContent(/welcome back/i)
    expect(prompt).toHaveTextContent(/section 1 of 3/i)
    expect(prompt).toHaveTextContent(/Coordinating — joining equals/)
    // The sections stay closed until they choose.
    expect(screen.queryByRole('button', { name: /^continue/i })).toBeNull()
  })

  it('carries on from the next section', () => {
    window.localStorage.setItem('zedexams:note-learn-step:note-1', '1')
    renderAt('/notes/note-1')
    fireEvent.click(screen.getByRole('button', { name: /carry on from section 2/i }))
    expect(screen.queryByTestId('resume-prompt')).toBeNull()
    expect(screen.getByRole('heading', { name: /Coordinating — joining equals/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^continue/i })).toBeInTheDocument()
  })

  it('starts over from the top', () => {
    window.localStorage.setItem('zedexams:note-learn-step:note-1', '2')
    renderAt('/notes/note-1')
    fireEvent.click(screen.getByRole('button', { name: /start over/i }))
    expect(screen.queryByTestId('resume-prompt')).toBeNull()
    expect(screen.queryByRole('heading', { name: /Coordinating — joining equals/ })).toBeNull()
    expect(screen.getByRole('button', { name: /let's begin/i })).toBeInTheDocument()
  })

  it('follows the learner from another device: the account says section 2', () => {
    mockRemote = { status: 'in-progress', step: 2, maxStep: 3, percent: 66 }
    renderAt('/notes/note-1')
    expect(screen.getByTestId('resume-prompt')).toHaveTextContent(/section 2 of 3/i)
  })

  it('a finished note opens from the top without asking', () => {
    window.localStorage.setItem('zedexams:note-learn-step:note-1', '2')
    mockRemote = { status: 'completed', step: 3, maxStep: 3, percent: 100 }
    renderAt('/notes/note-1')
    expect(screen.queryByTestId('resume-prompt')).toBeNull()
    expect(screen.getByText(/✓ Finished/)).toBeInTheDocument()
    // …and Revise does not call it unfinished on a phone that never read it.
    fireEvent.click(screen.getByRole('tab', { name: /revise/i }))
    expect(screen.queryByRole('button', { name: /learn this properly/i })).toBeNull()
  })

  it('does not ask in Revise', () => {
    window.localStorage.setItem('zedexams:note-learn-step:note-1', '1')
    renderAt('/notes/note-1?mode=revise')
    expect(screen.queryByTestId('resume-prompt')).toBeNull()
  })

  it('records each section reached, and allows Learned only once the last is revealed', () => {
    renderAt('/notes/note-1')
    expect(trackedPaced()).toEqual({ reached: 0, maxStep: 3 })
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    expect(recordStep.mock.calls.map((c) => c[0])).toEqual([1, 2])
    expect(trackedPaced()).toEqual({ reached: 2, maxStep: 3 })
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    expect(trackedPaced()).toEqual({ reached: 3, maxStep: 3 })
  })

  it('offers the note\'s quiz at the end', () => {
    mockNoteState = {
      note: { ...NOTE, blocks: [...CONJUNCTIONS_BLOCKS, { id: 'qz', type: 'quiz', quizId: 'quiz-9', quizTitle: 'Conjunctions quiz', questionCount: 5 }] },
      loading: false,
      error: null,
    }
    renderAt('/notes/note-1')
    expect(screen.queryByTestId('note-end')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
    const card = screen.getByTestId('note-end')
    expect(card).toHaveTextContent('You finished it')
    expect(card.querySelector('a')).toHaveAttribute('href', '/quiz/quiz-9')
  })

  it('offers the quiz in Revise too, with the best score on it', () => {
    mockQuizScores = new Map([['quiz-9', { score: 4, totalMarks: 5, percentage: 80 }]])
    mockNoteState = {
      note: { ...NOTE, blocks: [...CONJUNCTIONS_BLOCKS, { id: 'qz', type: 'quiz', quizId: 'quiz-9', quizTitle: 'Conjunctions quiz', questionCount: 5 }] },
      loading: false,
      error: null,
    }
    try {
      renderAt('/notes/note-1?mode=revise')
      const card = screen.getByTestId('note-end')
      expect(card).toHaveTextContent('Test yourself')
      expect(card).not.toHaveTextContent(/you finished/i)
      expect(card).toHaveTextContent('Your best quiz score: 4 out of 5.')
      expect(card.querySelector('a')).toHaveAttribute('href', '/quiz/quiz-9')
    } finally { mockQuizScores = new Map() }
  })

  it('offers the plan, not a dead quiz link, when the plan no longer opens quizzes', () => {
    mockFullAccess = false
    requestUnlock.mockClear()
    try {
      // A short note (two sections) is free to read in full, so a learner
      // without an active plan reaches its end quiz, which stays locked.
      const shortNote = CONJUNCTIONS_BLOCKS.slice(0, CONJUNCTIONS_BLOCKS.findIndex((b) => b.id === 'h3'))
      mockNoteState = {
        note: { ...NOTE, blocks: [...shortNote, { id: 'qz', type: 'quiz', quizId: 'quiz-9', quizTitle: 'Conjunctions quiz', questionCount: 5 }] },
        loading: false,
        error: null,
      }
      renderAt('/notes/note-1')
      fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
      fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
      const card = screen.getByTestId('note-end')
      expect(card).toHaveTextContent(/needs an active plan/i)
      expect(card.querySelector('a[href="/quiz/quiz-9"]')).toBeNull()
      expect(document.querySelector('a[href="/quiz/quiz-9"]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /see plans/i }))
      expect(requestUnlock).toHaveBeenCalledWith('FULL_ACCESS', expect.objectContaining({ noteId: 'note-1' }))
    } finally {
      mockFullAccess = true
    }
  })
})
