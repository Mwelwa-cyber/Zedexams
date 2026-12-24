import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

let control = null
const writes = []
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), where: () => null, orderBy: () => null, limit: () => null,
  getDocs: () => Promise.resolve({ docs: [], empty: true }),
  getCountFromServer: () => Promise.resolve({ data: () => ({ count: 0 }) }),
  doc: (_db, path) => path,
  serverTimestamp: () => 'now',
  setDoc: (path, data) => { writes.push({ path, data }); return Promise.resolve() },
  onSnapshot: (_ref, _opts, next) => { next({ exists: () => control !== null, data: () => control }); return () => {} },
}))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => () => Promise.resolve({ data: {} }) }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))

vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

const { AgentControlToggle } = await import('./AgentsHome.jsx')

beforeEach(() => { control = null; writes.length = 0 })

describe('AgentControlToggle', () => {
  it('pauses Posta on the doc the email agent reads', async () => {
    render(<AgentControlToggle agentId="posta" />)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ path: 'agentControl/posta', data: { paused: true } })
  })

  it('offers no Pause for an agent nothing can pause, but lets an old pause be cleared', () => {
    const { container, unmount } = render(<AgentControlToggle agentId="vex" />)
    expect(container).toBeEmptyDOMElement()
    unmount()
    control = { paused: true }
    render(<AgentControlToggle agentId="vex" />)
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('shows the WhatsApp helper as off, says what must happen first, and turns it on and off', async () => {
    const { unmount } = render(<AgentControlToggle agentId="bonga" />)
    expect(screen.getByText('Off')).toBeInTheDocument()
    expect(screen.getByText(/Privacy, Child Safety and learner Help pages must first say/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ path: 'agentControl/bonga', data: { enabled: true, paused: false } })
    unmount()
    control = { enabled: true, paused: false }
    render(<AgentControlToggle agentId="bonga" />)
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[1].data).toMatchObject({ enabled: false, paused: false })
  })
})
