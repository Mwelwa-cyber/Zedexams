/** /parent/:token: what a parent reads when an old share link does not open. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getProgressShare = vi.fn()
vi.mock('../services/parentShareService', () => ({ getProgressShare: (...a) => getProgressShare(...a) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import ParentProgressView from './ParentProgressView'

const open = () => render(
  <MemoryRouter initialEntries={['/parent/ABC']}>
    <Routes><Route path="/parent/:token" element={<ParentProgressView />} /></Routes>
  </MemoryRouter>,
)
const fails = (code, message = '') => getProgressShare.mockRejectedValue(Object.assign(new Error(message), { code: `functions/${code}` }))

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'warn').mockImplementation(() => {}) })

describe('ParentProgressView', () => {
  it.each([
    ['invalid-argument', 'A share token is required.', /not complete or not valid/i],
    ['not-found', 'This progress link is invalid.', /not complete or not valid/i],
    ['failed-precondition', 'This progress link has been revoked.', /turned off/i],
    ['failed-precondition', 'This progress link has expired.', /has expired/i],
  ])('%s (%s): says how results come now, with nothing to try again', async (code, message, title) => {
    fails(code, message)
    open()
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByText(/send you their results on WhatsApp from My progress/i)).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('a lost connection can be tried again', async () => {
    fails('internal')
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(getProgressShare).toHaveBeenCalledTimes(2))
  })
})
