// The public deletion form must only say "received" when the server recorded it.
//
// In the Android app a relative `/api/...` address resolves to the app's own
// bundle, which answers any unknown path with the page shell and a 200. The
// form used to read that as success, so nothing was ever filed.

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let native = false
vi.mock('../../../utils/runtime', async (importOriginal) => ({
  ...(await importOriginal()),
  apiUrl: (path) => (native ? `https://zedexams.com${path}` : path),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/LegalLayout', () => ({ default: ({ children }) => <main>{children}</main> }))

const { default: DeleteAccountRequest } = await import('./DeleteAccountRequest')

async function submit() {
  render(<MemoryRouter><DeleteAccountRequest /></MemoryRouter>)
  await userEvent.type(document.querySelector('[name="email"]'), 'parent@example.com')
  await userEvent.click(document.querySelector('[name="confirmed"]'))
  await userEvent.click(document.querySelector('form button[type="submit"]'))
}

beforeEach(() => {
  native = false
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => vi.unstubAllGlobals())

describe('DeleteAccountRequest', () => {
  it('shows the acknowledgement the server sent', async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, message: 'Request received. Thanks.' }) })
    await submit()
    expect(await screen.findByText(/Request received\. Thanks\./)).toBeInTheDocument()
    expect(fetch.mock.calls[0][0]).toBe('/api/account/delete-request')
  })

  it('says beside each box what is missing, and sends nothing', async () => {
    render(<MemoryRouter><DeleteAccountRequest /></MemoryRouter>)
    await userEvent.type(document.querySelector('[name="email"]'), 'parent@')
    await userEvent.click(document.querySelector('form button[type="submit"]'))
    expect(document.getElementById('email-error')).toHaveTextContent(/email/i)
    expect(document.getElementById('confirmed-error')).toHaveTextContent('Tick this box to show you understand.')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses the full address inside the Android app', async () => {
    native = true
    fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, message: 'ok then' }) })
    await submit()
    await screen.findByText('ok then')
    expect(fetch.mock.calls[0][0]).toBe('https://zedexams.com/api/account/delete-request')
  })

  it('does not claim success for a 200 that is not the acknowledgement', async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('<!doctype html>') } })
    await submit()
    expect(await screen.findByText(/could not reach our servers/i)).toBeInTheDocument()
    expect(screen.queryByText(/Request received/i)).toBeNull()
  })
})
