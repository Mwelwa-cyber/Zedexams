import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ask = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
const plan = vi.hoisted(() => ({ now: null }))
vi.mock('../../../services/puffAsk', () => ({
  PLANS: ['free', 'trial', 'pro', 'max'], askPuff: ask, soundOf: () => new Blob(['x']),
  tryPlan: () => plan.now, setTryPlan: (p) => { plan.now = p },
}))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
const { default: AdminPuffAnswers } = await import('./AdminPuffAnswers')

const one = (over) => ({ id: 'answer-1', question: 'How do I set a paper?', answer: 'Open Assessments. Then choose your class.', part: 'Assessments', status: 'ready', heard: 3, byAdmin: false, hasVoice: true, pageChanged: false, ...over })
let answers
beforeEach(() => {
  answers = [one(), one({ id: 'answer-2', question: 'How do I print the register?', answer: 'Open Class Register. Then press Print.', part: 'Class Register', pageChanged: true }), one({ id: 'answer-3', question: 'An old one?', status: 'removed' })]
  plan.now = null
  ask.mockReset()
  ask.mockImplementation(async (data) => (data.do === 'list'
    ? { answers, more: false, limits: { free: 5, trial: 20, pro: 20, max: 50 }, voice: { today: 100, month: 1200, creditsPerDay: 5000, creditsPerMonth: 25000, voices: 9 } }
    : data.do === 'left' ? { left: plan.now === 'free' ? 5 : 50 } : { ok: true, left: 5 }))
  toast.success.mockReset(); toast.error.mockReset()
})
afterEach(cleanup)
const cardOf = (question) => screen.getByText(question).closest('li')

describe('Puff’s answers', () => {
  it('lists those in use, finds one by its words, and keeps the removed ones apart', async () => {
    render(<AdminPuffAnswers />)
    await screen.findByText('How do I set a paper?')
    expect(screen.queryByText('An old one?')).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'print register' } })
    expect(screen.queryByText('How do I set a paper?')).toBeNull()
    expect(within(cardOf('How do I print the register?')).getByText(/^Page changed:/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Removed (1)' }))
    expect(within(cardOf('An old one?')).getByRole('button', { name: 'Bring back' })).toBeInTheDocument()
  })
  it('corrects an answer', async () => {
    render(<AdminPuffAnswers />)
    await screen.findByText('How do I set a paper?')
    fireEvent.click(within(cardOf('How do I set a paper?')).getByRole('button', { name: 'Correct' }))
    fireEvent.change(screen.getByRole('textbox', { name: /What Puff says/ }), { target: { value: 'Short' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: /What Puff says/ }), { target: { value: 'Press Assessments in the menu.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(ask).toHaveBeenCalledWith({ do: 'change', id: 'answer-1', answer: 'Press Assessments in the menu.' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
  })
  it('asks before it removes one', async () => {
    render(<AdminPuffAnswers />)
    await screen.findByText('How do I set a paper?')
    fireEvent.click(within(cardOf('How do I set a paper?')).getByRole('button', { name: 'Remove' }))
    expect(ask).not.toHaveBeenCalledWith(expect.objectContaining({ do: 'remove' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(ask).toHaveBeenCalledWith({ do: 'remove', id: 'answer-1' }))
  })
  it('lets an admin try another plan, and start their own count again', async () => {
    render(<AdminPuffAnswers />)
    fireEvent.click(await screen.findByRole('button', { name: /^Free/ }))
    expect(plan.now).toBe('free')
    await screen.findByText('You have 5 left today.')
    fireEvent.click(screen.getByRole('button', { name: 'Start my count again' }))
    await waitFor(() => expect(ask).toHaveBeenCalledWith({ do: 'again' }))
  })
  it('says so when the list does not come', async () => {
    ask.mockRejectedValue(new Error('no net'))
    render(<AdminPuffAnswers />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
