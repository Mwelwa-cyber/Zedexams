/**
 * Import a file: a photo or PDF needs the AI scanner, which is for trial, Pro
 * and Max. A Free teacher gets the upgrade pop-up, never a scanner that can
 * only fail with "Retake them in better light".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ClassListPanel from './ClassListPanel'
import { bulkAddRoster } from '../../../utils/classRoster'
import { paywall } from '../../../engines/payment-engine/paywall'

const auth = vi.hoisted(() => ({ userProfile: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: auth.userProfile, isAdmin: false }),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../utils/classRoster', () => ({
  bulkAddRoster: vi.fn(), updateRosterEntry: vi.fn(), listRoster: vi.fn(() => Promise.resolve([])), parseRosterFile: vi.fn(),
}))
vi.mock('./ClassListWorkspace', () => ({
  default: ({ onImportFile, onPasteNames }) => (
    <>
      <button type="button" onClick={onImportFile}>import</button>
      <button type="button" onClick={onPasteNames}>paste</button>
    </>
  ),
}))
vi.mock('./CaptureClassListFlow', () => ({
  default: ({ initialFiles }) => <div data-testid="scanner">{initialFiles?.[0]?.name}</div>,
}))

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

describe('ClassListPanel saving an import', () => {
  async function pasteThree() {
    render(<ClassListPanel register={{ id: 'c1', className: 'Grade 3' }} />)
    fireEvent.click(screen.getByText('paste'))
    fireEvent.change(document.querySelector('textarea'), { target: { value: 'Mary Banda\nJohn Phiri\nGrace Tembo' } })
    fireEvent.click(screen.getByRole('button', { name: /Check|Review|Next/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Add 3 learners/ }))
  }
  beforeEach(() => { vi.clearAllMocks(); auth.userProfile = {} })

  it('adds everyone in one write, and a name alone is not flagged', async () => {
    let finish
    bulkAddRoster.mockImplementation((c, t, e, { onWritten }) => { onWritten(); return new Promise((r) => { finish = r }) })
    await pasteThree()
    expect(await screen.findByText('Saving 3 learners…')).toBeInTheDocument()
    expect(bulkAddRoster).toHaveBeenCalledTimes(1)
    const [, , entries, options] = bulkAddRoster.mock.calls[0]
    expect(options.dedupe).toBe(false)
    expect(entries.map((e) => [e.fullName, e.needsReview])).toEqual([['Mary Banda', false], ['John Phiri', false], ['Grace Tembo', false]])
    finish({ added: 3, skipped: 0 })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Grade 3: 3 added.'))
  })

  it('says so when nothing was saved, and keeps the checked list open', async () => {
    bulkAddRoster.mockRejectedValue(new Error('no'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await pasteThree()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('The 3 learners were not saved. Please try again.'))
    expect(screen.getByRole('button', { name: /Add 3 learners/ })).toBeEnabled()
  })
})
