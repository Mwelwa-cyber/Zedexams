import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

let log
const ending = vi.hoisted(() => vi.fn())
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../hooks/firestore/adminData', () => ({ getPlansEndingWithin: ending }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), orderBy: () => null, limit: () => null, getDocs: () => log(),
}))
import PlanRemindersPanel from './PlanRemindersPanel'

const person = (id, name, status) => ({
  id,
  data: () => ({ displayName: name, planEndingReminderLog: { learner_20270104_d3: { status, to: 'self', at: 1, code: '550' } } }),
})
const open = () => render(<MemoryRouter><PlanRemindersPanel /></MemoryRouter>)

beforeEach(() => {
  log = async () => ({ docs: [person('a', 'Chanda Mwale', 'sent'), person('b', 'Grace Banda', 'failed')] })
  ending.mockResolvedValue([{
    id: 'u1', displayName: 'Peggy Sinkala', email: 'peggy@x.zm', role: 'learner', premium: true, subscriptionPlan: 'monthly',
    subscriptionPhoneNumber: '0977740465', subscriptionExpiry: new Date(Date.now() + 2.5 * 86400000),
  }])
})

describe('PlanRemindersPanel', () => {
  it('lists whose plan ends soon, with a WhatsApp and an email to them', async () => {
    open()
    expect(await screen.findByText('Peggy Sinkala')).toHaveAttribute('href', '/admin/users/u1')
    expect(screen.getByText(/Monthly, ends in 3 days/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toMatch(/wa\.me\/260977740465\?text=Hi%20Peggy/)
    expect(screen.getByRole('link', { name: 'Email' }).getAttribute('href')).toMatch(/^mailto:peggy@x\.zm/)
  })

  it('searches the log, and shows no mail codes', async () => {
    open()
    expect(await screen.findByText(/the email did not go out/)).toBeInTheDocument()
    expect(screen.queryByText(/550/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Find a person'), { target: { value: 'grace' } })
    expect(screen.queryByText('Chanda Mwale')).toBeNull()
    expect(screen.getByText('Grace Banda')).toBeInTheDocument()
  })

  it('an empty answer from the device is "could not load", not "none yet"', async () => {
    log = async () => ({ empty: true, docs: [], metadata: { fromCache: true } })
    ending.mockRejectedValue(new Error('offline'))
    open()
    expect(await screen.findByText('Could not load the reminders')).toBeInTheDocument()
    expect(screen.getByText('Could not load who is about to end')).toBeInTheDocument()
    expect(screen.queryByText(/No plan reminder emails yet/)).toBeNull()
  })
})
