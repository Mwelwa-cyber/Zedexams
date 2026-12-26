import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImportReviewScreen from './ImportReviewScreen'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'
import { savesForReview } from '../lib/importReviewGroups'

const row = (over = {}) => ({ fullName: 'Alex Lobela', admissionNumber: 'ADM-1', gender: 'M', confidence: 1, ...over })

function show(props) {
  return render(<ImportReviewScreen className="Grade 4A" onCancel={vi.fn()} onConfirm={vi.fn()} {...props} />)
}

const open = (n) => userEvent.click(screen.getByRole('button', { name: new RegExp(`details for row ${n}$`) }))

describe('ImportReviewScreen', () => {
  it('is one line for a learner with a name, and says quietly what is missing', async () => {
    show({ proposed: [row({ admissionNumber: null, gender: null })] })
    expect(screen.getByText('1 ready')).toBeInTheDocument()
    expect(screen.getByText('No admission number or gender')).toBeInTheDocument()
    expect(screen.queryByLabelText('Learner name for row 1')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Boy' }))
    expect(screen.getByText('No admission number')).toBeInTheDocument()
    await open(1)
    expect(screen.getByLabelText('Learner name for row 1')).toHaveValue('Alex Lobela')
  })

  it('opens a row with a question, and confirms them all together', async () => {
    const onConfirm = vi.fn()
    show({
      onConfirm,
      proposed: [
        row({ confidence: 0.4 }),
        row({ fullName: 'Bright Kapaso', admissionNumber: 'ADM-2', importWarnings: ['Unrecognised gender "x"'] }),
        row({ fullName: 'Naomi Chipeta', admissionNumber: 'ADM-3' }),
      ],
    })
    expect(screen.getByText('1 ready')).toBeInTheDocument()
    expect(screen.getByLabelText('Learner name for row 1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Learner name for row 3')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm all 2' }))
    expect(screen.getByText('3 ready')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add 3 learners to Grade 4A' }))
    expect(onConfirm.mock.calls[0][0].toAdd.map(savesForReview)).toEqual([false, false, false])
  })

  it('keeps a row open while its name is corrected', async () => {
    show({ proposed: [row({ confidence: 0.4 })] })
    await userEvent.type(screen.getByLabelText('Learner name for row 1'), 'xy')
    expect(screen.getByLabelText('Learner name for row 1')).toHaveValue('Alex Lobelaxy')
  })

  it('keeps a row in a filtered list while it is being typed in', async () => {
    show({ proposed: [row({ admissionNumber: null })] })
    await userEvent.click(screen.getByRole('button', { name: /^Missing information/ }))
    await userEvent.type(screen.getByLabelText('Admission number for row 1'), 'ADM-7')
    expect(screen.getByLabelText('Admission number for row 1')).toHaveValue('ADM-7')
    // Choosing the filter again is what sorts the list afresh.
    await userEvent.click(screen.getByRole('button', { name: /^Missing information/ }))
    expect(screen.getByText('Nothing in this group.')).toBeInTheDocument()
  })

  it('shows a removed row as removed, and puts it back', async () => {
    show({ proposed: [row(), row({ fullName: 'Bright Kapaso', admissionNumber: 'ADM-2' })] })
    await open(1)
    await userEvent.click(screen.getByRole('button', { name: 'Remove row 1 from this import' }))
    expect(screen.getByText(/Removed, will not be added/)).toBeInTheDocument()
    expect(screen.getByText('1 ready')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Put row 1 back' }))
    expect(screen.getByText('2 ready')).toBeInTheDocument()
  })

  it('names the pages that could not be read and offers the way back', async () => {
    const onBackToPages = vi.fn()
    show({ proposed: [row()], failedPages: [2], onBackToPages })
    expect(screen.getByRole('alert')).toHaveTextContent('Page 2 could not be read')
    await userEvent.click(screen.getByRole('button', { name: /Go back to the pages/ }))
    expect(onBackToPages).toHaveBeenCalled()
  })

  it('draws the source page from its own data, not the released preview link', async () => {
    show({
      proposed: [row({ sourcePagePosition: 1 })],
      pages: [{ position: 1, previewUrl: 'blob:gone', dataUrl: 'data:image/jpeg;base64,AA' }],
    })
    await open(1)
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }))
    expect(screen.getByAltText('Page 1 of the class list')).toHaveAttribute('src', 'data:image/jpeg;base64,AA')
  })

  it('says what a file held that could not be read', () => {
    show({ proposed: [row({ importWarnings: ['Admission date "soon" could not be read'] })] })
    expect(screen.getByText('Admission date "soon" could not be read')).toBeInTheDocument()
    expect(screen.getByText(/could not be read for 1 learner\./)).toBeInTheDocument()
  })

  it("the phone's Back asks before the list is lost, and staying keeps it", async () => {
    const onCancel = vi.fn()
    show({ proposed: [row()], onCancel })
    act(() => { expect(handleBackPress()).toBe(true) })
    await userEvent.click(await screen.findByRole('button', { name: 'Keep checking' }))
    expect(onCancel).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
