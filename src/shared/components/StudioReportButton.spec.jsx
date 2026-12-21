import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import StudioReportButton from './StudioReportButton'

// "Report a problem" inside the teacher studios (2026-12-21).

function renderAt(path, props = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StudioReportButton {...props} />
    </MemoryRouter>,
  )
}

describe('StudioReportButton', () => {
  it('renders nothing off the studio pages', () => {
    const { container } = renderAt('/teacher')
    expect(container.innerHTML).toBe('')
  })

  it('opens WhatsApp and email links that name the studio and page', () => {
    renderAt('/teacher/assessment-papers/new')
    fireEvent.click(screen.getByRole('button', { name: 'Report a problem in the Assessment Studio' }))
    const wa = screen.getByRole('menuitem', { name: /Report on WhatsApp/ })
    const mail = screen.getByRole('menuitem', { name: /Report by email/ })
    expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/260977740465\?text=/)
    expect(decodeURIComponent(wa.getAttribute('href'))).toContain('Assessment Studio (page /teacher/assessment-papers/new)')
    expect(mail.getAttribute('href')).toMatch(/^mailto:support@zedexams\.com\?subject=/)
  })
})
