/**
 * /admin/question-review: the badge counts the whole queue (it used to show
 * the page size, 200), the rest can be loaded, and questions with no topic
 * are marked and can be picked out.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
const mockControl = vi.hoisted(() => ({ value: {} }))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), setDoc: vi.fn(), serverTimestamp: vi.fn(),
  onSnapshot: (_ref, next) => { next({ exists: () => true, data: () => mockControl.value }); return () => {} },
}))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/questionBankService', () => ({ parseBankQuestion: (row) => (row.data ? JSON.parse(row.data) : row.question || null) }))

const mockLoad = vi.fn()
const mockCount = vi.fn()
const mockEdit = vi.fn(async () => {})
const mockApprove = vi.fn(async () => {})
const mockMerge = vi.fn(async () => {})
const mockClear = vi.fn()
const mockAside = vi.fn()
const mockOriginal = vi.fn(async () => null)
const mockTopic = vi.fn(async () => {})
vi.mock('../lib/adminQuestionBankService', () => ({
  QUEUE_LIMIT: 2,
  loadReviewQueue: (...a) => mockLoad(...a),
  countReviewQueue: (...a) => mockCount(...a),
  approveQuestion: (...a) => mockApprove(...a), editAndApproveQuestion: (...a) => mockEdit(...a), rejectQuestion: vi.fn(),
  archiveQuestion: vi.fn(), keepPrivateQuestion: vi.fn(), mergeWithExisting: (...a) => mockMerge(...a),
  clearReviewQueue: (...a) => mockClear(...a),
  loadSetAside: (...a) => mockAside(...a),
  loadBankQuestion: (...a) => mockOriginal(...a),
  setQuestionTopic: (...a) => mockTopic(...a),
  takeOutTypedChoices: (...a) => typed.takeOut(...a), putTypedChoicesBack: (...a) => typed.putBack(...a),
}))
const typed = vi.hoisted(() => ({ find: null, takeOut: null, putBack: null }))

const tidy = vi.hoisted(() => ({ findCopies: null, putCopiesAway: null, chooseAnswer: null, undoTidy: null }))
vi.mock('../lib/bankTidyService', () => ({
  findCopies: (...a) => tidy.findCopies(...a), putCopiesAway: (...a) => tidy.putCopiesAway(...a),
  chooseAnswer: (...a) => tidy.chooseAnswer(...a), undoTidy: (...a) => tidy.undoTidy(...a),
  findTypedTwice: (...a) => typed.find(...a),
}))

const pictures = vi.hoisted(() => ({ look: null, bring: null, undo: null }))
vi.mock('../lib/bankPicturesService', () => ({
  lookForPictures: (...a) => pictures.look(...a), bringPicturesBack: (...a) => pictures.bring(...a), undoShared: (...a) => pictures.undo(...a),
}))

const topics = vi.hoisted(() => ({ suggestTopics: null, fileTopics: null, askClaudeForTopics: null, undoTopics: null }))
vi.mock('../lib/bankTopicsService', async (importOriginal) => ({
  askGroups: (await importOriginal()).askGroups,
  suggestTopics: (...a) => topics.suggestTopics(...a), fileTopics: (...a) => topics.fileTopics(...a),
  askClaudeForTopics: (...a) => topics.askClaudeForTopics(...a), undoTopics: (...a) => topics.undoTopics(...a),
}))

const answers = vi.hoisted(() => ({ planAnswers: null, checkAnswers: null, changeAnswer: null, changedAnswers: null, undoAnswer: null, undoRun: null }))
vi.mock('../lib/bankAnswersService', () => ({
  planAnswers: (...a) => answers.planAnswers(...a), checkAnswers: (...a) => answers.checkAnswers(...a),
  changeAnswer: (...a) => answers.changeAnswer(...a), changedAnswers: (...a) => answers.changedAnswers(...a),
  undoAnswer: (...a) => answers.undoAnswer(...a), undoRun: (...a) => answers.undoRun(...a),
}))

import QuestionReviewQueue from './QuestionReviewQueue'

const renderPage = () => render(<MemoryRouter><ToastProvider><QuestionReviewQueue /></ToastProvider></MemoryRouter>)
const page = rows => { mockLoad.mockReset(); mockLoad.mockResolvedValueOnce({ rows, error: null, cursor: 'z', done: true }) }

const q1 = { id: 'a', preview: 'Pattern question', grade: '7', subject: 'special-paper-1', reviewStatus: 'needs_admin', aiReview: { recommendation: 'approve' } }
const q2 = { id: 'b', preview: 'Crop question', grade: '7', subject: 'special-paper-1', topic: 'Farming', reviewStatus: 'needs_admin' }
const q3 = { id: 'c', preview: 'Uniform question', reviewStatus: 'duplicate', duplicateOf: 'x', topic: 'Logic' }

beforeEach(() => {
  mockControl.value = {}
  mockLoad.mockReset()
  mockCount.mockResolvedValue(3)
  mockLoad
    .mockResolvedValueOnce({ rows: [q1, q2], error: null, cursor: 'b', done: false })
    .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
})

describe('QuestionReviewQueue', () => {
  it('counts the whole queue, not the page', async () => {
    renderPage()
    expect(await screen.findByText('3 to review')).toBeInTheDocument()
    expect(screen.getByText(/Loaded 2 of 3 questions/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Load 2 more/ }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(mockLoad).toHaveBeenLastCalledWith({ cursor: 'b' })
  })

  it('marks and filters questions with no topic', async () => {
    renderPage()
    const card = (await screen.findByText('Pattern question')).closest('.rounded-2xl')
    expect(within(card).getByText('No topic')).toBeInTheDocument()
    expect(within(card).getByText('Special Paper 1')).toBeInTheDocument()
    expect(within(card).getByText('Grade 7')).toBeInTheDocument()
    expect(within(card).getByText('The checker suggests approving')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^No topic \(1\)/ }))
    expect(screen.getByText('Pattern question')).toBeInTheDocument()
    expect(screen.queryByText('Crop question')).not.toBeInTheDocument()
  })

  it('loads the next page once every loaded question is dealt with', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: false })
      .mockResolvedValueOnce({ rows: [q3], error: null, cursor: 'c', done: true })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('Uniform question')).toBeInTheDocument()
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument()
  })

  it('never calls a failed read "all caught up"', async () => {
    mockLoad.mockReset()
    mockLoad
      .mockResolvedValueOnce({ rows: [], error: 'offline', cursor: null, done: true })
      .mockResolvedValueOnce({ rows: [q1], error: null, cursor: 'a', done: true })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('offline')
    expect(screen.queryByText('All caught up!')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Pattern question')).toBeInTheDocument()
  })

  it('sends only what was changed, and locks a field with maths in it', async () => {
    const stem = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'Work out ' }, { type: 'mathFraction', attrs: { num: '1', den: '2' } },
    ] }] })
    mockLoad.mockReset()
    mockLoad.mockResolvedValueOnce({
      rows: [{ ...q1, question: { type: 'short_answer', text: stem, explanation: 'Half.' } }], error: null, cursor: 'a', done: true,
    })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit and approve' }))
    expect(screen.getByLabelText('Question')).toHaveAttribute('readonly')
    await userEvent.type(screen.getByLabelText(/Marking guide/), ' Yes.')
    await userEvent.click(screen.getByRole('button', { name: /Save & approve/ }))
    expect(mockEdit).toHaveBeenCalledWith('a', { marks: 1, explanation: 'Half. Yes.' }, 'admin1')
  })

  const mcq = { type: 'mcq', text: 'Which is a noun?', options: ['run', 'table', 'quickly', 'blue'], correctAnswer: 1 }

  it('shows every choice, with the right one marked', async () => {
    page([{ ...q1, question: mcq }])
    renderPage()
    await waitFor(() => expect(screen.getAllByRole('listitem').map(li => li.textContent))
      .toEqual(['A.run', 'B.table✓ Right answer', 'C.quickly', 'D.blue']))
  })

  it('never shows an answer nobody chose, and cannot approve it', async () => {
    page([{ ...q1, question: { ...mcq, correctAnswer: 0, answerKnown: false } }])
    renderPage()
    expect(await screen.findByText('No answer chosen')).toBeInTheDocument()
    expect(screen.queryByText(/Right answer/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('shows the question a duplicate repeats and merges with one tap', async () => {
    mockOriginal.mockResolvedValueOnce({ id: 'x', preview: 'Uniform question (first)' })
    page([q3])
    renderPage()
    expect(await screen.findByText('Uniform question (first)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Same question, merge' }))
    expect(mockMerge).toHaveBeenCalledWith('c', 'x', 'admin1')
  })

  it('approves all the checker suggests, after asking, and leaves out one with no answer', async () => {
    mockApprove.mockClear()
    const row = (id, question) => ({ ...q1, id, preview: `Q ${id}`, question })
    page([row('1', mcq), row('2', mcq), row('3', { ...mcq, answerKnown: false }), q2])
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Checker says approve \(3\)/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Approve all 2' }))
    expect(mockApprove).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Approve 2' }))
    expect(await screen.findByText('2 questions approved.')).toBeInTheDocument()
    expect(mockApprove.mock.calls.map(c => c[0])).toEqual(['1', '2'])
  })

  it('files a question under the suggested topic only when asked', async () => {
    mockApprove.mockClear()
    page([{ ...q1, aiReview: { recommendation: 'approve', suggestedTopic: 'Nutrition', scores: { answerCorrectness: 30, accuracy: 90 } } }])
    renderPage()
    expect(await screen.findByText(/Check the marked answer/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Approve under this topic' }))
    expect(mockApprove).toHaveBeenCalledWith('a', 'admin1', 'Nutrition', null) // no grade: nobody has said which one teaches it
  })

  it('clears the waiting list only after asking, and says what is left', async () => {
    mockClear.mockResolvedValueOnce({ looked: 3, approved: 1, merged: 1, kept: 1, stopped: false })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Clear the waiting list' }))
    expect(mockClear).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Clear the list' }))
    expect(await screen.findByText(/1 approved, 1 copies put away\. 1 left for you/)).toBeInTheDocument()
    expect(mockClear.mock.calls[0][0].adminUid).toBe('admin1')
  })

  it('says what the checker did by itself, and offers the button only when it is not working', async () => {
    const at = { toMillis: () => Date.now() - 60e3, toDate: () => new Date() }
    mockControl.value = { autoApprove: true, sweep: { lastRunAt: at, today: { approved: 1200, merged: 30, aside: 4 }, held: 'day' } }
    const { unmount } = renderPage()
    expect(await screen.findByText(/1,200 approved, 30 copies put away, 4 not shared/)).toBeInTheDocument()
    expect(screen.getByText(/carries on with the rest tomorrow/)).toBeInTheDocument()
    expect(await screen.findByText('3 to review')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear the waiting list' })).not.toBeInTheDocument()
    unmount()
    page([q1])
    mockControl.value = { ...mockControl.value, paused: true }
    renderPage()
    expect(await screen.findByRole('button', { name: 'Clear the waiting list' })).toBeInTheDocument()
    expect(screen.getByText(/The checker is paused/)).toBeInTheDocument()
  })

  it('lists what was not shared, with the reason, and can share one after all', async () => {
    mockApprove.mockClear()
    mockAside.mockResolvedValueOnce({ rows: [{ id: 'k', preview: 'Kept question', reviewStatus: 'private_saved', question: mcq, autoReview: { reason: 'Its picture is no longer there.' } }], cursor: 'k', done: true })
    page([])
    mockCount.mockResolvedValue(0)
    renderPage()
    const summary = await screen.findByText('Questions the checker did not share')
    expect(mockAside).not.toHaveBeenCalled()
    await userEvent.click(summary)
    expect(await screen.findByText('Its picture is no longer there.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(mockApprove).toHaveBeenCalledWith('k', 'admin1')
    await waitFor(() => expect(screen.queryByText('Its picture is no longer there.')).not.toBeInTheDocument())
  })

  describe('copies', () => {
    const copy = id => ({ id, source: 'quiz_studio', savedAt: 1 })
    const plan = {
      waiting: 3, putAway: 3, notCompared: 4,
      groups: [{ keep: 'a', shared: false, topic: '', copies: [copy('c'), copy('d')] }, { keep: 'e', shared: true, topic: '', copies: [copy('f')] }],
      answers: [[{ id: 'old', shared: true, ids: ['old'] }, { id: 'new', shared: false, ids: ['new', 'b'] }]],
    }
    beforeEach(() => {
      mockOriginal.mockImplementation(async id => ({ id, preview: `Question ${id}` }))
      tidy.findCopies = vi.fn(async () => plan)
      tidy.putCopiesAway = vi.fn(async groups => ({ putAway: groups.flatMap(g => g.copies).length, failed: 0 }))
      tidy.chooseAnswer = vi.fn(async () => ({ putAway: 2 }))
      tidy.undoTidy = vi.fn(async () => 3)
    })

    it('counts them first, and puts them away only after asking', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Look for copies' }))
      expect(await screen.findByText(/3 extra copies of 2 questions/)).toBeInTheDocument()
      expect(screen.getByText(/^4 questions are left out/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Put away all 3' }))
      expect(tidy.putCopiesAway).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: 'Put away 3' }))
      expect(await screen.findByText('3 copies put away.')).toBeInTheDocument()
      expect(tidy.putCopiesAway.mock.calls[0][0]).toEqual(plan.groups)
      await waitFor(() => expect(tidy.findCopies).toHaveBeenCalledTimes(2))
    })

    it('shows one group at a time, and keeps the rest on show after one is put away', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Look for copies' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Go through them one by one' }))
      expect(await screen.findByText('Question a')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Put away 2 copies' }))
      expect(await screen.findByText(/1 extra copy of 1 question\./)).toBeInTheDocument()
      expect(tidy.putCopiesAway).toHaveBeenCalledWith([plan.groups[0]])
      expect(screen.queryByText('Question a')).not.toBeInTheDocument()
      // The kept one leaves the list below too, until it is read again.
      expect(screen.queryByText('Pattern question')).not.toBeInTheDocument()
      expect(screen.getByText('Question e')).toBeInTheDocument()
    })

    it('shows two answers side by side and saves the one a person chooses', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Look for copies' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Same question, different answers (1)' }))
      expect(await screen.findByText('Question old')).toBeInTheDocument()
      expect(screen.getByText('Teachers use this one now')).toBeInTheDocument()
      await userEvent.click(screen.getAllByRole('button', { name: 'This answer is right' })[1])
      expect(tidy.chooseAnswer).toHaveBeenCalledWith(['old', 'new', 'b'], 'new')
      await waitFor(() => expect(screen.queryByText('Question old')).not.toBeInTheDocument())
    })

    it('undoes the last clean-up after asking, also when nothing is waiting', async () => {
      mockControl.value = { tidy: { run: 'run-1', count: 3, at: { toMillis: () => 1 } } }
      mockCount.mockResolvedValue(0)
      page([])
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
      expect(tidy.undoTidy).not.toHaveBeenCalled()
      page([])
      await userEvent.click(screen.getByRole('button', { name: 'Undo it' }))
      expect(await screen.findByText('3 questions put back.')).toBeInTheDocument()
      expect(tidy.undoTidy).toHaveBeenCalledWith('run-1')
    })
  })

  describe('choices typed twice', () => {
    const item = (id, over = {}) => ({ id, ids: [id], shared: false, before: `Factor of 12 (${id})? A. 5 B. 4`, after: `Factor of 12 (${id})?`, ...over })
    beforeEach(() => {
      typed.find = vi.fn(async () => ({
        found: [item('m1', { ids: ['m1', 'm9'], shared: true }), item('m2')], quizzes: [{ id: 'z', title: 'Numbers quiz', numbers: [3, 4] }],
      }))
      typed.takeOut = vi.fn(async ({ ids }) => ids)
      typed.putBack = vi.fn(async ({ ids }) => ids)
      mockOriginal.mockImplementation(async id => ({
        id, data: JSON.stringify({ type: 'mcq', text: item(id).before, options: ['5', '4'], correctAnswer: 1 }),
      }))
    })
    afterEach(() => { mockOriginal.mockImplementation(async id => ({ id, preview: `Question ${id}` })) })

    it('shows each question before and after, and changes one only when it is pressed', async () => {
      renderPage()
      const box = await screen.findByRole('region', { name: 'Choices typed twice' })
      await userEvent.click(within(box).getByRole('button', { name: 'Look for them' }))
      expect(await within(box).findByText(/^2 questions in the bank/)).toBeInTheDocument()
      expect(within(box).getByText('Numbers quiz: questions 3, 4')).toBeInTheDocument()
      // Looked up again each time: the plain words are swapped for the formatted ones once those are ready.
      await waitFor(() => {
        expect(within(box).getByText('Factor of 12 (m1)? A. 5 B. 4')).toBeInTheDocument()
        expect(within(box).getByText('Factor of 12 (m1)?')).toBeInTheDocument()
      }, { timeout: 5000 })
      expect(within(box).getByText('Its copy changes with it.')).toBeInTheDocument()
      expect(typed.takeOut).not.toHaveBeenCalled()

      await userEvent.click(within(box).getAllByRole('button', { name: 'Change this one' })[0])
      expect(await within(box).findByText('Changed')).toBeInTheDocument()
      expect(typed.takeOut).toHaveBeenCalledTimes(1)
      expect(typed.takeOut).toHaveBeenCalledWith(expect.objectContaining({ ids: ['m1', 'm9'] }))
      await userEvent.click(within(box).getByRole('button', { name: 'Undo' }))
      await waitFor(() => expect(within(box).getAllByRole('button', { name: 'Change this one' })).toHaveLength(2))
    })

    it('asks before it changes all that are shown, and says when one had changed since', async () => {
      typed.takeOut = vi.fn(async ({ ids }) => (ids[0] === 'm2' ? [] : ids))
      renderPage()
      const box = await screen.findByRole('region', { name: 'Choices typed twice' })
      await userEvent.click(within(box).getByRole('button', { name: 'Look for them' }))
      await userEvent.click(await within(box).findByRole('button', { name: 'Change the 2 shown here' }))
      expect(typed.takeOut).not.toHaveBeenCalled()
      await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Change 2' }))
      expect(await screen.findByText('1 question changed.')).toBeInTheDocument()
      expect(await screen.findByText(/1 question had changed since you looked/)).toBeInTheDocument()
    })
  })

  describe('pictures', () => {
    const found = {
      refused: { papers: 2, pictures: 42, questions: 39, gone: 1, failed: 0 },
      shared: { pictures: 6, words: 1, alone: 300, unsure: 2, lost: 3, failed: 0, read: { papers: 160, questions: 5593 } },
    }
    beforeEach(() => {
      pictures.look = vi.fn(async () => found)
      pictures.bring = vi.fn(async () => found)
      pictures.undo = vi.fn(async () => 307)
    })

    it('counts what is missing first, and brings it back only after asking', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Look for pictures' }))
      expect(await screen.findByText('42 pictures in 39 questions can be opened again (2 of them in copied papers).')).toBeInTheDocument()
      expect(screen.getByText('7 questions can get back the map, picture or passage shared with other questions.')).toBeInTheDocument()
      expect(screen.getByText('2 questions may have lost one, but the papers they are in do not agree.')).toBeInTheDocument()
      expect(screen.getByText('3 questions may have lost one, but no paper has the same question now.')).toBeInTheDocument()
      expect(screen.getByText('The words were compared with 5,593 questions in 160 papers.')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Bring them back' }))
      expect(pictures.bring).not.toHaveBeenCalled()
      await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Bring them back' }))
      expect(await screen.findByText(/42 pictures opened, and 7 questions got a map or passage back/)).toBeInTheDocument()
      expect(pictures.bring).toHaveBeenCalledWith(found)
      // The list is read again, so the pictures on screen are asked for again.
      await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2))
    })

    it('says so when it did not work, and offers it again', async () => {
      pictures.look = vi.fn(async () => { throw new Error('offline') })
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Look for pictures' }))
      expect(await screen.findByText(/That did not work/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Look for pictures' })).toBeEnabled()
    })

    it('can take the maps out again', async () => {
      mockControl.value = { shared: { run: 'run-00001', count: 7 } }
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
      await userEvent.click(screen.getByRole('button', { name: 'Undo it' }))
      expect(await screen.findByText('307 questions put back as before.')).toBeInTheDocument()
      expect(pictures.undo).toHaveBeenCalledWith('run-00001')
    })
  })

  describe('topics', () => {
    const LIST = 'special-paper|7'
    const ask = (ids, topic, sure) => ({ ids, list: LIST, subject: 'special-paper-1', grade: '7', text: `Text ${ids[0]}`, answer: '', topic, subtopic: '', sure })
    const plan = () => ({
      rows: 4, askAtOnce: 30, mostPerCallUsd: 0.04,
      questions: [ask(['a', 'k'], 'Number Series', true), ask(['m'], 'Codes', true), ask(['u'], '', false)],
      lists: { [LIST]: [{ label: 'Number Series', subtopics: [] }, { label: 'Codes', subtopics: [] }] },
    })
    beforeEach(() => {
      mockTopic.mockClear()
      topics.suggestTopics = vi.fn(async () => plan())
      topics.fileTopics = vi.fn(async items => ({ filed: items.flatMap(i => i.ids).length, failed: 0 }))
      topics.askClaudeForTopics = vi.fn(async () => ({ topics: { u: 'Codes' }, failed: 0 }))
      topics.undoTopics = vi.fn(async () => 3)
    })
    const look = async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Suggest topics' }))
      expect(await screen.findByText(/4 questions without a topic\. 3 clearly fit one, and 1 need a look/)).toBeInTheDocument()
    }

    it('saves all the clear ones together, only after asking', async () => {
      await look()
      const card = screen.getByText('Pattern question').closest('.rounded-2xl')
      expect(within(card).getByText('Number Series')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Save all 3' }))
      expect(topics.fileTopics).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: 'Save 3' }))
      expect(await screen.findByText('3 questions now have a topic.')).toBeInTheDocument()
      expect(topics.fileTopics.mock.calls[0][0].map(q => [q.ids, q.topic])).toEqual([[['a', 'k'], 'Number Series'], [['m'], 'Codes']])
      expect(within(card).queryByText('No topic')).not.toBeInTheDocument()
      expect(screen.getByText(/1 question without a topic/)).toBeInTheDocument()
    })

    it('lets a person change a topic before it is saved', async () => {
      await look()
      await userEvent.click(screen.getByRole('button', { name: /^Need a look \(1\)/ }))
      expect(screen.getByRole('button', { name: 'Save this topic' })).toBeDisabled()
      mockOriginal.mockResolvedValueOnce({ id: 'u', preview: 'Text u', question: mcq })
      await userEvent.click(screen.getByRole('button', { name: 'See the whole question' }))
      // RichContent draws its words twice while it loads, so look again until they stay.
      await waitFor(() => expect(screen.getByText('quickly')).toBeInTheDocument())
      await userEvent.type(screen.getByLabelText('Topic'), 'Codes')
      await userEvent.click(screen.getByRole('button', { name: 'Save this topic' }))
      await waitFor(() => expect(topics.fileTopics.mock.calls[0][0][0]).toMatchObject({ ids: ['u'], topic: 'Codes' }))
    })

    it('shows the grade a topic is taught in, and lets a person choose it', async () => {
      const list = [{ label: 'Fractions', subtopics: [], grades: { old: ['G7', 'G6', 'G5', 'G4'], new: ['G6', 'G5', 'G4'] } }]
      topics.suggestTopics = vi.fn(async () => ({
        ...plan(), rows: 2, lists: { [LIST]: list },
        questions: [
          { ...ask(['a'], 'Fractions', true), topicGrade: { old: 'G5', new: 'G5' } },
          { ...ask(['u'], 'Fractions', false), topicGrade: { old: '', new: '' } },
        ],
      }))
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Suggest topics' }))
      expect(await screen.findByText(/The topic’s grade is clear for 1\./)).toBeInTheDocument()
      const card = screen.getByText('Pattern question').closest('.rounded-2xl')
      expect(within(card).getByText('Fractions, Grade 5')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: /^Need a look \(1\)/ }))
      const old = screen.getByLabelText('Topic’s grade, old syllabus')
      expect(old).toHaveDisplayValue('Not clear: Grade 4, 5, 6 or 7')
      await userEvent.selectOptions(old, 'Grade 4')
      await userEvent.click(screen.getByRole('button', { name: 'Save this topic' }))
      await waitFor(() => expect(topics.fileTopics.mock.calls[0][0][0]).toMatchObject({ ids: ['u'], topic: 'Fractions', topicGrade: { old: 'G4', new: '' } }))
    })

    it('says what Claude can cost before asking, and leaves the saving to a person', async () => {
      await look()
      await userEvent.click(screen.getByRole('button', { name: 'Ask Claude about these 1' }))
      expect(screen.getByText(/costs at most \$0\.05/)).toBeInTheDocument()
      expect(topics.askClaudeForTopics).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: 'Ask Claude' }))
      expect(await screen.findByText('Claude suggests this topic')).toBeInTheDocument()
      expect(screen.getByLabelText('Topic')).toHaveValue('Codes')
      expect(topics.fileTopics).not.toHaveBeenCalled()
    })

    it('adds a topic on a card, and the question stays on the list', async () => {
      renderPage()
      await userEvent.click(await screen.findByRole('button', { name: 'Add a topic' }))
      await userEvent.type(screen.getByLabelText('Topic'), 'Picture Series')
      await userEvent.click(screen.getByRole('button', { name: 'Save the topic' }))
      expect(mockTopic).toHaveBeenCalledWith('a', { topic: 'Picture Series', subtopic: '', topicGrade: { old: '', new: '' } })
      const card = screen.getByText('Pattern question').closest('.rounded-2xl')
      expect(await within(card).findByText('Picture Series')).toBeInTheDocument()
    })
  })

  const saved = (id, question, version, settled = true) => ({ id, data: JSON.stringify(question), version, settled })
  const ticked = () => screen.getAllByRole('listitem').map(li => li.textContent).filter(t => t.includes('✓'))

  it('changes the marked answer of a question and its copies, and puts it back', async () => {
    mockOriginal.mockResolvedValue({ id: 'x', question: mcq })
    page([{ ...q3, question: mcq }])
    answers.changeAnswer = vi.fn(async () => ({ run: 'run1', rows: [saved('c', { ...mcq, correctAnswer: 3 }, 2), saved('x', { ...mcq, correctAnswer: 3 }, 2)] }))
    answers.undoAnswer = vi.fn(async () => ({ rows: [saved('c', mcq, 3, false), saved('x', mcq, 3, false)] }))
    renderPage()
    // One on the question itself, one on the question it repeats, which teachers use.
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Change the answer' })).toHaveLength(2))
    await userEvent.click(screen.getAllByRole('button', { name: 'Change the answer' })[0])
    await userEvent.click(screen.getByRole('radio', { name: /blue/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save the answer' }))
    expect(answers.changeAnswer.mock.calls[0].slice(1)).toEqual([{ choice: 3 }])
    expect(await screen.findByText(/on this question and 1 copy of it/)).toBeInTheDocument()
    expect(ticked()).toEqual([expect.stringMatching(/^D\.blue/), expect.stringMatching(/^D\.blue/)])
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(answers.undoAnswer).toHaveBeenCalledWith('run1')
    await waitFor(() => expect(ticked()).toEqual([expect.stringMatching(/^B\.table/), expect.stringMatching(/^B\.table/)]))
  })

  it('lets an admin choose an answer nobody has chosen, which makes it ready to approve', async () => {
    page([{ ...q1, question: { ...mcq, answerKnown: false } }])
    answers.changeAnswer = vi.fn(async () => ({ run: 'run1', rows: [saved('a', mcq, 2)] }))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Choose the answer' }))
    expect(screen.getByRole('button', { name: 'Save the answer' })).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /table/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save the answer' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled())
  })

  const found = { id: 'x', used: true, copies: 2, state: 'differs', choice: 3, right: 1, working: 'Blue is not a noun here.', explanation: 'Because.', yours: false }
  const plan = over => ({ questions: [], found: [], checked: 0, atOnce: 8, leftOut: { picture: 0, unknown: 0, written: 0, broken: 0, missing: 0 }, budget: { leftUsd: 11.6 }, ...over })
  const box = () => within(screen.getByRole('region', { name: 'Answers' }))

  it('shows the most a check can cost, and asks Claude only after a yes', async () => {
    const todo = Array.from({ length: 60 }, (_, i) => ({ ids: [`t${i}`], used: true, mostUsd: 0.02 }))
    answers.planAnswers = vi.fn(async () => plan({ questions: todo, leftOut: { picture: 2, unknown: 7, written: 0, broken: 0, missing: 1 } }))
    answers.checkAnswers = vi.fn(async () => ({ done: 50, findings: 0, noPicture: 0, failed: 0, stopped: null }))
    renderPage()
    await screen.findByText('Pattern question')
    await userEvent.click(box().getByRole('button', { name: 'Count the questions' }))
    expect(await box().findByText(/60 questions not checked yet: 60 that teachers use now\./)).toBeInTheDocument()
    expect(box().getByText(/7 questions may have lost a map or passage/)).toBeInTheDocument()
    expect(box().getByText(/3 questions need a picture/)).toBeInTheDocument()
    await userEvent.click(box().getByRole('button', { name: 'Check the ones teachers use (60)' }))
    expect(screen.getByText('$1.00')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('How many'), '60')
    expect(screen.getByText('$1.20')).toBeInTheDocument()
    expect(answers.checkAnswers).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('checkbox', { name: /Correct the wrong ones for me/ }))
    expect(screen.getByText(/Claude changes no answer/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Check them' }))
    await waitFor(() => expect(answers.planAnswers).toHaveBeenCalledTimes(2))
    expect(answers.checkAnswers.mock.calls[0][0]).toHaveLength(60)
    expect(answers.checkAnswers.mock.calls[0][1].correct).toBe(false)
  })

  it('does not start a check that can cost more than is left this month', async () => {
    answers.planAnswers = async () => plan({ questions: [{ ids: ['t'], used: true, mostUsd: 0.02 }], budget: { leftUsd: 0.01 } })
    renderPage()
    await screen.findByText('Pattern question')
    await userEvent.click(box().getByRole('button', { name: 'Count the questions' }))
    await userEvent.click(await box().findByRole('button', { name: /teachers use \(1\)/ }))
    expect(screen.getByRole('button', { name: 'Check and correct them' })).toBeDisabled()
  })

  it('corrects by itself after a yes, says what it did, and puts a whole run back', async () => {
    page([{ ...q3, question: mcq }])
    mockOriginal.mockResolvedValue({ id: 'x', question: mcq })
    const change = (run, id) => ({ run, id, at: 1, mine: true, byClaude: true, batch: 'batch-1', copies: 1, from: 1, to: 3, noneBefore: false })
    answers.planAnswers = vi.fn(async () => plan({ questions: [{ ids: ['c'], used: true, mostUsd: 0.02 }] }))
    answers.checkAnswers = vi.fn(async (_q, { onRows }) => {
      onRows([{ ...saved('c', { ...mcq, correctAnswer: 3 }, 2, false), fixed: true }])
      return { done: 2, corrected: 2, findings: 0, noPicture: 0, failed: 0, stopped: null }
    })
    answers.changedAnswers = vi.fn(async () => [change('r1', 'x'), change('r2', 'y')])
    answers.undoRun = vi.fn(async (_b, { onRows }) => { onRows([saved('c', mcq, 3, false)]); return { back: 2, failed: 0 } })
    renderPage()
    await screen.findByRole('region', { name: 'Answers' })
    await userEvent.click(box().getByRole('button', { name: 'Count the questions' }))
    await userEvent.click(await box().findByRole('button', { name: /teachers use \(1\)/ }))
    expect(screen.getByRole('checkbox', { name: /Correct the wrong ones for me/ })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Check and correct them' }))
    expect(await box().findByText(/2 questions checked, 2 corrected, 0 to look at\./)).toBeInTheDocument()
    expect(answers.checkAnswers.mock.calls[0][1].correct).toBe(true)
    await waitFor(() => expect(ticked()[0]).toMatch(/^D\.blue/))

    await userEvent.click(box().getByRole('button', { name: 'Changed answers' }))
    expect(await box().findByText('Claude corrected 2 answers')).toBeInTheDocument()
    await userEvent.click(box().getByRole('button', { name: 'Undo all 2' }))
    expect(answers.undoRun).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Put them back' }))
    await waitFor(() => expect(answers.undoRun.mock.calls[0][0]).toBe('batch-1'))
    await waitFor(() => expect(ticked()[0]).toMatch(/^B\.table/))
  })

  it('shows where Claude disagrees, and one press takes its answer or keeps the marked one', async () => {
    mockOriginal.mockResolvedValue({ id: 'x', question: { ...mcq, explanation: 'Old guide' } })
    answers.planAnswers = async () => plan({ found: [found, { ...found, id: 'y', state: 'none', choice: null, right: 2 }] })
    answers.changeAnswer = vi.fn(async () => ({ run: 'run1', rows: [] }))
    renderPage()
    await screen.findByText('Pattern question')
    await userEvent.click(box().getByRole('button', { name: 'Count the questions' }))
    await userEvent.click(await box().findByRole('button', { name: 'Look at these 2' }))
    expect(await box().findByText('Claude’s answer: D')).toBeInTheDocument()
    expect(box().getByText('Claude finds more than one right choice')).toBeInTheDocument()
    await userEvent.click(box().getByRole('button', { name: 'D is right, use it' }))
    expect(answers.changeAnswer.mock.calls[0].slice(1)).toEqual([{ choice: 3, guide: 'Because.' }, { byClaude: true }])
    await waitFor(() => expect(box().queryByText('Claude’s answer: D')).not.toBeInTheDocument())
    await userEvent.click(box().getByRole('button', { name: 'B is right, keep it' }))
    expect(answers.changeAnswer.mock.calls[1].slice(1)).toEqual([{ choice: 1 }, { byClaude: false }])
  })
})
