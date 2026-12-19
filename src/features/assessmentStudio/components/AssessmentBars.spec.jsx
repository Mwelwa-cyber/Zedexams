import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { describeSaveStatus, TopBar } from './AssessmentBars.jsx'

// Pure mapping from the studio's save flags to the TopBar status badge —
// specifically the precedence rules, which are the part that can silently
// lie to the teacher if they regress.

describe('describeSaveStatus — badge precedence', () => {
  it('a persistent autosave failure outranks everything, even savedToLibrary', () => {
    const s = describeSaveStatus({
      autosaveFailed: true, savedToLibrary: true, saving: true, dirty: true, draftSavedAt: Date.now(),
    })
    expect(s.cls).toBe('is-autosave-failed')
    expect(s.text).toMatch(/Autosave failed/)
    expect(s.title).toMatch(/safe on this device/)
  })

  it('savedToLibrary wins over an in-flight save (post-save nav delay)', () => {
    const s = describeSaveStatus({ savedToLibrary: true, saving: true })
    expect(s.cls).toBe('is-library')
  })

  it('saving → dirty → local-draft → idle fall through in order', () => {
    expect(describeSaveStatus({ saving: true }).cls).toBe('is-saving')
    expect(describeSaveStatus({ dirty: true }).cls).toBe('is-unsaved')
    expect(describeSaveStatus({ draftSavedAt: Date.now() }).cls).toBe('is-local')
    expect(describeSaveStatus({}).cls).toBe('is-idle')
  })

  it('with Autosave drafts off, unsaved edits say so instead of promising an autosave', () => {
    const off = describeSaveStatus({ dirty: true, autosaveOff: true })
    expect(off.cls).toBe('is-unsaved')
    expect(off.title).toMatch(/Autosave is off/)
    expect(describeSaveStatus({ dirty: true }).title).not.toMatch(/Autosave is off/)
  })
})

describe('TopBar — "How this works"', () => {
  it('shows a named help button that calls onHelp', () => {
    const onHelp = vi.fn()
    render(<TopBar paper={{}} onBack={() => {}} onHelp={onHelp} titleWidth={600} />)
    fireEvent.click(screen.getByRole('button', { name: 'How this works' }))
    expect(onHelp).toHaveBeenCalledTimes(1)
  })

  it('draws no help button when there is nothing to open', () => {
    render(<TopBar paper={{}} onBack={() => {}} titleWidth={600} />)
    expect(screen.queryByRole('button', { name: 'How this works' })).not.toBeInTheDocument()
  })
})

describe('HomeView — "How this works"', () => {
  it('offers the guide from Home, where a phone has no top-bar button', async () => {
    const { HomeView } = await import('./AssessmentHomeView.jsx')
    const onHelp = vi.fn()
    render(<HomeView recentPapers={[]} onHelp={onHelp} />)
    fireEvent.click(screen.getByRole('button', { name: /How this works/i }))
    expect(onHelp).toHaveBeenCalledTimes(1)
  })
})

describe('HomeView — the Question bank', () => {
  it('is offered on Home, which has no tab row to reach it from', async () => {
    // It was a button on the bottom dock. The dock is gone, and the view tabs
    // only show once a paper is open.
    const { HomeView } = await import('./AssessmentHomeView.jsx')
    const onBank = vi.fn()
    render(<HomeView recentPapers={[]} onBank={onBank} />)
    fireEvent.click(screen.getByRole('button', { name: /Question bank/i }))
    expect(onBank).toHaveBeenCalledTimes(1)
  })
})

describe('describeSaveStatus — the saved time is on a 24-hour clock', () => {
  it('writes an evening save as 21:05, never 9:05 PM', () => {
    // Built in local time so the assertion does not depend on the zone the
    // test runs in; the locale is whatever the machine has.
    const evening = new Date(2024, 0, 15, 21, 5, 0).getTime()
    const { text } = describeSaveStatus({ draftSavedAt: evening })
    expect(text).toContain('21:05')
    expect(text).not.toMatch(/[AP]\.?M/i)
  })
})

