import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import HelpSupportPage from './HelpSupportPage'

// The real dialogs import firebase; stub them and assert on open/source.
const contactCalls = []
const contactProps = { current: null }
vi.mock('../../marketing', () => ({
  ContactDialog: ({ open, source, sender, title, messagePlaceholder }) => {
    if (open) { contactCalls.push(source); contactProps.current = { sender, title, messagePlaceholder } }
    return open ? <div role="dialog" aria-label={`contact:${source}`} /> : null
  },
}))
vi.mock('../../feedback', () => ({
  FeedbackDialog: ({ open, source }) => (open ? <div role="dialog" aria-label={`feedback:${source}`} /> : null),
}))

const native = vi.hoisted(() => ({ on: false }))
vi.mock('../../../utils/runtime', async (orig) => ({ ...(await orig()), isNativePlatform: () => native.on }))

const logout = vi.fn().mockResolvedValue()
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
    userProfile: { displayName: 'Bwalya Chanda', email: 'bwalya@example.com' },
    logout,
  }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { supportEmail: 'support@zedexams.com' } }),
}))
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, open: false, setOpen: () => {} }),
}))

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/teacher/help']}>
        <HelpSupportPage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('HelpSupportPage', () => {
  beforeEach(() => {
    contactCalls.length = 0
  })

  it('renders every support channel with a real destination', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: /Help & Support/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send us a message/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Report a problem/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Suggest a feature/ })).toBeInTheDocument()
    const whatsapp = screen.getByRole('link', { name: /Chat with us on WhatsApp/ })
    expect(whatsapp).toHaveAttribute(
      'href',
      'https://wa.me/260977740465?text=Hi%20ZedExams%2C%20I%20have%20a%20question%3A%20',
    )
    // Teachers have no floating button, so WhatsApp is the first channel.
    expect(screen.getAllByRole('link').concat(screen.getAllByRole('button'))
      .find((el) => el.classList.contains('tdv2-help-item'))).toBe(whatsapp)
    expect(screen.getByRole('link', { name: /Email support/ })).toHaveAttribute(
      'href',
      'mailto:support@zedexams.com',
    )
  })

  it('opens the contact dialog with a distinct source per action', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Send us a message/ }))
    expect(screen.getByRole('dialog', { name: 'contact:teacher-help-contact' })).toBeInTheDocument()
  })

  it('report a problem uses the report source; suggest opens the feedback dialog', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Report a problem/ }))
    expect(screen.getByRole('dialog', { name: 'contact:teacher-help-report' })).toBeInTheDocument()
    // We know who is asking, and the window says what the card said.
    expect(contactProps.current.sender).toEqual({ name: 'Bwalya Chanda', email: 'bwalya@example.com', role: 'teacher' })
    expect(contactProps.current.title).toBe('Report a problem')
    expect(contactProps.current.messagePlaceholder).toMatch(/what went wrong/i)

    await user.click(screen.getByRole('button', { name: /Suggest a feature/ }))
    expect(screen.getByRole('dialog', { name: 'feedback:teacher-help' })).toBeInTheDocument()
  })

  it('FAQ answers expand on click', async () => {
    const user = userEvent.setup()
    renderPage()
    const q = screen.getByRole('button', { name: /How do I upgrade or pay\?/ })
    expect(q).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/mobile money/)).not.toBeInTheDocument()
    await user.click(q)
    expect(q).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/mobile money/)).toBeInTheDocument()
  })

  it('the Free-plan answer states the allowances the meter actually enforces', async () => {
    const { PLAN_LIMITS, TEACHER_TRIAL_DAYS } = await import('../../../engines/payment-engine/teacherPlans')
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /What can I do on the Free plan\?/ }))
    const answer = screen.getByText(/Every month the Free plan includes/)
    expect(answer.textContent).toContain(`${PLAN_LIMITS.free.lesson_plan} lesson plans`)
    expect(answer.textContent).toContain(`${PLAN_LIMITS.free.scheme_of_work} scheme of work previews`)
    // Worksheets and Homework were removed from the teacher tools
    // (src/config/studioAvailability.js), so the answer must not offer them.
    expect(answer.textContent).not.toMatch(/worksheet|homework/i)
    expect(answer.textContent).toContain(`${TEACHER_TRIAL_DAYS}-day Pro trial`)
  })

  it('says how to pay: mobile money on the website, only Google Play in the app', async () => {
    const { unmount } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: /pay/i }))
    expect(screen.getByText(/MTN, Airtel or Zamtel mobile money/)).toBeInTheDocument()
    unmount()
    native.on = true
    try {
      renderPage()
      await userEvent.click(screen.getByRole('button', { name: /pay/i }))
      expect(screen.getByText(/You pay through Google Play/)).toBeInTheDocument()
      expect(document.body.textContent).not.toMatch(/mobile money|Airtel|Zamtel|Kwacha/)
    } finally {
      native.on = false
    }
  })
})
