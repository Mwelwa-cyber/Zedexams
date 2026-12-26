/**
 * MarkAttendanceView — the behaviours a register of 86 learners depends on.
 *
 * Four of these are rules rather than features, and each has burned somebody
 * in a real register somewhere:
 *
 *   Unmarked is counted apart from absent, always — and an unmarked row stays
 *     flagged until it is dealt with.
 *   Mark-all-present exists and does not have to be undone learner by learner.
 *   Keyboard shortcuts stop while the teacher is typing, or searching for
 *     "Phiri" marks four children present, sick and absent on the way.
 *   A learner outside their enrolment window is not on the day at all.
 */
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import MarkAttendanceView from './MarkAttendanceView'

vi.mock('../../../../shared/components/Toast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))

// Desktop by default, so the keyboard path is exercised; the phone-layout
// tests flip this.
const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

const TERM = { startDate: '2026-05-11', endDate: '2026-08-07' }
const TODAY = '2026-05-14'

function makeRoster(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `l${i + 1}`,
    order: i + 1,
    fullName: `Learner ${i + 1}`,
    admissionNumber: `ADM-${String(i + 1).padStart(3, '0')}`,
  }))
}

function makeHook(over = {}) {
  const setStatus = vi.fn()
  const markAllPresent = vi.fn(() => 3)
  return {
    roster: makeRoster(3),
    termInfo: TERM,
    days: [{ date: TODAY, markable: true, isFuture: false }],
    todayIso: TODAY,
    selectedDate: TODAY,
    setSelectedDate: vi.fn(),
    displayedRecords: {},
    setStatus,
    setNote: vi.fn(),
    markAllPresent,
    undoLast: vi.fn(() => true),
    canUndo: false,
    saveState: 'saved',
    pendingCount: 0,
    pendingLearnerIds: new Set(),
    syncIssues: [],
    retry: vi.fn(),
    saveNow: vi.fn(),
    hydrated: true,
    remoteEditNotice: null,
    dismissRemoteEditNotice: vi.fn(),
    resolveConflict: vi.fn(),
    retryRejected: vi.fn(),
    discardRejected: vi.fn(),
    ...over,
  }
}

const CAN_MARK = { allowed: true, reason: 'ok' }

function totalFor(label) {
  const list = screen.getByLabelText('Attendance totals for this day')
  const tile = within(list).getByText(label).closest('li')
  return tile.querySelector('span:last-child').textContent
}

describe('MarkAttendanceView — unmarked is never absent', () => {
  beforeEach(() => vi.clearAllMocks())

  it('counts an unmarked learner as unmarked, and absent stays zero', () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    expect(totalFor('Unmarked')).toBe('3')
    expect(totalFor('Absent')).toBe('0')
    expect(screen.getByText('0 of 3 marked')).toBeInTheDocument()
    expect(screen.getByText('3 left')).toBeInTheDocument()
  })

  it('keeps an unmarked row flagged, and clears the flag once the learner is marked', () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'present' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const rows = within(screen.getByRole('list', { name: 'Learners' })).getAllByRole('listitem')
    expect(rows[0]).not.toHaveAttribute('data-unmarked')
    expect(rows[1]).toHaveAttribute('data-unmarked', 'true')
    expect(rows[1].className).toContain('bg-amber-50')
  })

  it('shows how far through the class the teacher is', () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'present' }, l2: { status: 'absent' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const bar = screen.getByRole('progressbar', { name: 'Learners marked' })
    expect(bar).toHaveAttribute('aria-valuenow', '2')
    expect(bar).toHaveAttribute('aria-valuemax', '3')
    expect(screen.getByText('2 of 3 marked')).toBeInTheDocument()
    expect(screen.getByText('1 left')).toBeInTheDocument()
  })

  it('moves a learner out of unmarked when they are marked, into their own status', () => {
    const hook = makeHook({
      displayedRecords: { l1: { status: 'present' }, l2: { status: 'absent' } },
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(totalFor('Present')).toBe('1')
    expect(totalFor('Absent')).toBe('1')
    expect(totalFor('Unmarked')).toBe('1')
  })

  it('offers Unmarked as its own filter, separate from Absent', async () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'present' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: /^Unmarked 2$/ }))
    expect(screen.getByText('Learner 2')).toBeInTheDocument()
    expect(screen.queryByText('Learner 1')).not.toBeInTheDocument()
  })
})

describe('MarkAttendanceView — exception-first marking', () => {
  beforeEach(() => vi.clearAllMocks())

  it('marks the whole class present in one press', async () => {
    const hook = makeHook()
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mark all present' }))
    expect(hook.markAllPresent).toHaveBeenCalledTimes(1)
  })

  it('on a phone the app\'s own offline note stays away while the save line shows', () => {
    const own = () => 'ownOfflineNote' in document.documentElement.dataset
    viewport.mobile = true
    const { unmount } = render(<MarkAttendanceView registerHook={makeHook({ saveState: 'offline' })} canMark={CAN_MARK} />)
    expect(own()).toBe(true)
    unmount()
    expect(own()).toBe(false)
    // Nothing changed yet: no save line, so the note is the only one to say it.
    const quiet = render(<MarkAttendanceView registerHook={makeHook({ saveState: 'saved', canUndo: false, savedAt: null })} canMark={CAN_MARK} />)
    expect(own()).toBe(false)
    quiet.unmount()
    viewport.mobile = false
  })

  it('lets a single learner be changed afterwards without touching the rest', async () => {
    const hook = makeHook({
      displayedRecords: { l1: { status: 'present' }, l2: { status: 'present' }, l3: { status: 'present' } },
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: 'Absent — Learner 2' }))
    expect(hook.setStatus).toHaveBeenCalledTimes(1)
    expect(hook.setStatus).toHaveBeenCalledWith('l2', 'absent', {})
  })

  it('puts all five marks on every row, in words', async () => {
    const hook = makeHook()
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    for (const label of ['Present', 'Absent', 'Sick', 'Late', 'Excused']) {
      const button = screen.getByRole('button', { name: `${label} — Learner 1` })
      expect(button).toHaveTextContent(label)
    }
    await userEvent.click(screen.getByRole('button', { name: 'Late — Learner 3' }))
    expect(hook.setStatus).toHaveBeenCalledWith('l3', 'late', {})
  })

  it('takes a mark off when the same button is pressed again', async () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'sick' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const sick = screen.getByRole('button', { name: 'Sick — Learner 1' })
    expect(sick).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(sick)
    expect(hook.setStatus).toHaveBeenCalledWith('l1', null, {})
  })

  it('keeps not-applicable, the note and clear behind More', async () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'present' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.queryByRole('button', { name: /Not applicable — Learner 1/ })).not.toBeInTheDocument()
    const trigger = screen.getAllByRole('button', { name: /More attendance options/ })[0]
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: /Add a note/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Clear status/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitem', { name: /Not applicable/ }))
    expect(hook.setStatus).toHaveBeenCalledWith('l1', 'not_applicable', {})
  })

  it('closes the More menu on Escape, which is what the Android back button sends', async () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    const trigger = screen.getAllByRole('button', { name: /More attendance options/ })[0]
    await userEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('opens a note field for a marked learner from More', async () => {
    const hook = makeHook({ displayedRecords: { l2: { status: 'sick' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.queryByLabelText('Note for Learner 2')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'More attendance options for Learner 2' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /Add a note/ }))
    await userEvent.type(screen.getByLabelText('Note for Learner 2'), 'x')
    expect(hook.setNote).toHaveBeenCalledWith('l2', 'x', {})
  })
})

describe('MarkAttendanceView — keyboard', () => {
  beforeEach(() => vi.clearAllMocks())

  it('marks the focused learner from the keyboard', async () => {
    const hook = makeHook()
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByText('Learner 2'))
    await userEvent.keyboard('a')
    expect(hook.setStatus).toHaveBeenCalledWith('l2', 'absent', {})
  })

  it('clears a status with Delete', async () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'present' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByText('Learner 1'))
    await userEvent.keyboard('{Delete}')
    expect(hook.setStatus).toHaveBeenCalledWith('l1', null, {})
  })

  it('does NOT fire while the teacher is typing in the search box', async () => {
    const hook = makeHook()
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.type(screen.getByLabelText('Search learner'), 'Phiri')
    expect(hook.setStatus).not.toHaveBeenCalled()
  })
})

describe('MarkAttendanceView — one-by-one mode', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows one learner at a time with their position in the class', async () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: 'One by one' }))
    expect(screen.getByText('Learner 1 of 3')).toBeInTheDocument()
    expect(screen.getByText('ADM-001')).toBeInTheDocument()
    expect(screen.queryByText('Learner 3')).not.toBeInTheDocument()
  })

  it('advances to the next learner after a mark', async () => {
    const hook = makeHook()
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: 'One by one' }))
    await userEvent.click(screen.getByRole('button', { name: 'Present' }))
    expect(hook.setStatus).toHaveBeenCalledWith('l1', 'present', {})
    expect(screen.getByText('Learner 2 of 3')).toBeInTheDocument()
  })

  // The register itself: marking a learner takes them off the Unmarked list.
  function LiveRegister() {
    const [records, setRecords] = useState({})
    const hook = {
      ...makeHook(),
      displayedRecords: records,
      setStatus: (id, status) => setRecords((r) => ({ ...r, [id]: { status, note: '' } })),
    }
    return <MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />
  }

  it('does not skip a learner while showing only the unmarked', async () => {
    render(<LiveRegister />)
    await userEvent.click(screen.getByRole('button', { name: 'One by one' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Show learners' })).getByRole('button', { name: /Unmarked/ }))
    expect(screen.getByText('ADM-001')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Present' }))
    expect(screen.getByText('ADM-002')).toBeInTheDocument()
    await userEvent.keyboard('a')
    expect(screen.getByText('ADM-003')).toBeInTheDocument()
  })

  it('starts again from the first learner when the filter changes', async () => {
    render(<LiveRegister />)
    await userEvent.click(screen.getByRole('button', { name: 'One by one' }))
    await userEvent.click(screen.getByRole('button', { name: 'Next learner' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Show learners' })).getByRole('button', { name: /Unmarked/ }))
    expect(screen.getByText('Learner 1 of 3')).toBeInTheDocument()
  })
})

describe('MarkAttendanceView — days and enrolment', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says plainly when the day is not a teaching day, and disables marking', () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={{ allowed: false, reason: 'non_teaching' }} />)
    expect(screen.getByText(/not a scheduled teaching day/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark all present' })).toBeDisabled()
  })

  it('leaves a learner off a day before their admission date', () => {
    const hook = makeHook({
      roster: [
        { id: 'l1', order: 1, fullName: 'Already Here', admissionNumber: 'ADM-001' },
        { id: 'l2', order: 2, fullName: 'Joins Later', admissionNumber: 'ADM-002', joinedClassOn: '2026-06-01' },
      ],
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.getByText('Already Here')).toBeInTheDocument()
    expect(screen.queryByText('Joins Later')).not.toBeInTheDocument()
    expect(screen.getByText('0 of 1 marked')).toBeInTheDocument()
  })

  it('leaves a learner off a day after they left', () => {
    const hook = makeHook({
      roster: [
        { id: 'l1', order: 1, fullName: 'Still Here', admissionNumber: 'ADM-001' },
        { id: 'l2', order: 2, fullName: 'Transferred Out', admissionNumber: 'ADM-002', leftClassOn: '2026-05-12' },
      ],
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.queryByText('Transferred Out')).not.toBeInTheDocument()
  })

  it('asks for a reason when a past day is being corrected', () => {
    const hook = makeHook({
      selectedDate: '2026-05-12', todayIso: TODAY, displayedRecords: { l1: { status: 'present' } },
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.getByLabelText(/Reason for correcting a past day/i)).toBeInTheDocument()
    expect(screen.getByText(/recorded in the audit trail/i)).toBeInTheDocument()
  })
})

describe('MarkAttendanceView — filling in a day that was missed', () => {
  it('is not called a correction, before or after the first mark', async () => {
    const over = { selectedDate: '2026-05-12', todayIso: TODAY }
    const { rerender } = render(<MarkAttendanceView registerHook={makeHook(over)} canMark={CAN_MARK} />)
    expect(screen.queryByLabelText(/Reason for correcting/i)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Present — Learner 1' }))
    rerender(<MarkAttendanceView registerHook={makeHook({ ...over, displayedRecords: { l1: { status: 'present' } } })} canMark={CAN_MARK} />)
    expect(screen.queryByLabelText(/Reason for correcting/i)).not.toBeInTheDocument()
  })
})

describe('MarkAttendanceView — the quiet line', () => {
  const day = (date, records = {}) => ({ date, markable: true, isFuture: false, records })

  it('names the days not finished and who is away, with a number to call', async () => {
    const away = { l1: { status: 'absent' } }
    const daysWithRecords = [
      day('2026-05-11', away), day('2026-05-12', { ...away, l2: { status: 'present' }, l3: { status: 'present' } }),
      day('2026-05-13', { ...away, l2: { status: 'present' }, l3: { status: 'present' } }), day(TODAY),
    ]
    const roster = makeRoster(3)
    roster[0].parentPhone = '097 712 3456'
    const hook = makeHook({ daysWithRecords, roster })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const line = screen.getByRole('button', { name: /1 earlier day not finished · 1 away 3 days or more/ })
    expect(screen.queryByText(/Learner 1, 3 days/)).not.toBeInTheDocument()
    await userEvent.click(line)
    expect(screen.getByText('Learner 1, 3 days')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 097 712 3456' })).toHaveAttribute('href', 'tel:0977123456')
    await userEvent.click(screen.getByRole('button', { name: /11 May/ }))
    expect(hook.setSelectedDate).toHaveBeenCalledWith('2026-05-11')
  })

  it('is not there when there is nothing to say', () => {
    render(<MarkAttendanceView registerHook={makeHook({ daysWithRecords: [day(TODAY)] })} canMark={CAN_MARK} />)
    expect(screen.queryByRole('region', { name: 'Worth a look' })).not.toBeInTheDocument()
  })
})

describe('MarkAttendanceView — the day and its week', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says which week of the term the day is in, and when it is the first day', () => {
    const hook = makeHook({
      days: [
        { date: '2026-05-11', classification: 'teaching_day', markable: true },
        { date: '2026-05-12', classification: 'teaching_day', markable: true },
        { date: '2026-05-18', classification: 'teaching_day', markable: true },
      ],
      selectedDate: '2026-05-11',
      todayIso: '2026-05-18',
    })
    const { rerender } = render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.getByText('First day of term · Week 1')).toBeInTheDocument()
    rerender(<MarkAttendanceView registerHook={{ ...hook, selectedDate: '2026-05-18' }} canMark={CAN_MARK} />)
    expect(screen.getByText('Week 2 · Today')).toBeInTheDocument()
  })

  it('steps to the previous and next school day', async () => {
    const setSelectedDate = vi.fn()
    const hook = makeHook({
      days: [
        { date: '2026-05-13', markable: true },
        { date: TODAY, markable: true },
        { date: '2026-05-15', markable: false, isFuture: true },
      ],
      setSelectedDate,
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.click(screen.getByRole('button', { name: 'Previous school day' }))
    expect(setSelectedDate).toHaveBeenCalledWith('2026-05-13')
    expect(screen.getByRole('button', { name: 'Next school day' })).toBeDisabled()
  })
})

describe('MarkAttendanceView — offline and sync', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says when the last save finished, on the 24-hour clock', () => {
    const hook = makeHook({ saveState: 'saving' })
    const { rerender } = render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    rerender(<MarkAttendanceView registerHook={{ ...hook, saveState: 'saved' }} canMark={CAN_MARK} />)
    expect(screen.getByText(/^All changes saved at ([01]\d|2[0-3]):[0-5]\d$/)).toBeInTheDocument()
  })

  it('does not invent a save time for a register nobody has touched', () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('says the work is saved on the device, not that it is lost', () => {
    render(<MarkAttendanceView registerHook={makeHook({ saveState: 'offline' })} canMark={CAN_MARK} />)
    expect(screen.getByText(/Saved on this device/i)).toBeInTheDocument()
  })

  it('surfaces a conflict with both resolutions rather than picking one', () => {
    const hook = makeHook({
      saveState: 'conflict',
      syncIssues: [{ kind: 'conflict', date: TODAY, learnerIds: ['l1'] }],
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Learner 1')
    expect(screen.getByRole('button', { name: 'Keep my marks' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep theirs' })).toBeInTheDocument()
  })
})

describe('MarkAttendanceView — two devices, one learner', () => {
  it('shows both marks for each learner and keeps the one pressed', async () => {
    const hook = makeHook({
      saveState: 'conflict',
      syncIssues: [{
        kind: 'conflict', date: TODAY, learnerIds: ['l1', 'l2'],
        rows: [
          { learnerId: 'l1', mine: { status: 'present' }, theirs: { status: 'absent' } },
          { learnerId: 'l2', mine: { status: null }, theirs: { status: 'late' } },
        ],
      }],
    })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const box = screen.getByRole('alert')
    expect(box).toHaveTextContent('This device: PresentOther device: Absent')
    expect(box).toHaveTextContent('This device: No markOther device: Late')
    await userEvent.click(within(box).getByRole('button', { name: 'Keep Absent from the other device for Learner 1' }))
    expect(hook.resolveConflict).toHaveBeenCalledWith(TODAY, 'theirs', 'l1')
    await userEvent.click(within(box).getByRole('button', { name: 'Keep all from this device' }))
    expect(hook.resolveConflict).toHaveBeenLastCalledWith(TODAY, 'mine')
  })
})

describe('MarkAttendanceView — a class of 100', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders every learner and counts them all as unmarked', () => {
    const hook = makeHook({ roster: makeRoster(100) })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(totalFor('Unmarked')).toBe('100')
    expect(screen.getByText('Learner 100')).toBeInTheDocument()
    expect(screen.getByText('0 of 100 marked')).toBeInTheDocument()
  })

  it('narrows a hundred learners to one with the search box', async () => {
    const hook = makeHook({ roster: makeRoster(100) })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    await userEvent.type(screen.getByLabelText('Search learner'), 'ADM-042')
    expect(screen.getByText('Learner 42')).toBeInTheDocument()
    expect(screen.queryByText('Learner 43')).not.toBeInTheDocument()
  })
})

describe('MarkAttendanceView — before the term starts', () => {
  it('says when marking opens instead of showing an empty day', () => {
    render(
      <MarkAttendanceView
        registerHook={makeHook({
          termInfo: { ...TERM, termLabel: 'Term 2' },
          todayIso: '2026-05-04',
          days: [{ date: '2026-05-11', markable: false, isFuture: true }],
          selectedDate: null,
        })}
        canMark={{ allowed: false, reason: 'no_day' }}
      />,
    )
    expect(screen.getByText(/Term 2 starts on/)).toBeInTheDocument()
    expect(screen.queryByText('Mark all present')).not.toBeInTheDocument()
  })
})

describe('MarkAttendanceView — on a phone', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = true })
  afterEach(() => { viewport.mobile = false })

  it('gives each learner a card with five buttons that carry a letter and the word', async () => {
    const hook = makeHook({ displayedRecords: { l1: { status: 'late' } } })
    render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    const cards = within(screen.getByRole('list', { name: 'Learners' })).getAllByRole('listitem')
    expect(cards).toHaveLength(3)
    const group = within(cards[1]).getByRole('group', { name: 'Attendance for Learner 2' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['PPresent', 'AAbsent', 'SSick', 'LLate', 'EExcused'])
    // The word on the card AND on the pressed button.
    expect(within(cards[0]).getAllByText('Late')).toHaveLength(2)
    expect(within(cards[1]).getByText('Not marked')).toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: 'Excused — Learner 2' }))
    expect(hook.setStatus).toHaveBeenCalledWith('l2', 'excused', {})
  })

  it('keeps search, filters and the date behind Find, so the learners come first', async () => {
    render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    expect(screen.queryByLabelText('Search learner')).not.toBeInTheDocument()
    const find = screen.getByRole('button', { name: 'Find' })
    expect(find).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(find)
    await userEvent.type(screen.getByLabelText('Search learner'), 'Learner 2')
    expect(screen.getByLabelText('Choose a date')).toBeInTheDocument()
    // A search in use is never folded away: the list would look short for no reason.
    await userEvent.click(find)
    expect(screen.getByLabelText('Search learner')).toHaveValue('Learner 2')
  })

  it('the save bar waits for the first change, so it never covers a learner', () => {
    const { rerender } = render(<MarkAttendanceView registerHook={makeHook()} canMark={CAN_MARK} />)
    expect(screen.queryByText('All changes saved')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo last' })).not.toBeInTheDocument()
    rerender(<MarkAttendanceView registerHook={makeHook({ saveState: 'saving', canUndo: true })} canMark={CAN_MARK} />)
    expect(screen.getByRole('button', { name: 'Undo last' })).toBeEnabled()
  })

  it('keeps the Saved and Undo bar above the site’s bottom bar, and leaves keyboard marking off', async () => {
    const hook = makeHook({ canUndo: true })
    const { container } = render(<MarkAttendanceView registerHook={hook} canMark={CAN_MARK} />)
    expect(container.querySelector('.reg-savebar')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Undo last' }))
    expect(hook.undoLast).toHaveBeenCalledTimes(1)
    await userEvent.keyboard('a')
    expect(hook.setStatus).not.toHaveBeenCalled()
  })
})
