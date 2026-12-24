import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { capture } = vi.hoisted(() => ({ capture: vi.fn() }))
vi.mock('../../../utils/analytics', () => ({ capture }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
import AdminNotFound from './AdminNotFound'

it('leads back to the dashboard and records the dead address', () => {
  render(<MemoryRouter initialEntries={['/admin/zzzz?a=1']}><AdminNotFound /></MemoryRouter>)
  expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/admin')
  expect(capture).toHaveBeenCalledWith('route_not_found', expect.objectContaining({ path: '/admin/zzzz?a=1', role: 'admin' }))
})

it('is mounted for unknown admin addresses, behind the admin guard', () => {
  const app = readFileSync('src/app/App.jsx', 'utf8')
  expect(app).toContain("const ADMIN_SPLAT = '/admin/*'")
  expect(app).toContain('<Route path={ADMIN_SPLAT} element={<AdminRoute><AdminNotFound /></AdminRoute>} />')
})
