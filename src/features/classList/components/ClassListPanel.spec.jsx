/**
 * Import a file: a photo or PDF needs the AI scanner, which is for trial, Pro
 * and Max. A Free teacher gets the upgrade pop-up, never a scanner that can
 * only fail with "Retake them in better light".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ClassListPanel from './ClassListPanel'
import { paywall } from '../../../engines/payment-engine/paywall'

const auth = vi.hoisted(() => ({ userProfile: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: auth.userProfile, isAdmin: false }),
}))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../../utils/classRoster', () => ({
  addRosterEntry: vi.fn(), updateRosterEntry: vi.fn(), listRoster: vi.fn(), parseRosterFile: vi.fn(),
}))
vi.mock('./ClassListWorkspace', () => ({
  default: ({ onImportFile }) => <button type="button" onClick={onImportFile}>import</button>,
}))
vi.mock('./CaptureClassListFlow', () => ({
  default: ({ initialFiles }) => <div data-testid="scanner">{initialFiles?.[0]?.name}</div>,
}))
vi.mock('./ImportReviewScreen', () => ({ default: () => null }))

function pickPhoto() {
  render(<ClassListPanel register={{ id: 'c1', className: 'Grade 3' }} />)
  fireEvent.click(screen.getByText('import'))
  const file = new File(['x'], 'list.pdf', { type: 'application/pdf' })
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } })
}

let shown
let off
beforeEach(() => { shown = []; off = paywall.subscribe((s) => { if (s) shown.push(s) }) })
afterEach(() => { off(); paywall.hide() })

describe('ClassListPanel import', () => {
  it('shows a Free teacher the upgrade pop-up for a PDF and keeps the import window', () => {
    auth.userProfile = {}
    pickPhoto()
    expect(shown[0]).toMatchObject({ reason: 'ai-locked', ctx: { tool: 'class_list' } })
    expect(screen.queryByTestId('scanner')).toBeNull()
    expect(screen.getByText('Import a file')).toBeInTheDocument()
  })

  it('opens the scanner for a Pro teacher', () => {
    auth.userProfile = { teacherPlan: 'pro' }
    pickPhoto()
    // With the file already in it, so it does not have to be picked again.
    expect(screen.getByTestId('scanner')).toHaveTextContent('list.pdf')
    expect(shown).toEqual([])
  })
})
