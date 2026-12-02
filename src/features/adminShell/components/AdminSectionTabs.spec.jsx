/**
 * The tab row a grouped admin entry shows at the top of each of its pages.
 * Rendered in isolation here; AdminLayout.spec.jsx covers it in the shell.
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import AdminSectionTabs from './AdminSectionTabs'

const ENTRY = {
  to: '/admin/approvals',
  label: 'Review queue',
  tabs: [
    { to: '/admin/approvals', label: 'Content queue', badgeKey: 'content' },
    { to: '/admin/question-review', label: 'Question review' },
    { to: '/admin/import-questions', label: 'Import questions' },
  ],
}

function renderTabs(props) {
  return render(
    <MemoryRouter>
      <AdminSectionTabs {...props} />
    </MemoryRouter>,
  )
}

describe('AdminSectionTabs', () => {
  it('links every page of the entry, and marks only the current one', () => {
    renderTabs({ entry: ENTRY, activeTab: ENTRY.tabs[1] })
    const nav = screen.getByRole('navigation', { name: 'Review queue pages' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(['Content queue', 'Question review', 'Import questions'])
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/admin/approvals', '/admin/question-review', '/admin/import-questions'])
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page', null])
  })

  it('shows a pending count on the tab it belongs to', () => {
    renderTabs({ entry: ENTRY, activeTab: ENTRY.tabs[0], badges: { content: 7 } })
    expect(screen.getByRole('link', { name: /Content queue/ })).toHaveTextContent('7')
    expect(screen.getByRole('link', { name: 'Question review' })).not.toHaveTextContent(/\d/)
  })

  it('renders nothing for an entry with one page or none', () => {
    const { container, rerender } = renderTabs({ entry: { to: '/admin/papers', label: 'Past papers' }, activeTab: null })
    expect(container).toBeEmptyDOMElement()
    rerender(
      <MemoryRouter>
        <AdminSectionTabs entry={{ ...ENTRY, tabs: [ENTRY.tabs[0]] }} activeTab={ENTRY.tabs[0]} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
    rerender(
      <MemoryRouter>
        <AdminSectionTabs entry={null} activeTab={null} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
