/**
 * LearnerFormDialog — the Add a learner pop-up (and Edit, and "has left").
 *
 * Adding asks for name, gender and admission date up front; the other four
 * fields sit under "More details"; "Save and add another" keeps the pop-up
 * open for the next child. What is saved has the same shape as before.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import LearnerFormDialog from './LearnerFormDialog'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

function renderDialog(props = {}) {
  const onSave = props.onSave || vi.fn(() => Promise.resolve({ ok: true, keepOpen: false }))
  const onClose = vi.fn()
  render(<LearnerFormDialog mode="add" className="Grade 3" {...props} onSave={onSave} onClose={onClose} />)
  return { onSave, onClose }
}

const dialog = () => screen.getByRole('dialog', { name: /learner/i })

describe('LearnerFormDialog — adding', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = false })

  it('asks for name, gender and admission date first, with the rest folded away', () => {
    renderDialog()
    expect(screen.getByRole('heading', { name: 'Add a learner' })).toBeInTheDocument()
    expect(screen.getByText('Grade 3 · They will show on the Class Register too.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Gender' })).toBeInTheDocument()
    expect(screen.getByLabelText('Admission date')).toBeInTheDocument()

    const more = screen.getByRole('button', { name: /More details \(optional\)/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Admission number')).toBeNull()
    expect(screen.queryByLabelText('Parent or guardian phone')).toBeNull()
  })

  it('opens More details to the four optional fields', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('button', { name: /More details/ }))
    expect(screen.getByRole('button', { name: /More details/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Admission number')).toBeInTheDocument()
    expect(screen.getByLabelText('Date of birth')).toBeInTheDocument()
    expect(screen.getByLabelText('Parent or guardian phone')).toBeInTheDocument()
    expect(screen.getByLabelText('Previous school')).toBeInTheDocument()
  })

  it('picks gender with one tap, and starts on Not recorded', async () => {
    const user = userEvent.setup()
    renderDialog()
    const group = screen.getByRole('group', { name: 'Gender' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Girl', 'Boy', 'Other', 'Not recorded'])
    expect(within(group).getByRole('button', { name: 'Not recorded' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(group).getByRole('button', { name: 'Girl' }))
    expect(within(group).getByRole('button', { name: 'Girl' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'Not recorded' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves the same record as before: stored gender, upper-case admission number, blanks as null', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog()
    await user.type(screen.getByLabelText(/Full name/), '  Chanda Mulenga ')
    await user.click(screen.getByRole('button', { name: 'Boy' }))
    await user.click(screen.getByRole('button', { name: /More details/ }))
    await user.type(screen.getByLabelText('Admission number'), 'adm-002')
    await user.click(screen.getByRole('button', { name: 'Add learner' }))

    expect(onSave).toHaveBeenCalledTimes(1)
    const [patch, opts] = onSave.mock.calls[0]
    expect(patch).toEqual({
      fullName: 'Chanda Mulenga',
      admissionNumber: 'ADM-002',
      gender: 'M',
      parentPhone: null,
      admissionDate: null,
      joinedClassOn: null,
      dateOfBirth: null,
      previousSchool: null,
      status: 'active',
      learnerNumber: '',
      needsReview: false,
      reviewReasons: [],
    })
    expect(opts).toEqual({ addAnother: false })
  })

  it('leaves the admission date blank unless the teacher picks one', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({ termStartDate: '2027-01-11' })
    expect(screen.getByLabelText('Admission date')).toHaveValue('')

    await user.click(screen.getByRole('button', { name: /First day of term · Mon, 11 January 2027/ }))
    expect(screen.getByLabelText('Admission date')).toHaveValue('2027-01-11')

    await user.type(screen.getByLabelText(/Full name/), 'Bwalya Banda')
    await user.click(screen.getByRole('button', { name: 'Add learner' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ admissionDate: '2027-01-11', joinedClassOn: '2027-01-11' })
  })

  it('offers Today always, and the first day of term only when it is known', async () => {
    const user = userEvent.setup()
    renderDialog()
    expect(screen.queryByRole('button', { name: /First day of term/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByLabelText('Admission date').value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('will not save without a name', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the learner’s full name.')
  })

  it('Save and add another keeps the pop-up open, clears the child and keeps the date', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(() => Promise.resolve({ ok: true, keepOpen: true }))
    const { onClose } = renderDialog({ onSave, termStartDate: '2027-01-11' })

    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Boy' }))
    await user.click(screen.getByRole('button', { name: /First day of term/ }))
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Chanda Mulenga', gender: 'M' }), { addAnother: true })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Chanda Mulenga added.'))
    expect(screen.getByLabelText(/Full name/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Not recorded' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Admission date')).toHaveValue('2027-01-11')
    expect(screen.getByLabelText(/Full name/)).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/Full name/), 'Lubona Mwale')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Lubona Mwale added. 2 learners added so far.'))
  })

  it('keeps what was typed when the save fails', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(() => Promise.resolve({ ok: false, keepOpen: false }))
    renderDialog({ onSave })
    await user.type(screen.getByLabelText(/Full name/), 'Chanda Mulenga')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Chanda Mulenga')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('on a computer: Cancel, Save and add another, Add learner', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    expect(screen.getByRole('button', { name: 'Save and add another' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add learner' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('on a phone: the two save buttons stack, and the sheet asks to sit above the bottom bar', () => {
    viewport.mobile = true
    renderDialog()
    expect(screen.getByRole('button', { name: 'Add learner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save and add another' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(dialog()).toHaveClass('zx-sheet-above-dock')
  })
})

describe('LearnerFormDialog — editing and leaving', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = false })

  const LEARNER = {
    id: 'l1', fullName: 'Ruth Mwila', admissionNumber: 'ADM-005', gender: 'F',
    parentPhone: '0977248152', admissionDate: '2027-01-11', status: 'active', learnerNumber: '5',
  }

  it('opens an existing learner with their details showing, and no Save and add another', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({ mode: 'edit', learner: LEARNER })
    expect(screen.getByRole('heading', { name: 'Edit learner' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Ruth Mwila')
    expect(screen.getByRole('button', { name: 'Girl' })).toHaveAttribute('aria-pressed', 'true')
    // Details already recorded are not hidden behind a fold.
    expect(screen.getByLabelText('Admission number')).toHaveValue('ADM-005')
    expect(screen.getByLabelText('Parent or guardian phone')).toHaveValue('0977248152')
    expect(screen.getByLabelText('Status')).toHaveValue('active')
    expect(screen.queryByRole('button', { name: 'Save and add another' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      fullName: 'Ruth Mwila', admissionNumber: 'ADM-005', gender: 'F', parentPhone: '0977248152',
      admissionDate: '2027-01-11', status: 'active', learnerNumber: '5',
    })
  })

  it('keeps a gender of Other as it is', () => {
    renderDialog({ mode: 'edit', learner: { ...LEARNER, gender: 'other' } })
    expect(screen.getByRole('button', { name: 'Other' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('lets a learner who left come back with a later admission date', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({
      mode: 'edit',
      learner: { ...LEARNER, admissionDate: '2027-05-10', status: 'transferred', leftClassOn: '2027-03-01' },
    })
    await user.selectOptions(screen.getByLabelText('Status'), 'active')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ status: 'active', admissionDate: '2027-05-10' })
  })

  it('records a departure exactly as before', async () => {
    const user = userEvent.setup()
    const { onSave } = renderDialog({ mode: 'leave', learner: LEARNER })
    expect(screen.getByRole('heading', { name: 'Record that Ruth Mwila has left' })).toBeInTheDocument()
    // The leaving date is required; without it nothing is saved.
    await user.click(screen.getByRole('button', { name: 'Record departure' }))
    expect(onSave).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Leaving date'), '2027-03-01')
    await user.click(screen.getByRole('button', { name: 'Record departure' }))
    expect(onSave.mock.calls[0][0]).toEqual({
      status: 'transferred', leftClassOn: '2027-03-01', leavingReason: null, destinationSchool: null,
    })
  })
})

describe('the sheet above the phone bottom bar', () => {
  // vitest runs from the repo root.
  const css = readFileSync('src/shared/styles/dashboardV2.css', 'utf8')

  it('lifts the sheet above the dock on a phone, and the dock above the dimmed backdrop', () => {
    expect(css).toMatch(/@media \(max-width: 639px\)\s*\{\s*body:has\(\.tdv2m-dockbar:not\(\.is-hidden-bottom\)\)\s+\.zx-sheet-above-dock\s*\{[^}]*bottom:\s*calc\(84px/)
    expect(css).toMatch(/body:has\(\.zx-sheet-above-dock\)\s+\.tdv2m-dockbar\s*\{[^}]*z-index:\s*80/)
  })

  it('does not match the rule that hides the dock under a full-screen modal', () => {
    viewport.mobile = true
    render(<><nav className="tdv2m-dockbar" /><LearnerFormDialog mode="add" onSave={() => {}} onClose={() => {}} /></>)
    expect(document.querySelector('body:has(.fixed.inset-0[aria-modal="true"]) .tdv2m-dockbar')).toBeNull()
    expect(document.querySelector('body:has(.zx-sheet-above-dock) .tdv2m-dockbar')).not.toBeNull()
  })
})
