/** The Gift window on a teacher's page in admin (owner request, 2027-01-02). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const h = vi.hoisted(() => ({ give: vi.fn(), usage: vi.fn() }))
vi.mock('../services/giveGift', () => ({ giveTeacherGift: h.give }))
vi.mock('../services/userRecord', () => ({ loadUsage: h.usage }))

import GiftDialog from './GiftDialog'

const person = { id: 't1', displayName: 'Chola Banda', role: 'teacher', teacherPlan: 'pro' }
const gifts = { left: { scheme_of_work: 3 }, madeAt: {}, news: [] }
const show = () => {
  const props = { onGiven: vi.fn(), onCancel: vi.fn() }
  render(<GiftDialog person={person} {...props} />)
  return props
}
const give = () => screen.getByRole('button', { name: /^Give/ })

beforeEach(() => {
  vi.clearAllMocks()
  h.give.mockResolvedValue({ given: true, left: 3, gifts })
  h.usage.mockResolvedValue({ counters: { scheme_of_work: 3 } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('GiftDialog', () => {
  it('gives three schemes of work', async () => {
    const { onGiven } = show()
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Gift papers to Chola Banda')
    expect(give()).toBeDisabled()
    expect(await screen.findByText('6 a month on Pro, 3 used')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /Schemes of work/ }))
    await userEvent.click(screen.getByRole('button', { name: 'One more' }))
    await userEvent.click(screen.getByRole('button', { name: 'One more' }))
    await userEvent.click(screen.getByRole('button', { name: 'Give 3 schemes of work' }))
    await waitFor(() => expect(onGiven).toHaveBeenCalledWith({ tool: 'scheme_of_work', count: 3, gifts }))
    expect(h.give).toHaveBeenCalledWith({ uid: 't1', tool: 'scheme_of_work', count: 3, giftId: expect.stringMatching(/^[\w-]{8,80}$/) })
  })

  it('takes 1 to 20 only', async () => {
    show()
    await userEvent.click(screen.getByRole('radio', { name: /Lesson plans/ }))
    const box = screen.getByLabelText('How many?')
    for (const bad of ['0', '21', 'two']) {
      await userEvent.clear(box)
      await userEvent.type(box, bad)
      expect(give()).toBeDisabled()
    }
    await userEvent.clear(box)
    await userEvent.type(box, '20')
    expect(screen.getByRole('button', { name: 'Give 20 lesson plans' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'One more' })).toBeDisabled()
  })

  it('stays open when it did not work, and a second press is the same gift', async () => {
    h.give.mockRejectedValueOnce(Object.assign(new Error('internal'), { code: 'functions/internal' }))
    const { onGiven } = show()
    await userEvent.click(screen.getByRole('radio', { name: /SBA tasks/ }))
    await userEvent.click(give())
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection and try again.')
    expect(onGiven).not.toHaveBeenCalled()
    // The first press may have worked, so the choice cannot be changed under it.
    expect(screen.getByRole('radio', { name: /Lesson plans/ })).toBeDisabled()
    await userEvent.click(give())
    await waitFor(() => expect(onGiven).toHaveBeenCalled())
    expect(h.give.mock.calls[0][0].giftId).toBe(h.give.mock.calls[1][0].giftId)
  })

  it('works when this month’s counts cannot be read', async () => {
    h.usage.mockRejectedValue(new Error('offline'))
    show()
    await waitFor(() => expect(h.usage).toHaveBeenCalled())
    expect(screen.getByText('40 a month on Pro')).toBeInTheDocument()
  })
})
