/**
 * Register Grid behaviour: the term laid out by week (Week 1 … Week 13, each
 * Monday to Friday with the day's name and date), three weeks on screen on a
 * computer and one on a phone, earlier weeks reachable, holidays keeping their
 * box, sticky headers and learner column, and click-to-cycle marking — at
 * realistic scale (60 learners).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import AttendanceGridView from './AttendanceGridView'
import { buildTermDays, markableDays, resolveTermInfo } from '../../../../utils/attendanceCalendarResolver'
import { resolveAttendancePolicy } from '../../../../utils/attendanceConstants'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

// Term 1, 2027: Mon 11 Jan → Fri 9 Apr, thirteen weeks. "Today" is the
// Wednesday of week 5, so weeks 3, 4 and 5 open on a computer.
const TODAY = '2027-02-10'
const termInfo = resolveTermInfo({ term: 'Term 1', year: 2027 })
const days = buildTermDays({ termInfo, todayIso: TODAY })

function makeHook(overrides = {}) {
  const roster = Array.from({ length: 60 }, (_, i) => ({
    id: `L${i + 1}`,
    fullName: `Learner ${i + 1}`,
    learnerNumber: `ADM-${i + 1}`,
    order: i + 1,
    status: 'active',
  }))
  return {
    roster,
    termInfo,
    daysWithRecords: days.map((d) => ({ ...d, records: {} })),
    todayIso: TODAY,
    setStatusOn: vi.fn(),
    ...overrides,
  }
}

function renderGrid(hook = makeHook(), props = {}) {
  return render(<AttendanceGridView registerHook={hook} canEdit policy={resolveAttendancePolicy()} {...props} />)
}

const weekHeadings = () => screen.getAllByRole('columnheader').map((th) => th.textContent).filter((t) => /^Week \d+/.test(t))
const pressedWeeks = () => within(screen.getAllByRole('group', { name: 'Choose a week' })[0])
  .getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)

afterEach(() => { viewport.mobile = false })

describe('AttendanceGridView — the term by week', () => {
  it('offers every week of the term, and opens on the three that end with this week', () => {
    renderGrid()
    const strip = within(screen.getAllByRole('group', { name: 'Choose a week' })[0])
    expect(strip.getAllByRole('button').map((b) => b.textContent)).toEqual(
      Array.from({ length: 13 }, (_, i) => `Wk ${i + 1}`),
    )
    expect(pressedWeeks()).toEqual(['Wk 3', 'Wk 4', 'Wk 5'])
    expect(weekHeadings()).toEqual([
      'Week 3 · 25 Jan to 29 Jan', 'Week 4 · 1 Feb to 5 Feb', 'Week 5 · 8 Feb to 12 Feb',
    ])
  })

  it('heads every day with its name and date, Monday to Friday', () => {
    renderGrid()
    const dayHeads = screen.getAllByRole('columnheader').map((th) => th.textContent)
    for (const label of ['Mon 25', 'Tue 26', 'Wed 27', 'Thu 28', 'Fri 29', 'Mon 8', 'Fri 12']) {
      expect(dayHeads).toContain(label)
    }
    // Three weeks × five days, and nothing else, is mounted per learner.
    const firstRow = screen.getByText('Learner 1').closest('tr')
    expect(firstRow.querySelectorAll('button[data-cell]').length).toBe(15)
  })

  it('opens an earlier week from the strip, and steps a week at a time with the arrows', () => {
    renderGrid()
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 1' })[0])
    expect(pressedWeeks()).toEqual(['Wk 1', 'Wk 2', 'Wk 3'])
    expect(screen.getByRole('button', { name: 'Earlier weeks' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Later weeks' }))
    expect(pressedWeeks()).toEqual(['Wk 2', 'Wk 3', 'Wk 4'])
    // The last week can be chosen without running off the end of the term.
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 13' })[0])
    expect(pressedWeeks()).toEqual(['Wk 11', 'Wk 12', 'Wk 13'])
    expect(screen.getByRole('button', { name: 'Later weeks' })).toBeDisabled()
  })

  it('keeps a public holiday in its place as an H, not as a missing day', () => {
    renderGrid()
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 9' })[0])
    // Monday 8 March 2027 is Women's Day.
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toContain('Mon 8')
    const holiday = screen.getByLabelText("Learner 1, Mon 8 Mar: public holiday (Women's Day)")
    expect(holiday).toHaveTextContent('H')
    expect(holiday.tagName).toBe('SPAN') // nothing to press
    const legend = within(screen.getByTestId('attendance-grid-legend'))
    expect(legend.getByText('Public holiday')).toBeInTheDocument()
  })

  it('shows N/A for a learner on days before they joined the class', () => {
    const hook = makeHook()
    hook.roster[1] = { ...hook.roster[1], joinedClassOn: '2027-02-08' }
    renderGrid(hook)
    expect(screen.getByLabelText('Learner 2, Fri 5 Feb: not in the class on this day')).toHaveTextContent('N/A')
    expect(document.querySelector('button[data-cell="L2|2027-02-08"]')).not.toBeNull()
  })

  it('tells the paper preview which month the weeks on screen belong to', () => {
    const onMonthChange = vi.fn()
    renderGrid(makeHook(), { onMonthChange })
    expect(onMonthChange).toHaveBeenLastCalledWith('2027-02')
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 1' })[0])
    expect(onMonthChange).toHaveBeenLastCalledWith('2027-01')
  })
})

describe('AttendanceGridView — layout', () => {
  it('renders a full 60-learner roster with sticky headers and a pinned learner column', () => {
    const { container } = renderGrid()
    expect(screen.getByText('Learner 1')).toBeInTheDocument()
    expect(screen.getByText('Learner 60')).toBeInTheDocument()

    // Vertical scrolling happens inside the container so sticky top works.
    expect(container.querySelector('.overflow-auto')).not.toBeNull()

    // Week and day headers pin vertically, and their intersection with the
    // learner column sits on the top layer with an opaque background.
    for (const th of container.querySelectorAll('thead th')) {
      expect(th.className).toContain('sticky')
      // The day-name row sits under the week row at its MEASURED height (a CSS
      // variable), not a fixed offset: with large text the week row grows and
      // a fixed offset hid it.
      expect(/top-0|top-\[var\(--reg-head-top,2\.25rem\)\]/.test(th.className)).toBe(true)
      expect(th.className).toContain('theme-card') // opaque, nothing shows through
    }
    expect(container.querySelector('thead th.left-0').className).toContain('z-40')
    for (const th of container.querySelectorAll('tbody th[scope="row"]')) {
      expect(th.className).toContain('sticky')
      expect(th.className).toContain('left-0')
      expect(th.className).toContain('theme-card')
    }
  })

  it('with no records: Present and Rate show —, never a figure that reads as absent', () => {
    const { container } = renderGrid()
    const rows = container.querySelectorAll('tbody tr')
    expect(rows.length).toBe(60)
    for (const row of rows) {
      const cells = [...row.querySelectorAll('td')]
      const presentCell = cells[cells.length - 2]
      const rateCell = cells[cells.length - 1]
      expect(presentCell.textContent).toBe('—')
      expect(rateCell.textContent).toBe('—')
      expect(rateCell.getAttribute('title')).toBe('Calculates as you mark')
    }
  })

  it('counts Present out of the school days so far — weekends, holidays and future days never inflate it', () => {
    const hook = makeHook()
    const soFar = markableDays(days)
    // Learner 1 came every day but one.
    hook.daysWithRecords = days.map((d) => ({
      ...d,
      records: d.markable ? { L1: { status: d.date === '2027-01-20' ? 'absent' : 'present' } } : {},
    }))
    const { container } = renderGrid(hook)
    const cells = [...container.querySelector('tbody tr').querySelectorAll('td')]
    expect(cells[cells.length - 2].textContent).toBe(`${soFar.length - 1} of ${soFar.length}`)
    expect(cells[cells.length - 1].textContent).toMatch(/^9\d\.\d%$/)
    // The class row counts who came on each day that has been taught.
    expect(within(screen.getByText('Class present').closest('tr')).getAllByText('1').length).toBeGreaterThan(0)
  })

  it('keeps the totals for each mark one press away', () => {
    renderGrid()
    expect(screen.queryByText('Totals by mark')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show totals by mark' }))
    expect(screen.getByText('Totals by mark')).toBeInTheDocument()
    const row = screen.getByText('Learner 1').closest('tr')
    // 15 day boxes + Present + Rate + P A S L E.
    expect(row.querySelectorAll('td').length).toBe(15 + 2 + 5)
  })

  it('renders the key in the mark colours, with all six marks', () => {
    renderGrid()
    const legend = within(screen.getByTestId('attendance-grid-legend'))
    for (const label of ['Present', 'Absent', 'Sick', 'Late', 'Excused', 'Not applicable']) {
      expect(legend.getByText(label)).toBeInTheDocument()
    }
    // Squares carry the same classes as the boxes so the key matches the grid:
    // a soft wash for most marks, a solid fill for Absent and Sick.
    expect(legend.getByText('P').className).toContain('bg-green-100')
    expect(legend.getByText('A').className).toContain('bg-red-600')
    expect(legend.getByText('–').className).toContain('bg-gray-100')
    // The rate counts marked days only, so the key says how many are not marked.
    expect(legend.getByText(/school days? not marked.*Percentages count marked days only\./)).toBeInTheDocument()
  })
})

describe('AttendanceGridView — marking', () => {
  it('clicking a markable box cycles the status via setStatusOn', () => {
    const hook = makeHook()
    renderGrid(hook)
    fireEvent.click(document.querySelector(`button[data-cell="L1|${TODAY}"]`))
    expect(hook.setStatusOn).toHaveBeenCalledWith(TODAY, 'L1', 'present')
  })

  it('paints a marked box with its letter and colour, and cycles on from it', () => {
    const hook = makeHook()
    hook.daysWithRecords = days.map((d) => ({ ...d, records: d.date === TODAY ? { L1: { status: 'absent' } } : {} }))
    renderGrid(hook)
    const box = document.querySelector(`button[data-cell="L1|${TODAY}"]`)
    expect(box).toHaveTextContent('A')
    expect(box.className).toContain('bg-red-600')
    expect(box).toHaveAccessibleName('Learner 1, Wed 10 Feb: Absent')
    fireEvent.click(box)
    expect(hook.setStatusOn).toHaveBeenCalledWith(TODAY, 'L1', 'sick')
  })

  it('an earlier week can be corrected', () => {
    const hook = makeHook()
    renderGrid(hook)
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 1' })[0])
    fireEvent.click(document.querySelector('button[data-cell="L3|2027-01-12"]'))
    expect(hook.setStatusOn).toHaveBeenCalledWith('2027-01-12', 'L3', 'present')
  })

  it('a day that has not come yet cannot be marked', () => {
    const hook = makeHook()
    renderGrid(hook)
    const future = document.querySelector('button[data-cell="L1|2027-02-12"]')
    expect(future).toBeDisabled()
    fireEvent.click(future)
    expect(hook.setStatusOn).not.toHaveBeenCalled()
  })

  it('locked registers make boxes read-only', () => {
    const hook = makeHook()
    render(<AttendanceGridView registerHook={hook} canEdit={false} policy={resolveAttendancePolicy()} />)
    fireEvent.click(document.querySelector(`button[data-cell="L1|${TODAY}"]`))
    expect(hook.setStatusOn).not.toHaveBeenCalled()
  })

  it('arrow keys move between the school days on screen', () => {
    renderGrid()
    const first = document.querySelector('button[data-cell="L1|2027-01-25"]')
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(document.querySelector('button[data-cell="L1|2027-01-26"]'))
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(document.querySelector('button[data-cell="L2|2027-01-26"]'))
  })
})

describe('AttendanceGridView — on a phone', () => {
  it('shows one week at a time, named between the arrows, with the week strip to jump', () => {
    viewport.mobile = true
    renderGrid()
    expect(screen.getByText('Week 5 of 13')).toBeInTheDocument()
    expect(screen.getByText('8 Feb to 12 Feb 2027')).toBeInTheDocument()
    expect(weekHeadings()).toEqual(['Week 5 · 8 Feb to 12 Feb'])
    const firstRow = screen.getByText('Learner 1').closest('tr')
    expect(firstRow.querySelectorAll('button[data-cell]').length).toBe(5)
    // The week and nothing else: totals join it only on request.
    expect(firstRow.querySelectorAll('td').length).toBe(5)

    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(screen.getByText('Week 4 of 13')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Wk 1' })[0])
    expect(screen.getByText('Week 1 of 13')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled()
  })
})

describe('AttendanceGridView — input-aware helper text', () => {
  afterEach(() => { delete window.matchMedia })

  it('shows tap wording on coarse-pointer (touch) devices', () => {
    window.matchMedia = vi.fn((query) => ({ matches: query === '(pointer: coarse)' }))
    renderGrid()
    expect(screen.getByText('Tap a box to change it: P → A → S → L → E → –')).toBeInTheDocument()
    expect(screen.queryByText(/arrow keys to move/)).toBeNull()
  })

  it('shows click + arrow-key wording on fine-pointer devices', () => {
    window.matchMedia = vi.fn(() => ({ matches: false }))
    renderGrid()
    expect(
      screen.getByText('Click a box to change it: P → A → S → L → E → – · arrow keys to move'),
    ).toBeInTheDocument()
  })
})
