/**
 * The trust pages: a child safety report can be made from the page, and what
 * the pages say about AI, visits and PostHog matches what the site does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'

const addDoc = vi.fn(() => Promise.resolve({ id: 'm1' }))
let statusDoc
let auth
vi.mock('firebase/firestore', () => ({
  addDoc: (...a) => addDoc(...a), collection: () => 'contactMessages', serverTimestamp: () => 'now',
  doc: () => ({}), getDoc: async () => ({ exists: () => Boolean(statusDoc), data: () => statusDoc }),
}))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
const phone = vi.hoisted(() => ({ native: false }))
vi.mock('../../../utils/runtime', async (original) => ({ ...(await original()), isNativePlatform: () => phone.native }))
vi.mock('../../../utils/connectionProbe', () => ({ probeConnection: async () => 'ok' }))

import ChildSafety from './ChildSafety'
import CookiePreferences from './CookiePreferences'
import PrivacyPolicy from './PrivacyPolicy'
import StatusPage from './StatusPage'

const show = (page) => render(<HelmetProvider><MemoryRouter>{page}</MemoryRouter></HelmetProvider>)
const text = () => document.body.textContent.replace(/\s+/g, ' ')

beforeEach(() => {
  addDoc.mockClear()
  auth = { currentUser: null, userProfile: null }
  statusDoc = null
  phone.native = false
})

describe('/child-safety', () => {
  it('calls Childline with one tap', () => {
    show(<ChildSafety />)
    expect(screen.getByRole('link', { name: 'Childline Zambia on 116' })).toHaveAttribute('href', 'tel:116')
  })

  it('takes a safety report from somebody with no account', async () => {
    show(<ChildSafety />)
    fireEvent.click(screen.getByRole('button', { name: 'Report a safety concern' }))
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Mary' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'mary@example.com' } })
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Someone is asking my daughter for photos' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText('Message sent')
    expect(addDoc.mock.calls[0][1]).toMatchObject({ source: 'child-safety', name: 'Mary' })
  })

  it('does not ask a signed-in teacher who they are', () => {
    auth = { currentUser: { email: 't@school.zm' }, userProfile: { displayName: 'Bwalya', role: 'teacher' } }
    show(<ChildSafety />)
    fireEvent.click(screen.getByRole('button', { name: 'Report a safety concern' }))
    expect(screen.queryByLabelText('Your name')).toBeNull()
  })

  it('says how a payment approves an account, for the way this place takes payments', () => {
    const { unmount } = show(<ChildSafety />)
    expect(text()).toMatch(/nothing is charged unless the parent approves the prompt on their phone/)
    expect(text()).not.toMatch(/Google Play/)
    unmount()
    phone.native = true
    show(<ChildSafety />)
    expect(text()).toMatch(/in this app Google Play takes the payment/)
    expect(text()).not.toMatch(/mobile money|prompt on their phone|last four digits/i)
    expect(text()).toMatch(/A payment never overrides a guardian who has declined/)
  })

  it('says a person, not an AI, answers on WhatsApp', () => {
    show(<ChildSafety />)
    expect(text()).toMatch(/A person reads and answers these messages, not an AI/)
    expect(text()).not.toMatch(/no chatbot a child can talk to/i)
  })
})

describe('/privacy and /preferences', () => {
  it('tells people about the visit counter, the newsletter, WhatsApp and contact messages', () => {
    show(<PrivacyPolicy />)
    expect(text()).toMatch(/Visit counter — always on/)
    expect(text()).toMatch(/kept for 90 days/)
    expect(text()).toMatch(/Newsletter — if you ask/)
    expect(text()).toMatch(/a person reads and answers\. We do not give these chats to an AI/)
    expect(text()).toMatch(/keep the question and the answer for 30 days/)
    expect(text()).toMatch(/AI provider reads contact form messages/)
    expect(text()).not.toMatch(/Learners cannot converse with an AI/)
    expect(text()).not.toMatch(/for a limited period/)
  })

  it('does not call PostHog anonymous or say nothing is shared', () => {
    show(<CookiePreferences />)
    expect(text()).toMatch(/We use PostHog to see which lessons help/)
    expect(text()).not.toMatch(/anonymous|never share/i)
  })

  it('links child safety from the foot of every legal page', () => {
    show(<CookiePreferences />)
    expect(screen.getByRole('link', { name: 'Child safety' })).toHaveAttribute('href', '/child-safety')
  })
})

describe('/status', () => {
  it('names each check in plain words', async () => {
    const keys = ['pages', 'firebase', 'quizzes', 'images', 'dailyQuiz', 'playBilling']
    statusDoc = {
      generatedAt: Date.now(), overall: 'operational',
      components: keys.map((key) => ({ key, label: `raw ${key}`, status: 'operational' })),
    }
    show(<StatusPage />)
    await waitFor(() => expect(screen.getByText('Saving your work')).toBeInTheDocument())
    for (const name of ['Website', 'Quizzes', 'Pictures', "Today's Quiz", 'Paying in the Android app', 'Your internet']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(text()).not.toMatch(/raw |CDN|Firestore|integrity/i)
    expect(screen.getByRole('link', { name: 'ZedExams home' })).toHaveAttribute('href', '/')
  })
})
