/**
 * The free-set continuation lock, wired into the LIVE results screen.
 *
 * Before this, `PaperContinueLock` was built and tested in isolation
 * (`FreeSetResults.spec.jsx`) against a results screen (`FreeSetResults`)
 * that nothing in the app actually rendered — `PaperQuizPage` uses this
 * component instead, and it had no entitlement awareness at all. A free
 * learner who ran out of free questions saw a plain score with no
 * explanation and no way to ask a guardian to unlock the rest. These tests
 * pin the fix at the seam that was actually missing.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const requestUnlock = vi.fn()
let mockIsUnder18 = true

// `useEntitlements`/`useUnlockFlow` are mocked below, but `importOriginal()`
// still evaluates the real module graph to build the rest of the exports —
// which reaches AuthContext and, through it, the Firebase config. Mock these
// two out from under it so that import never runs.
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, userProfile: null }),
}))
vi.mock('../../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => ({ data: null, loading: false, error: null }),
  TOOL_TO_FEATURE: {},
}))

vi.mock('../../../../services/entitlements', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useUnlockFlow: () => ({
      requestUnlock,
      closeUnlock: vi.fn(),
      isUnder18: mockIsUnder18,
      route: 'checkout',
      showsPrice: true,
    }),
    useEntitlements: () => ({
      planState: {
        plan: 'free', status: 'active', role: 'learner', ageBand: mockIsUnder18 ? 'under18' : 'adult',
        unlocked: false, quotas: { papersThisWeek: 3 }, used: { papersThisWeek: 3 },
        resetsAt: { papersThisWeek: new Date(Date.now() + 3 * 864e5) },
      },
      isLocked: () => true,
      quotaLeft: () => 0,
      openPaper: () => ({ allowed: false, counted: false }),
      chipLabel: '0 left',
      chipTone: 'warn',
    }),
  }
})
vi.mock('../../../../utils/analytics', () => ({ capture: vi.fn() }))

import QuizResults from './QuizResults'
import { markPaper } from '../lib/attemptMarking'
import { QUIZ_MODE } from '../lib/quizModes'
import { tapClock } from '../../../../shared/hooks/useTapGuard'

let clock = 0
beforeEach(() => {
  // Every tap here is a second after the last, so none is a double tap.
  vi.spyOn(tapClock, 'now').mockImplementation(() => { clock += 1000; return clock })
})

const QUESTIONS = [
  { id: 'q1', n: 1, section: 'Grammar', text: 'Question one', options: ['a', 'an'], correctAnswer: 'A' },
  { id: 'q2', n: 2, section: 'Grammar', text: 'Question two', options: ['a', 'an'], correctAnswer: 'A' },
]
const BACK = { label: 'Back to the paper', go: () => {} }
const ANSWERS = { q1: 0, q2: 0 } // both correct — the lock is about what's unseen, not the score

const FREE_SET = {
  toQuestion: 2,
  total: 32,
  remaining: 30,
  sectionLabel: 'Section A, Part 1',
  sectionTitle: 'Grammar',
  coversWholePaper: false,
  lockedSectionTitles: ['Spelling', 'Comprehension'],
}

function renderResults(props = {}) {
  const marked = markPaper({ questions: QUESTIONS, answers: ANSWERS })
  return render(
    <MemoryRouter>
      <QuizResults
        paper={{ id: 'p1', title: '2025 ECZ · English Paper 1', year: 2025 }}
        mode={QUIZ_MODE.PRACTICE}
        marked={marked}
        questions={QUESTIONS}
        timeUsedSec={120}
        flagCount={0}
        reason="completed"
        onFixup={vi.fn()}
        onRetry={vi.fn()}
        onDone={vi.fn()} back={BACK}
        onOpenNote={vi.fn()}
        onOpenGame={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

describe('the free-set lock on the live results screen', () => {
  it('tells a free learner more questions exist and lays out the plans and what finishing costs', () => {
    mockIsUnder18 = true
    renderResults({ freeSet: FREE_SET, unlocked: false })
    expect(screen.getByText(/30 more questions in this paper/i)).toBeTruthy()
    expect(screen.getByText(/you need to pay K7 for 24 hours or K15 for a week or K50 for a month/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /day pass/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /weekly/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /monthly/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /try this free section again/i })).toBeTruthy()
  })

  it('puts the offer first in the body, above the 30-row review', () => {
    renderResults({ freeSet: FREE_SET, unlocked: false })
    const lock = screen.getByText(/30 more questions in this paper/i)
    const review = screen.getByText(/go through the paper/i)
    // The lock precedes the review in document order.
    expect(lock.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows no lock for an unlocked (paid) learner', () => {
    renderResults({ freeSet: FREE_SET, unlocked: true })
    expect(screen.queryByText(/more questions in this paper/i)).toBeNull()
    expect(screen.getByRole('button', { name: /try the whole paper again/i })).toBeTruthy()
  })

  it('shows no lock in exam mode even if the free set has remaining questions', () => {
    renderResults({ mode: QUIZ_MODE.EXAM, freeSet: FREE_SET, unlocked: false })
    expect(screen.queryByText(/more questions in this paper/i)).toBeNull()
  })

  it('shows no lock when the free set covers the whole paper', () => {
    renderResults({ freeSet: { ...FREE_SET, remaining: 0, coversWholePaper: true }, unlocked: false })
    expect(screen.queryByText(/more questions in this paper/i)).toBeNull()
  })
})

describe('a paper whose questions name no topic (a picture paper)', () => {
  // Reported on a tick-on-the-paper quiz: 20/50, thirty wrong, and the screen
  // said "You got every question right" — because it read "no weak TOPICS" as
  // "no wrong answers". The verdict has to come from the marks.
  const QS = [1, 2, 3, 4].map((n) => ({
    id: `t${n}`, n, text: `Question ${n}`, options: ['A', 'B', 'C', 'D'], correctAnswer: 0,
  }))

  function renderTopicless(answers) {
    const marked = markPaper({ questions: QS, answers })
    return render(
      <MemoryRouter>
        <QuizResults
          paper={{ id: 'p2', title: 'Special Paper 2' }}
          mode={QUIZ_MODE.PRACTICE}
          marked={marked}
          questions={QS}
          timeUsedSec={60}
          flagCount={0}
          reason="completed"
          onFixup={vi.fn()}
          onRetry={vi.fn()}
          onDone={vi.fn()} back={BACK}
          onOpenNote={vi.fn()}
          onOpenGame={vi.fn()}
        />
      </MemoryRouter>,
    )
  }

  it('never says every question was right when some were wrong', () => {
    renderTopicless({ t1: 0, t2: 1, t3: 2, t4: 0 })
    expect(screen.queryByText(/got every question right/i)).toBeNull()
    expect(screen.queryByText(/All correct/i)).toBeNull()
    // One nameless part is the whole paper over again, so no list of parts.
    expect(screen.queryByText('How each part went')).toBeNull()
    expect(screen.queryByText(/The paper/)).toBeNull()
    expect(screen.getByText('Questions to fix')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Fix these 2 questions/i })).toBeTruthy()
  })

  it('still congratulates a genuinely perfect paper', () => {
    renderTopicless({ t1: 0, t2: 0, t3: 0, t4: 0 })
    expect(screen.getByText(/got every question right/i)).toBeTruthy()
    expect(screen.getByText('Great work!')).toBeTruthy()
  })
})

describe('reviewing a tick-on-the-paper answer', () => {
  it('opens the row and shows the page once (the fallback figure is not drawn twice)', () => {
    const url = 'https://example.com/p2.jpg'
    const QS = [{
      id: 't1', n: 1, text: 'Question 1 — tick the correct answer on the paper.',
      options: ['A', 'B', 'C', 'D'], correctAnswer: 0, imageUrl: url,
      tickPage: { imageUrl: url, zones: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.2 }, { x: 0.1, y: 0.3 }, { x: 0.1, y: 0.4 }], zoneSize: 0.03 },
    }]
    const marked = markPaper({ questions: QS, answers: { t1: 2 } })
    const { container } = render(
      <MemoryRouter>
        <QuizResults
          paper={{ id: 'p3', title: 'Special Paper' }} mode={QUIZ_MODE.PRACTICE} marked={marked}
          questions={QS} timeUsedSec={10} flagCount={0} reason="completed"
          onFixup={vi.fn()} onRetry={vi.fn()} onDone={vi.fn()} back={BACK} onOpenNote={vi.fn()} onOpenGame={vi.fn()}
        />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText(/Question 1 — tick the correct answer/i))
    expect(container.querySelectorAll(`img[src="${url}"]`)).toHaveLength(1)
  })
})

describe('reviewing a question shows it as it was asked', () => {
  const doc = (content) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
  const QS = [{
    id: 'u31', n: 31, section: 'Vocabulary',
    textJSON: doc([{ type: 'text', text: 'The girl was ' }, { type: 'text', text: 'very tired', marks: [{ type: 'underline' }] }, { type: 'text', text: '.' }]),
    text: 'The girl was very tired.',
    sharedInstruction: '<p>Choose the answer that gives the right meaning of the underlined word or group of words.</p>',
    options: ['(picture: knife)', '(picture: hoe)'],
    optionMedia: [{ imageUrl: 'https://example.com/knife.png' }, { imageUrl: 'https://example.com/hoe.png' }],
    correctAnswer: 1,
  }]

  it('opens a row to the instruction, the underlined stem and both option pictures', async () => {
    const marked = markPaper({ questions: QS, answers: { u31: 0 } })
    const { container } = render(
      <MemoryRouter>
        <QuizResults
          paper={{ id: 'p1', title: 'English 2021', year: 2021 }}
          mode={QUIZ_MODE.PRACTICE} marked={marked} questions={QS}
          timeUsedSec={60} flagCount={0} reason="completed"
          onFixup={vi.fn()} onRetry={vi.fn()} onDone={vi.fn()} back={BACK} onOpenNote={vi.fn()} onOpenGame={vi.fn()}
        />
      </MemoryRouter>,
    )
    fireEvent.click(container.querySelector('.pq-ans-head'))
    const detail = container.querySelector('.pq-ans-detail')
    expect(detail.textContent).toContain('Choose the answer that gives the right meaning')
    // RichContent renders after a lazy import, so wait for the marks. The
    // default 1 s wait is too tight for that import on a loaded machine (the
    // plain-text fallback was still showing), so this one wait gets longer.
    await waitFor(
      () => expect(detail.querySelector('.pq-ans-stem u')?.textContent).toBe('very tired'),
      { timeout: 5000 },
    )
    const srcs = [...detail.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    expect(srcs).toEqual(expect.arrayContaining(['https://example.com/knife.png', 'https://example.com/hoe.png']))
  })
})

describe('the weekly board note', () => {
  it('says why a repeat exam earned no board points, and only then', () => {
    const { unmount } = renderResults({ mode: QUIZ_MODE.EXAM, reason: 'submitted', boardNote: 'not-first-try', freeSet: FREE_SET, unlocked: true })
    expect(screen.getByText(/Leaderboard points count only on your first full try of a paper/)).toBeTruthy()
    expect(screen.getByText(/still counts for your best score/)).toBeTruthy()
    unmount()
    renderResults({ mode: QUIZ_MODE.EXAM, reason: 'submitted', boardNote: null, freeSet: FREE_SET, unlocked: true })
    expect(screen.queryByText(/first full try/)).toBeNull()
  })

  it('never shows on practice', () => {
    renderResults({ boardNote: 'not-first-try', freeSet: FREE_SET, unlocked: true })
    expect(screen.queryByText(/first full try/)).toBeNull()
  })
})

describe('what the run was called', () => {
  const HALF = { q1: 0, q2: 1 }
  const half = () => markPaper({ questions: QUESTIONS, answers: HALF })

  it('says a free run finished the free questions, not the paper', () => {
    renderResults({ marked: half(), freeSet: FREE_SET, unlocked: false })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Free questions finished')
    expect(screen.queryByText('Paper finished')).toBeNull()
  })

  it('shows no lock after practising mistakes', () => {
    renderResults({ marked: half(), freeSet: FREE_SET, unlocked: false, fixup: true })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mistakes practised')
    expect(screen.queryByText(/more questions in this paper/i)).toBeNull()
  })

  it('opens an old result as the learner\'s answers, dated, and says when the paper has changed', () => {
    renderResults({
      mode: QUIZ_MODE.EXAM, reason: 'review', marked: half(), unlocked: true, timeUsedSec: null,
      review: { whenMs: Date.UTC(2026, 11, 3, 12), changed: true },
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your answers')
    expect(screen.getByText(/Exam · 3 December 2026/)).toBeTruthy()
    expect(screen.getByText(/This paper has changed since you did it/)).toBeTruthy()
    expect(screen.queryByText(/Time used/)).toBeNull()
  })
})

describe('the parts of the paper', () => {
  const QS = [
    { id: 'a', n: 1, section: 'Grammar', text: 'One', options: ['x', 'y'], correctAnswer: 0 },
    { id: 'b', n: 2, section: 'Spelling', text: 'Two', options: ['x', 'y'], correctAnswer: 0 },
  ]
  it('lists them when the paper names more than one', () => {
    renderResults({ questions: QS, marked: markPaper({ questions: QS, answers: { a: 0, b: 1 } }), unlocked: true })
    expect(screen.getByText('How each part went')).toBeTruthy()
    expect(screen.getByText('1 missed in this part.')).toBeTruthy()
  })
})

describe('what to do about a weak topic', () => {
  const QS = [
    { id: 'a', n: 1, topic: 'Tenses', text: 'One', options: ['x', 'y'], correctAnswer: 0 },
    { id: 'b', n: 2, topic: 'Plurals', text: 'Two', options: ['x', 'y'], correctAnswer: 0 },
  ]
  it('links the topics that have somewhere to go and leaves the rest plain', () => {
    renderResults({
      questions: QS, marked: markPaper({ questions: QS, answers: { a: 1, b: 1 } }), unlocked: true,
      topicLinks: { Tenses: { note: '/notes/n1', practise: '/take-quiz?subject=english&topic=tenses' }, Plurals: { note: null, practise: null } },
    })
    expect(screen.getByRole('link', { name: 'Read the note on Tenses' })).toHaveAttribute('href', '/notes/n1')
    expect(screen.getByRole('link', { name: 'Practise Tenses' })).toHaveAttribute('href', '/take-quiz?subject=english&topic=tenses')
    expect(screen.queryByRole('link', { name: /Plurals/ })).toBeNull()
  })

  it('promises explanations for the missed questions only when each has one', () => {
    const marked = markPaper({ questions: QS, answers: { a: 1, b: 0 } })
    const { unmount } = renderResults({ questions: QS, marked, unlocked: true })
    expect(screen.queryByText(/explained one by one/)).toBeNull()
    expect(screen.getByText(/You see the right answer to each one/)).toBeTruthy()
    unmount()
    const explained = [{ ...QS[0], explanation: 'Because.', explanationStatus: 'approved' }, QS[1]]
    renderResults({ questions: explained, marked, unlocked: true })
    expect(screen.getByText(/explained one by one/)).toBeTruthy()
  })
})

describe('weekly board points', () => {
  it('says the points an exam earned, with the way to the board', () => {
    const { unmount } = renderResults({ mode: QUIZ_MODE.EXAM, reason: 'submitted', boardPoints: 66, unlocked: true })
    expect(screen.getByText('+66 points.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See your place this week' })).toHaveAttribute('href', '/papers/leaderboard')
    unmount()
    // A server that does not send points yet, or a hand-in that earned none.
    renderResults({ mode: QUIZ_MODE.EXAM, reason: 'submitted', unlocked: true })
    expect(screen.queryByRole('link', { name: 'See your place this week' })).toBeNull()
  })
})

describe('one clear next step', () => {
  const QS = Array.from({ length: 9 }, (_, i) => ({ id: `w${i}`, n: i + 1, text: `Stem ${i + 1}`, options: ['x', 'y'], correctAnswer: 0 }))
  const wrong = Object.fromEntries(QS.map((q, i) => [q.id, i < 7 ? 1 : 0]))
  const primaries = () => [...document.querySelectorAll('.lhx-btn-primary')].map((b) => b.textContent)

  it('leads with the mistakes, and puts the other choices above the answers', () => {
    const onFixup = vi.fn()
    renderResults({ questions: QS, marked: markPaper({ questions: QS, answers: wrong }), unlocked: true, onFixup })
    expect(primaries()).toEqual(['Fix these 7 questions'])
    fireEvent.click(screen.getByRole('button', { name: 'Fix these 7 questions' }))
    expect(onFixup).toHaveBeenCalledTimes(1)
    const review = screen.getByText('Go through the paper')
    for (const name of ['Try the whole paper again', 'Back to past papers']) {
      const button = screen.getByRole('button', { name })
      expect(button.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('opens on five of the wrong answers, with the rest one tap away', () => {
    renderResults({ questions: QS, marked: markPaper({ questions: QS, answers: wrong }), unlocked: true })
    expect(document.querySelectorAll('.pq-ans-row')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }))
    expect(document.querySelectorAll('.pq-ans-row')).toHaveLength(7)
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
  })

  it('sends a perfect paper back to the papers', () => {
    renderResults({ freeSet: FREE_SET, unlocked: true })
    expect(primaries()).toEqual(['Back to past papers'])
  })
})
