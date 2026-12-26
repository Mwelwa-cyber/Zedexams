import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import NotificationLinkListener from './NotificationLinkListener'
import { useActivity } from '../services/entitlements/activity'

function Quiz() {
  useActivity('quiz_active')
  return null
}

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="at">{pathname}{search}</p>
}

const worker = new EventTarget()
function send(data) {
  const port = { postMessage: vi.fn() }
  const event = new Event('message')
  Object.assign(event, { data: { type: 'OPEN_NOTIFICATION_LINK', expiresAt: Date.now() + 1000, ...data }, ports: [port] })
  act(() => { worker.dispatchEvent(event) })
  return port.postMessage
}

beforeEach(() => {
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true })
  render(
    <MemoryRouter initialEntries={['/notes']}>
      <NotificationLinkListener />
      <Where />
    </MemoryRouter>,
  )
})
afterEach(() => { delete navigator.serviceWorker })

describe('NotificationLinkListener', () => {
  it('opens the linked page in this tab and answers the worker', async () => {
    const answered = send({ link: `${window.location.origin}/daily?from=push` })
    expect(answered).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent('/daily?from=push'))
  })

  it('asks first in the middle of a quiz, and staying keeps the quiz', async () => {
    render(<Quiz />)
    send({ link: '/daily' })
    fireEvent.click(await screen.findByRole('button', { name: 'Stay here' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/notes')
  })

  it.each([
    ['a late message (a new tab is already open)', { link: '/daily', expiresAt: 1 }],
    ['a link to another site', { link: 'https://example.com/daily' }],
    ['another worker message', { link: '/daily', type: 'SW_RELOAD_REQUEST' }],
  ])('ignores %s', (_name, data) => {
    const answered = send(data)
    expect(screen.getByTestId('at')).toHaveTextContent('/notes')
    expect(answered).not.toHaveBeenCalled()
  })
})
