import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const api = vi.hoisted(() => ({ room: null, day: [], saveOffered: vi.fn(), saveSwitch: vi.fn() }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => vi.fn() }))
vi.mock('../lib/speechSwitch', () => ({
  fetchSpeechSwitch: async () => true,
  saveSpeechSwitch: (...a) => api.saveSwitch(...a),
}))
vi.mock('../lib/ttsControlRoom', async (real) => ({
  ...(await real()),
  fetchTtsControlRoom: async () => api.room,
  fetchTtsDay: async () => { if (api.day === null) throw new Error('offline'); return api.day },
  saveOfferedVoices: (...a) => api.saveOffered(...a),
}))

import AdminVoice from './AdminVoice'

beforeEach(() => {
  vi.clearAllMocks()
  api.day = []
  api.room = {
    providers: { google: { note: 'Application default credentials' }, elevenlabs: { configured: false } },
    rates: {},
    voices: { google: [{ id: 'en-GB-Neural2-A', label: 'Amy', tier: 'neural2', usdPerMchar: 16 }], elevenlabs: [] },
    offered: { configured: true, voices: [{ id: 'en-GB-Neural2-A', provider: 'google', label: 'Amy' }] },
  }
  api.saveOffered.mockResolvedValue({ saved: 0, dropped: 0 })
  api.saveSwitch.mockResolvedValue()
})
const show = () => render(<MemoryRouter><AdminVoice /></MemoryRouter>)

it('shows a voice with its price in plain words and its code folded away', async () => {
  show()
  expect(await screen.findByText('Amy')).toBeInTheDocument()
  expect(screen.getByText(/about \$0\.032 a page/)).toBeInTheDocument()
  expect(screen.getByText(/en-GB-Neural2-A/).closest('details')).not.toHaveAttribute('open')
  expect(screen.queryByText(/Application default/)).toBeNull()
})

it('saves the ticks and says so', async () => {
  show()
  fireEvent.click(await screen.findByRole('checkbox', { name: /Amy/ }))
  expect(screen.getByText('Not saved yet.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.saveOffered).toHaveBeenCalledWith([]))
  expect(toast.success).toHaveBeenCalledWith('Saved. Learners get the standard Google voices.')
})

it('asks before Google is turned off for learners', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Switch off for learners' }))
  expect(api.saveSwitch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
  await waitFor(() => expect(api.saveSwitch).toHaveBeenCalledWith(false))
})

it('does not show a zero cost when today could not be read', async () => {
  api.day = null
  show()
  expect(await screen.findByText(/Could not load today/)).toBeInTheDocument()
  expect(screen.queryByText('$0.00')).toBeNull()
})
