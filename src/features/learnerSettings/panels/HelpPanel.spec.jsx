/**
 * Help & Support — what needs pinning is the promises: the FAQ search
 * actually narrows, every answer describes the real product (no XP, no
 * offline packs), Childline 116 is a real tel: link, and the rate-us
 * button exists only where a Play listing is guaranteed (the Android
 * build).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: {} }),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { email: 'chanda@example.com' }, userProfile: { displayName: 'Chanda Mwale' } }),
}))
vi.mock('../../marketing', () => ({
  ContactDialog: ({ open, title, source, sender, onClose }) => (open ? (
    <div data-testid="contact-dialog" data-source={source} data-sender={`${sender.name}|${sender.email}|${sender.role}`}>
      <h2>{title}</h2><button type="button" onClick={onClose}>Close</button>
    </div>
  ) : null),
}))

let mockNative
vi.mock('../../../utils/runtime', () => ({
  isNativePlatform: () => mockNative,
}))

import HelpPanel, { FAQS, filterFaqs } from './HelpPanel'

const section = { id: 'help', label: 'Help & Support' }

function mount(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<HelpPanel section={section} />} />
        <Route path="/my-subscription" element={<div>PLAN ROUTE</div>} />
        <Route path="/child-safety" element={<div>SAFETY ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => { mockNative = false })

describe('filterFaqs', () => {
  it('AND-matches tokens over question and answer, case-insensitively', () => {
    expect(filterFaqs('streak')).toHaveLength(1)
    expect(filterFaqs('GRADE exams')).toHaveLength(1)
    expect(filterFaqs('')).toHaveLength(FAQS.length)
    expect(filterFaqs('zzzz')).toHaveLength(0)
  })
})

describe('HelpPanel', () => {
  it('searching narrows the FAQ list and clearing restores it', () => {
    mount()
    expect(screen.getAllByRole('group')).toHaveLength(FAQS.length)
    fireEvent.change(screen.getByLabelText('Search help'), { target: { value: 'streak' } })
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.getByText('How do points and streaks work?')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search help'), { target: { value: '' } })
    expect(screen.getAllByRole('group')).toHaveLength(FAQS.length)
  })

  it('offers support instead of a dead end when nothing matches', () => {
    mount()
    fireEvent.change(screen.getByLabelText('Search help'), { target: { value: 'zzzz' } })
    expect(screen.queryAllByRole('group')).toHaveLength(0)
    expect(screen.getByText(/message support above/)).toBeInTheDocument()
  })

  it('never claims features the app does not have', () => {
    // The prototype's answers mention XP and downloadable offline packs;
    // neither exists in this build, so neither may be promised here.
    mount()
    expect(screen.queryByText(/XP/)).toBeNull()
    expect(screen.queryByText(/download/i)).toBeNull()
  })

  it('links Childline Zambia as a real tel: call', () => {
    mount()
    const row = screen.getByRole('link', { name: /Childline Zambia/ })
    expect(row).toHaveAttribute('href', 'tel:116')
  })

  it('shows the Play Store rate-us row on the Android build only', () => {
    mount()
    expect(screen.queryByText(/Rate us on Google Play/)).toBeNull()
  })

  it('…and shows it on native, pointing at the real listing', () => {
    mockNative = true
    mount()
    const row = screen.getByRole('link', { name: /Rate us on Google Play/ })
    expect(row).toHaveAttribute('href', expect.stringContaining('com.zedexams.android'))
  })

  it('sends a signed-in learner to their own plan, not to the public pricing page', () => {
    mount()
    expect(screen.queryByText(/pricing/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /My plan/ }))
    expect(screen.getByText('PLAN ROUTE')).toBeInTheDocument()
  })

  it('names the settings rows by the words on the Settings page', () => {
    const text = FAQS.map((f) => f.a).join(' ')
    expect(text).toContain('Settings → My plan')
    expect(text).toContain('Settings → Grade & subjects')
  })

  it('opens the child safety page, and says who answers on WhatsApp', () => {
    mount()
    expect(FAQS.find((f) => /safe for children/.test(f.q)).a).toMatch(/a person answers there/)
    fireEvent.click(screen.getByRole('button', { name: /^Child safety/ }))
    expect(screen.getByText('SAFETY ROUTE')).toBeInTheDocument()
  })

  it('puts Childline first, then our team, then the questions', () => {
    mount()
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles.slice(0, 3)).toEqual(['Get help now', 'Ask our team', 'Popular questions'])
  })

  it.each([
    [/Report a safety worry/, 'Report a safety worry', 'child-safety'],
    [/Message support/, 'Ask us something', 'settings-contact'],
    [/Report a problem/, 'What went wrong?', 'settings-report'],
    [/Suggest a feature/, 'What is your idea?', 'settings-feature'],
  ])('%s opens the form with its own title, knowing who is asking', (row, title, source) => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: row }))
    const dialog = screen.getByTestId('contact-dialog')
    expect(dialog).toHaveTextContent(title)
    expect(dialog.dataset.source).toBe(source)
    expect(dialog.dataset.sender).toBe('Chanda Mwale|chanda@example.com|learner')
  })

  it('opens the report form at once when Settings sent the learner here for it', () => {
    mount('/?report=1')
    expect(screen.getByTestId('contact-dialog')).toHaveTextContent('What went wrong?')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('contact-dialog')).toBeNull()
  })
})
