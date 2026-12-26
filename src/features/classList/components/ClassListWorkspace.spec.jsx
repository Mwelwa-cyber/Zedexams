/**
 * ClassListWorkspace — the Class List page a teacher sees.
 *
 * Laid out like the school's own class list: No., Learner, Admission no.,
 * Gender, Parent phone, Admitted. "Add learner" leads, the quick filters
 * (All, Girls, Boys, Missing details) sit beside the search box, and a detail
 * nobody has filled in prints the word "Missing".
 *
 * The roster is handed in through the `subscribe` prop, so nothing here reads
 * Firestore.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import ClassListWorkspace, { classListFileName } from './ClassListWorkspace'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))

const addRosterEntry = vi.fn(() => Promise.resolve('new-1'))
const updateRosterEntry = vi.fn(() => Promise.resolve())
const removeRosterEntry = vi.fn(() => Promise.resolve())
vi.mock('../../../utils/classRoster', () => ({
  subscribeRoster: vi.fn(() => () => {}),
  addRosterEntry: (...a) => addRosterEntry(...a),
  updateRosterEntry: (...a) => updateRosterEntry(...a),
  removeRosterEntry: (...a) => removeRosterEntry(...a),
}))
vi.mock('../../../utils/classRecords', () => ({ recordsMissingLearner: vi.fn(() => Promise.resolve([])) }))
vi.mock('../../register', () => ({ NewLearnerSyncModal: () => null, newLearnerScope: () => ({}) }))
// The Add learner pop-up has its own tests; here it only needs to show it opened.
vi.mock('./LearnerFormDialog', () => ({
  default: ({ mode, learner }) => <div role="dialog" aria-label="learner form">{mode}:{learner?.fullName || 'new'}</div>,
}))

const REGISTER = {
  id: 'c1', className: 'Grade 3', grade: '3', year: 2027, term: 'Term 1',
  school: 'Jemareen Academy', classTeacherName: 'Mahenga Mwelwa',
}

const learner = (n, name, over = {}) => ({
  id: `l${n}`,
  order: n,
  learnerNumber: String(n),
  admissionNumber: `ADM-00${n}`,
  fullName: name,
  gender: 'F',
  parentPhone: `097741022${n}`,
  admissionDate: '2027-01-11',
  status: 'active',
  needsReview: false,
  ...over,
})

const ROSTER = [
  learner(1, 'Bwalya Banda'),
  learner(2, 'Chanda Mulenga', { gender: 'M' }),
  learner(3, 'Kondwani Tembo', { gender: 'M', parentPhone: '' }),
  learner(4, 'Lubona Mwale'),
  learner(5, 'Mutale Phiri', { gender: 'M', status: 'transferred' }),
]

function renderList({ roster = ROSTER, ...props } = {}) {
  const subscribe = vi.fn((_classId, onRows) => { onRows(roster); return () => {} })
  const handlers = { onCapture: vi.fn(), onImportFile: vi.fn(), onPasteNames: vi.fn(), onRosterChange: vi.fn() }
  render(
    <MemoryRouter>
      <ClassListWorkspace register={REGISTER} subscribe={subscribe} {...handlers} {...props} />
    </MemoryRouter>,
  )
  return { subscribe, ...handlers }
}

const learnerNames = () => screen.getAllByRole('rowheader').map((th) => th.textContent)

describe('ClassListWorkspace — on a computer', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = false })

  it('lays the table out like a school class list', () => {
    renderList()
    const heads = screen.getAllByRole('columnheader').map((th) => th.textContent.trim())
    expect(heads).toEqual(['', 'No.', 'Learner', 'Admission no.', 'Gender', 'Parent phone', 'Admitted', 'Status', 'Actions'])

    const row = screen.getByRole('row', { name: /Bwalya Banda/ })
    expect(within(row).getByText('ADM-001')).toBeInTheDocument()
    expect(within(row).getByText('Girl')).toBeInTheDocument()
    expect(within(row).getByText('0977410221')).toBeInTheDocument()
    expect(within(row).getByText('11/01/2027')).toBeInTheDocument()
  })

  it('prints "Missing" where a detail has not been filled in', () => {
    renderList()
    const row = screen.getByRole('row', { name: /Kondwani Tembo/ })
    expect(within(row).getByText('Missing')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Bwalya Banda/ })).queryByText('Missing')).toBeNull()
  })

  it('shows who the list belongs to and the totals under it', () => {
    renderList()
    expect(screen.getByText('2027 Academic Year · Jemareen Academy · Class teacher: Mahenga Mwelwa')).toBeInTheDocument()
    const summary = screen.getByTestId('class-list-summary')
    // The number the register gives; whoever left is said apart.
    expect(summary).toHaveTextContent('4 learners')
    expect(summary).toHaveTextContent('+ 1 who left')
    expect(summary).toHaveTextContent('2 girls')
    expect(summary).toHaveTextContent('2 boys')
    expect(summary).toHaveTextContent('1 missing a parent phone')
    expect(screen.getByText(/Linked to Class Register/)).toBeInTheDocument()
  })

  it('asks for the last day in class when a group leaves, and saves it', async () => {
    const user = userEvent.setup()
    renderList({ roster: [learner(1, 'Bwalya Banda'), learner(2, 'Chanda Mulenga', { leftClassOn: '2027-01-20' }), learner(3, 'Kondwani Tembo')] })
    for (const name of ['Bwalya Banda', 'Chanda Mulenga']) {
      await user.click(within(screen.getByRole('row', { name: new RegExp(name) })).getByRole('checkbox'))
    }
    await user.click(screen.getByRole('button', { name: 'Mark transferred' }))
    const box = screen.getByRole('alertdialog')
    const date = within(box).getByLabelText('Last day in class')
    expect(date.value).toMatch(/^\d{4}-\d\d-\d\d$/)
    fireEvent.change(date, { target: { value: '2027-01-08' } })
    expect(within(box).getByRole('alert')).toHaveTextContent('Bwalya Banda joined after this day.')
    expect(within(box).getByRole('button', { name: 'Apply' })).toBeDisabled()
    fireEvent.change(date, { target: { value: '2027-02-05' } })
    await user.click(within(box).getByRole('button', { name: 'Apply' }))
    expect(updateRosterEntry.mock.calls).toEqual([
      ['c1', 'l1', { status: 'transferred', leftClassOn: '2027-02-05' }],
      ['c1', 'l2', { status: 'transferred' }],
    ])
  })

  it('opens this class’s own register', () => {
    renderList()
    expect(screen.getByRole('link', { name: 'Open the register' })).toHaveAttribute('href', '/teacher/register/c1/attendance')
  })

  it('puts Add learner first, with every other way in beside it', async () => {
    const user = userEvent.setup()
    const { onCapture, onImportFile, onPasteNames } = renderList()

    await user.click(screen.getByRole('button', { name: 'Import from Excel' }))
    await user.click(screen.getByRole('button', { name: 'Paste names' }))
    await user.click(screen.getByRole('button', { name: 'Capture class list' }))
    expect(onImportFile).toHaveBeenCalledTimes(1)
    expect(onPasteNames).toHaveBeenCalledTimes(1)
    expect(onCapture).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Add learner' }))
    expect(screen.getByRole('dialog', { name: 'learner form' })).toHaveTextContent('add:new')
  })

  it('opens a learner to edit from the row', async () => {
    const user = userEvent.setup()
    renderList()
    await user.click(screen.getByRole('button', { name: 'Edit Lubona Mwale' }))
    expect(screen.getByRole('dialog', { name: 'learner form' })).toHaveTextContent('edit:Lubona Mwale')
  })

  it('filters to girls, boys or missing details, one at a time', async () => {
    const user = userEvent.setup()
    renderList()
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Girls' }))
    expect(learnerNames()).toEqual(['Bwalya Banda', 'Lubona Mwale'])
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Boys' }))
    expect(learnerNames()).toEqual(['Chanda Mulenga', 'Kondwani Tembo', 'Mutale Phiri'])
    expect(screen.getByRole('button', { name: 'Girls' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: /Missing details/ }))
    expect(learnerNames()).toEqual(['Kondwani Tembo'])

    await user.click(screen.getByRole('button', { name: 'All' }))
    expect(learnerNames()).toHaveLength(5)
  })

  it('searches by name, admission number or phone', async () => {
    const user = userEvent.setup()
    renderList()
    const search = screen.getByRole('searchbox', { name: 'Search learners' })
    await user.type(search, 'mwale')
    expect(learnerNames()).toEqual(['Lubona Mwale'])
    await user.clear(search)
    await user.type(search, 'ADM-002')
    expect(learnerNames()).toEqual(['Chanda Mulenga'])
  })

  it('keeps the rarer filters behind More filters', async () => {
    const user = userEvent.setup()
    renderList()
    expect(screen.queryByRole('button', { name: /Needs review/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: /More filters/ }))
    expect(screen.getByRole('button', { name: /Needs review/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Possible duplicates/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Transferred/ }))
    expect(learnerNames()).toEqual(['Mutale Phiri'])
  })

  it('downloads the whole list as a file that opens in Excel', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:x')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderList()
    await user.click(screen.getByRole('button', { name: 'Girls' }))
    await user.click(screen.getByRole('button', { name: 'Download list' }))

    expect(click).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0][0]
    const text = await blob.text()
    // Every learner, not only the girls on screen.
    expect(text).toContain('learnerNumber,admissionNumber,fullName,gender,parentPhone,admissionDate,status')
    expect(text).toContain('Kondwani Tembo')
    expect(text.trim().split('\n')).toHaveLength(6)
    expect(toast.success).toHaveBeenCalledWith('Downloaded 5 learners.')

    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('cannot download an empty list, and still offers every way to fill it', () => {
    renderList({ roster: [] })
    expect(screen.getByRole('button', { name: 'Download list' })).toBeDisabled()
    expect(screen.getByText('No learners yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add learner' })).toBeEnabled()
  })
})

describe('ClassListWorkspace — on a phone', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = true })

  it('shows a card per learner with what is missing in words', () => {
    renderList()
    const list = screen.getByRole('list', { name: 'Learners' })
    expect(within(list).getByText('ADM-001 · Girl')).toBeInTheDocument()
    expect(within(list).getByText('Parent phone missing')).toBeInTheDocument()
    expect(within(list).getByText('BB')).toBeInTheDocument()
    expect(screen.getByText(/\+ 1 who left · 2 girls · 2 boys/)).toBeInTheDocument()
  })

  it('puts the whole class on the page, with no pages to turn', () => {
    renderList({ roster: Array.from({ length: 45 }, (_, i) => learner(i + 1, `Learner ${i + 1}`)) })
    expect(within(screen.getByRole('list', { name: 'Learners' })).getAllByRole('listitem')).toHaveLength(45)
    expect(screen.queryByText(/Rows per page/)).toBeNull()
  })

  it('numbers the learners in class now, as the marking list does', async () => {
    renderList({
      roster: [
        learner(1, 'Bwalya Banda', { learnerNumber: '' }),
        learner(2, 'Mutale Phiri', { learnerNumber: '', status: 'transferred' }),
        learner(3, 'Lubona Mwale', { learnerNumber: '' }),
      ],
    })
    const list = screen.getByRole('list', { name: 'Learners' })
    const numbers = () => within(list).getAllByRole('listitem').map((li) => li.textContent.match(/([\d–]+)\./)[1])
    expect(numbers()).toEqual(['1', '–', '2'])
    // A search does not renumber anyone.
    await userEvent.type(screen.getByRole('searchbox'), 'mwale')
    expect(within(screen.getByRole('list', { name: 'Learners' })).getByRole('listitem')).toHaveTextContent('2. Lubona Mwale')
  })

  it('only badges the learners who are not simply active', () => {
    renderList()
    const list = screen.getByRole('list', { name: 'Learners' })
    expect(within(list).queryByText('Active')).toBeNull()
    expect(within(list).getByText('Transferred')).toBeInTheDocument()
  })

  it('opens a learner to edit when their card is tapped', async () => {
    const user = userEvent.setup()
    renderList()
    await user.click(screen.getByRole('button', { name: 'Edit Bwalya Banda' }))
    expect(screen.getByRole('dialog', { name: 'learner form' })).toHaveTextContent('edit:Bwalya Banda')
  })

  it('keeps Add learner as the one big button and the rest behind Import', async () => {
    const user = userEvent.setup()
    const { onPasteNames } = renderList()

    expect(screen.queryByRole('button', { name: 'Paste names' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Import' }))
    const sheet = screen.getByRole('dialog', { name: 'Import or download' })
    expect(within(sheet).getByRole('button', { name: /Import from Excel/ })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: /Capture class list/ })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: /Download list/ })).toBeInTheDocument()

    await user.click(within(sheet).getByRole('button', { name: /Paste names/ }))
    expect(onPasteNames).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Import or download' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Add learner' }))
    expect(screen.getByRole('dialog', { name: 'learner form' })).toHaveTextContent('add:new')
  })

  it('brings Add learner back at the bottom once the filters are above the screen', () => {
    let seen
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback, options) { seen = { callback, options } }
      observe() {}
      disconnect() {}
    })
    try {
      renderList()
      expect(document.querySelector('.cl-addbar')).toBeNull()
      act(() => seen.callback([{ isIntersecting: false }]))
      expect(document.querySelector('.cl-addbar')).not.toBeNull()
      // Below the screen is not "gone": only above it is.
      expect(seen.options.rootMargin).toMatch(/^0px 0px \d{6,}px/)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has the quick filters in a row of their own', async () => {
    const user = userEvent.setup()
    renderList()
    await user.click(screen.getByRole('button', { name: 'Girls' }))
    const list = screen.getByRole('list', { name: 'Learners' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText(/showing 2/)).toBeInTheDocument()
  })
})

describe('classListFileName', () => {
  it('names the file after the class, without characters a computer refuses', () => {
    expect(classListFileName('Grade 3')).toBe('Grade 3 class list.csv')
    expect(classListFileName('Grade 4A / Blue: 2027')).toBe('Grade 4A Blue 2027 class list.csv')
    expect(classListFileName('')).toBe('Class class list.csv')
  })
})
