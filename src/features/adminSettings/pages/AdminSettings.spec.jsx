import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AdminSettings from './AdminSettings.jsx'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))

// The settings/global doc the mocked getDoc serves. Set per test.
let currentDoc
let failReads = 0
const setDocMock = vi.fn(() => Promise.resolve())

vi.mock('firebase/firestore', () => ({
  doc: (...args) => ({ __ref: args }),
  getDoc: () => (failReads-- > 0 ? Promise.reject(new Error('offline')) : Promise.resolve({ exists: () => true, data: () => currentDoc })),
  setDoc: (...args) => setDocMock(...args),
  serverTimestamp: () => '__ts__',
  increment: (n) => ({ __inc: n }),
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'admin-1', email: 'admin@zedexams.com' },
    userProfile: { role: 'superAdmin', displayName: 'Admin' },
  }),
}))
// Live vitals are a separate hook with its own Firestore reads — stub the
// module so the spec exercises rendering, not the data layer.
vi.mock('../lib/useControlCenterData', () => ({
  default: () => ({
    data: {
      users: 120, learners: 100, teachers: 18, admins: 2,
      pendingPayments: 2, agentQueue: 1, pendingContent: 0,
      aiTodayUsd: 1.25, aiMonthUsd: 20.5, aiAnomalous: false,
      health: { healthy: true, summary: 'All agents ran on time.' },
      audit: [{ id: 'a1', actorEmail: 'admin@zedexams.com', action: 'settings.update', createdAt: { toDate: () => new Date('2026-07-08T08:00:00Z') } }],
    },
    loading: false,
    refresh: vi.fn(),
  }),
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/settings']}>
      <AdminSettings />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  setDocMock.mockClear()
  failReads = 0
  currentDoc = {
    supportEmail: 'support@zedexams.com',
    registrationMode: 'closed', // saved before the setting was removed
    maintenanceMode: true,
    updatedByEmail: 'admin@zedexams.com',
    configVersion: 3,
  }
})

describe('AdminSettings — Platform Control Center', () => {
  it('lets a phone choose any section from one list', async () => {
    renderPage()
    const list = await screen.findByRole('combobox', { name: 'Section' })
    expect(list).toHaveValue('overview')
    fireEvent.change(list, { target: { value: 'general' } })
    expect(list).toHaveValue('general')
    expect(await screen.findByDisplayValue('support@zedexams.com')).toBeInTheDocument()
  })

  it('renders the console shell with live vitals and derived insights', async () => {
    renderPage()

    expect(await screen.findByText('Platform settings')).toBeInTheDocument()
    // Vitals strip shows the mocked counts.
    expect(screen.getByText('120')).toBeInTheDocument()
    expect(screen.getByText('$1.25')).toBeInTheDocument()
    // Health pill reflects Marshal's verdict.
    expect(screen.getByText('Hourly checks: OK')).toBeInTheDocument()
    // Deterministic insights from the loaded doc: maintenance ON.
    expect(screen.getByText(/Maintenance mode is ON/)).toBeInTheDocument()
    // Registration was a switch nothing read: gone, whatever is still saved.
    expect(screen.queryByText(/Registration/)).not.toBeInTheDocument()
    // Audit feed renders the mocked entry.
    expect(screen.getByText(/admin@zedexams\.com changed the settings/)).toBeInTheDocument()
  })

  it('search filters the category rail down to matches', async () => {
    renderPage()
    await screen.findByText('Platform settings')

    fireEvent.change(screen.getByLabelText('Search settings'), { target: { value: 'maintenance' } })
    // Website category (owner of maintenanceMode) survives; Billing does not.
    expect(screen.getAllByRole('button', { name: /Website/ }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Billing/ })).not.toBeInTheDocument()
    // The matching field is shown in the detail panel.
    expect(await screen.findByText('Maintenance mode')).toBeInTheDocument()
  })

  it('editing a setting raises the save bar and Save writes only that setting', async () => {
    renderPage()
    await screen.findByText('Platform settings')

    fireEvent.click(screen.getAllByRole('button', { name: /General/ })[0])
    fireEvent.change(await screen.findByLabelText(/Support email/), { target: { value: 'help@zedexams.com' } })
    expect(await screen.findByText(/1 unsaved change/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    await waitFor(() => expect(setDocMock).toHaveBeenCalledTimes(1))
    const payload = setDocMock.mock.calls[0][1]
    expect(payload.supportEmail).toBe('help@zedexams.com')
    expect(payload).not.toHaveProperty('registrationMode')
    expect(payload.updatedByEmail).toBe('admin@zedexams.com')
    expect(payload.configVersion).toEqual({ __inc: 1 })
    // Untouched settings stay out of the write: another admin may have changed
    // them since this page loaded.
    expect(payload).not.toHaveProperty('maintenanceMode')
    expect(payload).not.toHaveProperty('featureFlags')

    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Settings saved/))
    // Save bar clears once the write lands.
    await waitFor(() => expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument())
  })

  it('says so when the settings cannot be read, and Try again loads them', async () => {
    failReads = 1
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the settings')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Platform settings')).toBeInTheDocument()
  })

  it('asks before another admin page is opened with unsaved changes', async () => {
    renderPage()
    await screen.findByText('Platform settings')
    fireEvent.click(screen.getAllByRole('button', { name: /General/ })[0])
    fireEvent.change(await screen.findByLabelText(/Support email/), { target: { value: 'x@zedexams.com' } })
    fireEvent.click(screen.getByRole('link', { name: /View logs/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Leave without saving?')
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
    expect(screen.getByLabelText(/Support email/)).toHaveValue('x@zedexams.com')
    // The number tiles belong to the Dashboard section only.
    expect(screen.queryByText('AI spend today')).not.toBeInTheDocument()
  })

  it('Undo reverts the staged edit without saving', async () => {
    renderPage()
    await screen.findByText('Platform settings')

    fireEvent.click(screen.getAllByRole('button', { name: /General/ })[0])
    const input = await screen.findByLabelText(/Support email/)
    fireEvent.change(input, { target: { value: 'new@zedexams.com' } })
    expect(await screen.findByText(/1 unsaved change/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    await waitFor(() => expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument())
    expect(screen.getByLabelText(/Support email/)).toHaveValue('support@zedexams.com')
    expect(setDocMock).not.toHaveBeenCalled()
  })
})
