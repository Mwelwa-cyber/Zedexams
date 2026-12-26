import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

import MarkEntryGrid from './MarkEntryGrid'

const saveRecordMarks = vi.fn(async () => ({ count: 1, classAverage: 80, classAverageMark: 8, highest: 8, lowest: 8, passRate: 100 }))
vi.mock('../../../utils/classRecords', () => ({
  saveRecordMarks: (...args) => saveRecordMarks(...args),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
const auth = vi.hoisted(() => ({ userProfile: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: auth.userProfile }),
}))

const record = {
  id: 'rec-1',
  title: 'Mid-term Test',
  columns: [{ key: 'maths', label: 'Maths', max: 50 }, { key: 'eng', label: 'English', max: 50 }],
  rosterSnapshot: [
    { rosterId: 'a', fullName: 'Mary Banda', learnerNumber: '1' },
    { rosterId: 'b', fullName: 'John Phiri', learnerNumber: '2' },
  ],
  marks: {},
}

describe('MarkEntryGrid', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    auth.userProfile = {}
  })

  it('pre-loads roster learners (no retyping)', () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByText('Mary Banda')).toBeInTheDocument()
    expect(screen.getByText('John Phiri')).toBeInTheDocument()
  })

  it('recomputes total + grade live as marks are entered', () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '45' } })
    fireEvent.change(screen.getByLabelText('English mark for Mary Banda'), { target: { value: '45' } })
    // 90/100 = 90% → Excellent. "90" shows in the total cell and the
    // "Highest" stat; the grade label is unique to Mary's row.
    expect(screen.getAllByText('90').length).toBeGreaterThan(0)
    expect(screen.getByText('Excellent')).toBeInTheDocument()
  })

  it('keeps the unsaved warning for marks typed while a save is on its way', async () => {
    let finish
    saveRecordMarks.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const onClose = vi.fn()
    render(<MarkEntryGrid classId="c1" record={record} onClose={onClose} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '45' } })
    fireEvent.click(screen.getAllByRole('button', { name: /^Save/ })[0])
    fireEvent.change(screen.getByLabelText('Maths mark for John Phiri'), { target: { value: '30' } })
    finish({})
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Save/ })[0]).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /Back to mark schedules/ }))
    expect(confirm).toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('shows an ECZ SBA /10 column for SBA records', () => {
    const sbaRecord = { ...record, type: 'sba' } // columns max 100
    render(<MarkEntryGrid classId="c1" record={sbaRecord} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByText('SBA /10')).toBeInTheDocument()
    // Mary 45 + 45 = 90/100 → 9/10.
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '45' } })
    fireEvent.change(screen.getByLabelText('English mark for Mary Banda'), { target: { value: '45' } })
    expect(screen.getAllByText('9').length).toBeGreaterThan(0)
  })

  it('hides the SBA /10 column for non-SBA records', () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.queryByText('SBA /10')).not.toBeInTheDocument()
  })

  it('shows a Final /30 total and no CBC grade for sba_final records', () => {
    const finalRecord = {
      id: 'f1',
      title: 'Final SBA',
      type: 'sba_final',
      columns: [
        { key: 'g5', label: 'Grade 5 (/10)', max: 10 },
        { key: 'g6', label: 'Grade 6 (/10)', max: 10 },
        { key: 'g7', label: 'Grade 7 (/10)', max: 10 },
      ],
      rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda', learnerNumber: '1' }],
      marks: { a: { g5: 8, g6: 9, g7: 9 } }, // 26/30
    }
    render(<MarkEntryGrid classId="c1" record={finalRecord} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByText('Final /30')).toBeInTheDocument()
    expect(screen.queryByText('Grade')).not.toBeInTheDocument()
    expect(screen.getAllByText('26').length).toBeGreaterThan(0) // total
  })

  it('shows a Percent column, not /10, for new-curriculum SBA records', () => {
    const cbc = { ...record, type: 'sba', curriculum: 'cbc', marks: { a: { maths: 40, eng: 30 } } } // 70/100
    render(<MarkEntryGrid classId="c1" record={cbc} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByText('Percent')).toBeInTheDocument()
    expect(screen.queryByText('SBA /10')).not.toBeInTheDocument()
    expect(screen.getByText(/raw total to ECZ/i)).toBeInTheDocument()
  })

  it('weights a new-curriculum Final SBA to 30 from the raw Grade 4 + 5 totals', () => {
    const cbcFinal = {
      id: 'f2',
      title: 'Final SBA',
      type: 'sba_final',
      curriculum: 'cbc',
      columns: [
        { key: 'g4', label: 'Grade 4 (raw /100)', max: 100 },
        { key: 'g5', label: 'Grade 5 (raw /100)', max: 100 },
      ],
      rosterSnapshot: [{ rosterId: 'a', fullName: 'Mary Banda', learnerNumber: '1' }],
      marks: { a: { g4: 80, g5: 70 } }, // 150/200 -> 22.5/30
    }
    render(<MarkEntryGrid classId="c1" record={cbcFinal} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByText('Final /30')).toBeInTheDocument()
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByText('22.5')).toBeInTheDocument()
  })

  it('saves the entered marks', async () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '40' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save marks' })[0])
    await waitFor(() => expect(saveRecordMarks).toHaveBeenCalledTimes(1))
    const [classId, recordId, payload] = saveRecordMarks.mock.calls[0]
    expect(classId).toBe('c1')
    expect(recordId).toBe('rec-1')
    expect(payload.marks.a.maths).toBe(40)
  })

  // [Bug fix #3] Back button dirty-state guard ——————————————————————————————

  it('calls onClose immediately when not dirty', () => {
    const onClose = vi.fn()
    render(<MarkEntryGrid classId="c1" record={record} onClose={onClose} onSaved={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Back to mark schedules/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows a confirm when dirty and does NOT close if the user declines', () => {
    const onClose = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<MarkEntryGrid classId="c1" record={record} onClose={onClose} onSaved={() => {}} />)
    // Enter a mark to set dirty=true
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Back to mark schedules/i }))
    expect(confirmSpy).toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('closes when dirty and the user confirms leaving', () => {
    const onClose = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MarkEntryGrid classId="c1" record={record} onClose={onClose} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('Maths mark for Mary Banda'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Back to mark schedules/i }))
    expect(confirmSpy).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
    confirmSpy.mockRestore()
  })

  const KEY = 'zedexams:mark-draft:t1:c1:rec-1'
  const show = (over = {}, props = {}) => render(
    <MarkEntryGrid classId="c1" record={{ ...record, ...over }} onClose={() => {}} onSaved={() => {}} {...props} />,
  )
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const save = () => fireEvent.click(screen.getAllByRole('button', { name: 'Save marks' })[0])

  it('keeps a mark that is too high as typed, says why, and saves the rest', async () => {
    show({ marks: { b: { maths: 12 } } })
    type('Maths mark for Mary Banda', '40')
    type('Maths mark for John Phiri', '55')
    const box = screen.getByLabelText('Maths mark for John Phiri')
    expect(box).toHaveValue('55')
    expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('The highest is 50')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument() // John is not counted
    save()
    await waitFor(() => expect(saveRecordMarks).toHaveBeenCalledTimes(1))
    const { marks } = saveRecordMarks.mock.calls[0][2]
    expect(marks.a.maths).toBe(40)
    expect(marks.b.maths).toBe(12) // the mark saved before is not wiped
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Marks saved. 1 mark still to correct was not saved.'))
    expect(box).toHaveValue('55')
    type('Maths mark for John Phiri', '50')
    expect(screen.queryByText('The highest is 50')).not.toBeInTheDocument()
    save()
    await waitFor(() => expect(saveRecordMarks.mock.calls[1][2].marks.b.maths).toBe(50))
  })

  it('does not count a learner with no marks as 0', () => {
    show({ marks: { a: { maths: 40, eng: 40 } } })
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getAllByText('80%')).toHaveLength(2) // Mary's own, and the class average
    expect(screen.getByText('100%')).toBeInTheDocument() // pass rate
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
    expect(screen.getByText(/means absent or not marked/)).toBeInTheDocument()
  })

  it('shows no averages before anybody has marks', () => {
    show()
    expect(screen.getByText('0 of 2')).toBeInTheDocument()
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
  })

  it('keeps typed marks on the device and offers them back', () => {
    const { unmount } = show({ marks: { b: { eng: 9 } } })
    type('Maths mark for Mary Banda', '41')
    type('English mark for Mary Banda', '60') // too high: comes back as typed
    unmount()
    expect(JSON.parse(localStorage.getItem(KEY)).cells).toEqual({ a: { maths: '41', eng: '60' } })

    const again = show({ marks: { b: { eng: 9 } } })
    expect(screen.getByText(/You typed 2 marks here that were not saved/)).toBeInTheDocument()
    expect(screen.getByLabelText('Maths mark for Mary Banda')).toHaveValue('')
    // Typing before answering loses neither.
    type('Maths mark for John Phiri', '7')
    again.unmount()
    show({ marks: { b: { eng: 9 } } })
    fireEvent.click(screen.getByRole('button', { name: 'Put them back' }))
    expect(screen.getByLabelText('Maths mark for Mary Banda')).toHaveValue('41')
    expect(screen.getByLabelText('English mark for Mary Banda')).toHaveValue('60')
    expect(screen.getByLabelText('Maths mark for John Phiri')).toHaveValue('7')
  })

  it('offers nothing that has been saved since, and forgets what is thrown away', () => {
    localStorage.setItem(KEY, JSON.stringify({ cells: { a: { maths: '41' } }, savedAt: Date.now() }))
    const first = show({ marks: { a: { maths: 41 } } })
    expect(screen.queryByText(/You typed/)).not.toBeInTheDocument()
    first.unmount()
    localStorage.setItem(KEY, JSON.stringify({ cells: { a: { maths: '41' } }, savedAt: Date.now() }))
    const second = show()
    fireEvent.click(screen.getByRole('button', { name: 'Throw it away' }))
    second.unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('never offers an older mark back over one typed in its box since', async () => {
    localStorage.setItem(KEY, JSON.stringify({ cells: { a: { maths: '15' } }, savedAt: Date.now() }))
    const { unmount } = show({ marks: { a: { maths: 11 } } })
    expect(screen.getByText(/You typed 1 mark here/)).toBeInTheDocument()
    type('Maths mark for Mary Banda', '17')
    expect(screen.queryByText(/You typed 1 mark here/)).not.toBeInTheDocument()
    save()
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Saved' })).toHaveLength(2))
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('keeps nothing on the device when the teacher turned drafts off', () => {
    auth.userProfile = { teacherPreferences: { advanced: { autosave: false } } }
    const { unmount } = show()
    type('Maths mark for Mary Banda', '41')
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('drops the draft once the marks are saved', async () => {
    const { unmount } = show()
    type('Maths mark for Mary Banda', '41')
    save()
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Saved' })).toHaveLength(2))
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('with no internet: does not wait, says so, and settles the draft when the server answers', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    let finish
    saveRecordMarks.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    const { unmount } = show({}, { onClose })
    type('Maths mark for Mary Banda', '41')
    save()
    expect(await screen.findByText('Saved on this device. They will upload when you are online.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Back to mark schedules/ }))
    expect(onClose).toHaveBeenCalled() // nothing left to ask about
    unmount()
    expect(localStorage.getItem(KEY)).not.toBeNull()
    finish({ count: 1 })
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull())
    online.mockRestore()
  })

  it('has the learner name fixed at the left and Save under the list too', () => {
    show()
    expect(screen.getByText('Mary Banda')).toHaveClass('sticky', 'left-0')
    expect(screen.getAllByRole('button', { name: 'Saved' })).toHaveLength(2)
  })

  it('names the tab its Back button goes to', () => {
    show({}, { backLabel: 'Back to SBA' })
    expect(screen.getByRole('button', { name: /Back to SBA/ })).toBeInTheDocument()
  })

  it('one learner at a time: long names are written in full, wrong marks can be found again', async () => {
    show({ columns: [{ key: 'long', label: 'Creative and Technology Studies', max: 40 }, { key: 'q', label: '3', max: 2 }] })
    type('Creative and Technology Studies mark for John Phiri', '44')
    fireEvent.click(screen.getByRole('tab', { name: 'One learner' }))
    expect(screen.getByText('Creative and Technology Studies')).not.toHaveClass('truncate')
    expect(screen.getByText('Q3').parentElement).toHaveClass('w-14')
    expect(screen.getByText('No marks yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /John Phiri, Creative and Technology Studies: 44\. The highest is 40/ }))
    const box = screen.getByLabelText('Creative and Technology Studies mark for John Phiri')
    expect(box).toHaveValue('44')
    await waitFor(() => expect(box).toHaveFocus())
  })

  it('one learner at a time: Enter goes to the next box, then to the next learner', async () => {
    show({ columns: [{ key: 'a', label: 'Maths', max: 40 }, { key: 'q', label: '3', max: 2 }, { key: 'b', label: 'English', max: 60 }] })
    fireEvent.click(screen.getByRole('tab', { name: 'One learner' }))
    const boxes = () => screen.getAllByRole('textbox')
    const first = boxes()[0].getAttribute('aria-label')
    boxes()[0].focus()
    fireEvent.keyDown(boxes()[0], { key: 'Enter' })
    expect(boxes()[1]).toHaveFocus()
    fireEvent.keyDown(boxes()[1], { key: 'Enter' })
    await waitFor(() => expect(boxes()[0]).toHaveFocus())
    expect(boxes()[0].getAttribute('aria-label')).not.toBe(first)
    expect(boxes()[0]).toHaveAttribute('enterkeyhint', 'next')
  })
})
