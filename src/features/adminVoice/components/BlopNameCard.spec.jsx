/** The switch that lets Blop say a learner's name: off until an admin has read what it does. */
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const api = vi.hoisted(() => ({ on: false, save: vi.fn(), hear: vi.fn() }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../lib/blopName', async (real) => ({
  ...(await real()),
  fetchBlopNames: async () => { if (api.on === null) throw new Error('offline'); return { on: api.on, counts: { today: 3, month: 12, monthCredits: 156, total: 40, totalCredits: 520 } } },
  saveBlopNames: (...a) => api.save(...a),
  tryBlopName: (...a) => api.hear(...a),
}))
import BlopNameCard from './BlopNameCard'

beforeEach(() => { vi.clearAllMocks(); api.on = false; api.save.mockResolvedValue() })

it('starts off, shows the counts, and asks before it is switched on', async () => {
  render(<BlopNameCard />)
  expect(await screen.findByText('Names: Off')).toBeInTheDocument()
  expect(screen.getByText(/New names: 3 of 40 today, 12 of 400 this month/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Switch names on' }))
  expect(api.save).not.toHaveBeenCalled()
  expect(screen.getByText(/privacy page and the Google Play data form must say/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Switch on' }))
  await screen.findByText('Names: On')
  expect(api.save).toHaveBeenCalledWith(true)
})
it('is switched off with one press', async () => {
  api.on = true
  render(<BlopNameCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Switch names off' }))
  await screen.findByText('Names: Off')
  expect(api.save).toHaveBeenCalledWith(false)
})
it('keeps showing what is saved when saving fails, and never guesses when it cannot check', async () => {
  api.on = true
  api.save.mockRejectedValue(new Error('offline'))
  const card = render(<BlopNameCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Switch names off' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalled())
  expect(screen.getByText('Names: On')).toBeInTheDocument()
  card.unmount()
  api.on = null
  render(<BlopNameCard />)
  expect(await screen.findByText('Could not check the switch.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Switch names/ })).toBeNull()
})
it('says why a name was not recorded', async () => {
  api.hear.mockRejectedValue(new Error('day-limit'))
  render(<BlopNameCard />)
  fireEvent.change(await screen.findByLabelText(/Hear a name first/), { target: { value: 'Mutale' } })
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Today’s limit is reached.'))
})
