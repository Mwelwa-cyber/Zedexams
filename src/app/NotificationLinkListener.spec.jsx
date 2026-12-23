import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import NotificationLinkListener from './NotificationLinkListener'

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
  it('opens the linked page in this tab and answers the worker', () => {
    const answered = send({ link: `${window.location.origin}/daily?from=push` })
    expect(screen.getByTestId('at')).toHaveTextContent('/daily?from=push')
    expect(answered).toHaveBeenCalled()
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
