/**
 * /admin/topic-tagging: the AI suggests, a person decides.
 *
 * Suggestions start unticked, a question no note topic fits has no tick,
 * Save writes only what was ticked, and the topic quizzes are rebuilt only
 * when the Rebuild button is pressed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../services/topicTaggingService', () => ({
  loadPaperIndex: vi.fn(),
  loadPaperQuestions: vi.fn(),
  suggestTopics: vi.fn(),
  saveTopics: vi.fn(),
  rebuildTopicQuizzes: vi.fn(),
}))

import TopicTaggingPage from './TopicTaggingPage'

const INDEX = [
  { id: 'p1', grade: '7', subject: 'science', year: 2019, quizId: 'qz1', quizStatus: 'attached' },
  { id: 'p2', grade: '7', subject: 'english', year: 2020, quizId: 'qz2', quizStatus: 'attached' },
]
const QUESTIONS = [
  { id: 'a', text: 'Which part of a flower makes pollen?', options: ['Anther', 'Petal'] },
  { id: 'b', text: 'How are coconut seeds spread?', options: ['Water', 'Wind'] },
  { id: 'c', text: 'Name a capital city.', options: [] },
]

function makeServices(overrides = {}) {
  return {
    loadPaperIndex: vi.fn().mockResolvedValue(INDEX),
    loadPaperQuestions: vi.fn().mockResolvedValue(QUESTIONS),
    suggestTopics: vi.fn().mockResolvedValue({
      suggestions: [
        { id: 'qz1__a', topic: 'Pollination' },
        { id: 'qz1__b', topic: 'Seed Dispersal' },
      ],
      noteTopics: [{ label: 'Pollination', grade: '7' }, { label: 'Seed Dispersal', grade: '5' }],
    }),
    saveTopics: vi.fn().mockResolvedValue(1),
    rebuildTopicQuizzes: vi.fn().mockResolvedValue({ topics: 4 }),
    ...overrides,
  }
}

async function openScience(user, services) {
  render(<MemoryRouter><TopicTaggingPage services={services} callGapMs={0} /></MemoryRouter>)
  const subject = await screen.findByRole('combobox', { name: /subject/i })
  await user.selectOptions(subject, 'science')
  await screen.findByText(/3 questions in all/)
}

describe('TopicTaggingPage', () => {
  let user
  beforeEach(() => { user = userEvent.setup(); localStorage.clear() })

  it('lists the subject’s papers with counts and asks for 3 questions', async () => {
    const services = makeServices()
    await openScience(user, services)
    expect(services.loadPaperQuestions).toHaveBeenCalledWith('qz1')
    expect(screen.getByText('2019')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /suggest topics for 3 questions/i })).toBeEnabled()
  })

  it('shows suggestions unticked, groups the unmatched question with no tick', async () => {
    const services = makeServices()
    await openScience(user, services)
    await user.click(screen.getByRole('button', { name: /suggest topics/i }))
    await screen.findByText('Suggested topics')

    expect(services.suggestTopics).toHaveBeenCalledTimes(1)
    expect(services.suggestTopics.mock.calls[0][0]).toMatchObject({ grade: '7', subject: 'science' })

    const boxes = screen.getAllByRole('checkbox').filter((b) => !/replace existing/i.test(b.closest('label')?.textContent || ''))
    expect(boxes.length).toBeGreaterThan(0)
    boxes.forEach((b) => expect(b).not.toBeChecked())

    const unmatched = screen.getByText('No matching note yet').closest('.ttg-group')
    expect(within(unmatched).getByText(/Name a capital city/)).toBeInTheDocument()
    expect(within(unmatched).queryByRole('checkbox')).toBeNull()

    expect(screen.getByText('Grade 5 notes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save 0 ticked topics/i })).toBeDisabled()
  })

  it('saves only the ticked question and rebuilds only when pressed', async () => {
    const services = makeServices()
    await openScience(user, services)
    await user.click(screen.getByRole('button', { name: /suggest topics/i }))
    await screen.findByText('Suggested topics')

    const group = screen.getByText('Pollination', { selector: '.ttg-topic' }).closest('.ttg-group')
    await user.click(within(group).getAllByRole('checkbox')[1])
    await user.click(screen.getByRole('button', { name: /save 1 ticked topic/i }))

    await waitFor(() => expect(services.saveTopics).toHaveBeenCalledTimes(1))
    expect(services.saveTopics).toHaveBeenCalledWith([{ quizId: 'qz1', questionId: 'a', topic: 'Pollination' }])
    expect(services.rebuildTopicQuizzes).not.toHaveBeenCalled()

    await user.click(await screen.findByRole('button', { name: /rebuild topic quizzes/i }))
    await waitFor(() => expect(services.rebuildTopicQuizzes).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/4 topics now have a topic quiz/)).toBeInTheDocument()
  })

  it('tick-all ticks every question in that topic', async () => {
    const services = makeServices()
    await openScience(user, services)
    await user.click(screen.getByRole('button', { name: /suggest topics/i }))
    await screen.findByText('Suggested topics')
    await user.click(screen.getByRole('checkbox', { name: /tick all 1 for seed dispersal/i }))
    expect(screen.getByRole('button', { name: /save 1 ticked topic/i })).toBeEnabled()
  })

  it('shows the server’s reason when there are no notes to pick from', async () => {
    const services = makeServices({
      suggestTopics: vi.fn().mockRejectedValue(new Error('There are no published Integrated Science notes for grade 7 or below yet, so there are no topics to pick from.')),
    })
    await openScience(user, services)
    await user.click(screen.getByRole('button', { name: /suggest topics/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/no published Integrated Science notes/)
    expect(services.saveTopics).not.toHaveBeenCalled()
  })

  it('keeps suggestions and ticks when you leave, and throws them away only when asked', async () => {
    const services = makeServices()
    render(<MemoryRouter><TopicTaggingPage services={services} callGapMs={0} /></MemoryRouter>)
    await user.selectOptions(await screen.findByRole('combobox', { name: /subject/i }), 'science')
    await user.click(await screen.findByRole('button', { name: /suggest topics for 3 questions/i }))
    await user.click(await screen.findByRole('checkbox', { name: /tick all 1 for pollination/i }))
    cleanup()

    await openScience(user, services)
    expect(await screen.findByText(/from your last visit/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /tick all 1 for pollination/i })).toBeChecked()
    expect(services.suggestTopics).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Throw suggestions away' }))
    await user.click(screen.getByRole('button', { name: 'Throw away' }))
    expect(screen.queryByText('Suggested topics')).not.toBeInTheDocument()
    expect(localStorage.length).toBe(0)
  })
})
