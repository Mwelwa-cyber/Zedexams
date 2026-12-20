import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SessionRestorationScreen, { STAGE_COPY, SLOW_SUBTITLE } from './SessionRestorationScreen.jsx'

describe('SessionRestorationScreen', () => {
  it('shows the restoring-auth copy on the initial auth-restoration state', () => {
    render(<SessionRestorationScreen stage="restoring-auth" />)
    expect(screen.getByText(STAGE_COPY['restoring-auth'].title)).toBeInTheDocument()
    expect(screen.getByText(STAGE_COPY['restoring-auth'].subtitle)).toBeInTheDocument()
    // Working states are a polite status region, busy.
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-busy', 'true')
  })

  // The operator's pick (2026-12-20): one calm "Welcome back" for every
  // working stage, replacing step-by-step messages that changed under the
  // reader. Which internal step is running means nothing to them.
  it('says the same calm "Welcome back" through every working stage', () => {
    for (const stage of ['restoring-auth', 'loading-profile', 'loading-dashboard']) {
      const { unmount } = render(<SessionRestorationScreen stage={stage} />)
      expect(screen.getByText('Welcome back')).toBeInTheDocument()
      expect(screen.getByText('Getting your work ready.')).toBeInTheDocument()
      unmount()
    }
  })

  it('applies the leaving fade class on completion', () => {
    const { container } = render(<SessionRestorationScreen stage="complete" leaving />)
    expect(screen.getByText('Welcome back')).toBeInTheDocument()
    expect(container.querySelector('.zsr--leaving')).toBeInTheDocument()
  })

  it('has nothing that spins: no ring, no glow, no trust row, no dashboard behind it', () => {
    const { container } = render(<SessionRestorationScreen stage="loading-profile" />)
    for (const gone of ['.zsr__loader', '.zsr__ring', '.zsr__glow', '.zsr__badge', '.zsr__trust', '.zsr__skeleton', '.zsr__btn-spinner']) {
      expect(container.querySelector(gone)).toBeNull()
    }
    expect(screen.queryByText(/Secure/)).toBeNull()
  })

  it('shows the real logo with an accessible name', () => {
    render(<SessionRestorationScreen stage="restoring-auth" />)
    expect(screen.getByRole('img', { name: 'ZedExams' })).toBeInTheDocument()
  })

  it('never displays a fake percentage — the filling line is decorative', () => {
    const { container } = render(<SessionRestorationScreen stage="loading-profile" />)
    expect(container.textContent).not.toMatch(/\d+\s*%/)
    // No determinate progressbar semantics leak through.
    expect(container.querySelector('[aria-valuenow]')).toBeNull()
    const line = container.querySelector('.zsr__line')
    expect(line).toBeInTheDocument()
    expect(line).toHaveAttribute('aria-hidden', 'true')
  })

  it('says calmly that it is still working when a working stage runs long, with no buttons', () => {
    render(<SessionRestorationScreen stage="restoring-auth" slow onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(screen.getByText(STAGE_COPY['restoring-auth'].title)).toBeInTheDocument()
    expect(screen.getByText(SLOW_SUBTITLE)).toBeInTheDocument()
    expect(screen.queryByText(STAGE_COPY['restoring-auth'].subtitle)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores slow on a terminal stage — the recovery message speaks there', () => {
    render(<SessionRestorationScreen stage="timeout" slow onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(screen.queryByText(SLOW_SUBTITLE)).toBeNull()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('surfaces the offline recovery card and uses an alert region', () => {
    render(<SessionRestorationScreen stage="offline" onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('You are offline')).toBeInTheDocument()
    // It only shows once nothing saved could open the page, so it says that.
    expect(screen.getByText(/Nothing is saved on this device yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /return to sign in/i })).toBeInTheDocument()
  })

  it('surfaces the timeout recovery card', () => {
    render(<SessionRestorationScreen stage="timeout" onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(screen.getAllByText('This is taking longer than expected').length).toBeGreaterThan(0)
  })

  it('surfaces a friendly error message that reassures the account is safe', () => {
    render(<SessionRestorationScreen stage="error" error="permission-denied" onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(screen.getAllByText('We could not restore your session').length).toBeGreaterThan(0)
    expect(screen.getByText('Your account is safe. Please try again.')).toBeInTheDocument()
  })

  it('calls onRetry when Try again is clicked', () => {
    const onRetry = vi.fn()
    render(<SessionRestorationScreen stage="timeout" onRetry={onRetry} onReturnToSignIn={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('calls onReturnToSignIn when Return to sign in is clicked', () => {
    const onReturnToSignIn = vi.fn()
    render(<SessionRestorationScreen stage="error" onRetry={() => {}} onReturnToSignIn={onReturnToSignIn} />)
    fireEvent.click(screen.getByRole('button', { name: /return to sign in/i }))
    expect(onReturnToSignIn).toHaveBeenCalledTimes(1)
  })

  it('disables both actions while retrying so no duplicate requests fire', () => {
    const onRetry = vi.fn()
    render(<SessionRestorationScreen stage="timeout" retrying onRetry={onRetry} onReturnToSignIn={() => {}} />)
    const tryAgain = screen.getByRole('button', { name: /retrying/i })
    expect(tryAgain).toBeDisabled()
    fireEvent.click(tryAgain)
    expect(onRetry).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /return to sign in/i })).toBeDisabled()
  })

  it('swaps the filling line for the recovery actions on a terminal stage', () => {
    const { container } = render(<SessionRestorationScreen stage="timeout" onRetry={() => {}} onReturnToSignIn={() => {}} />)
    expect(container.querySelector('.zsr__line')).toBeNull()
    expect(screen.getByRole('group', { name: /session recovery options/i })).toBeInTheDocument()
  })
})
