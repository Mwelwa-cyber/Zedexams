/**
 * Term Summary by week — the back page of the paper register: every learner's
 * details, one column per week of the term with the days they came, the term
 * total and rate, and the class row. On a phone the names stay pinned and the
 * rate sits next to them.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import TermWeekSummary from './TermWeekSummary'
import { buildTermDays, resolveTermInfo } from '../../../../utils/attendanceCalendarResolver'
import { resolveAttendancePolicy } from '../../../../utils/attendanceConstants'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('../../../../shared/hooks/useIsMobile', () => ({ default: () => viewport.mobile }))

// Term 1, 2027, seen on the Friday of week 2 with both weeks marked.
const TODAY = '2027-01-22'
const termInfo = resolveTermInfo({ term: 'Term 1', year: 2027 })

const ROSTER = [
  { id: 'a', order: 1, fullName: 'Bwalya Banda', admissionNumber: 'ADM-001', gender: 'F' },
  { id: 'b', order: 2, fullName: 'Chanda Mulenga', admissionNumber: 'ADM-002', gender: 'M' },
  { id: 'c', order: 3, fullName: 'Thandiwe Daka', admissionNumber: null, gender: null },
  { id: 'd', order: 4, fullName: 'Mutale Phiri', admissionNumber: 'ADM-004', gender: 'M', joinedClassOn: '2027-01-18' },
]

function makeHook({ roster = ROSTER, marked = true } = {}) {
  const days = buildTermDays({ termInfo, todayIso: TODAY }).map((d) => ({ ...d, records: {} }))
  if (marked) {
    for (const d of days.filter((x) => x.markable)) {
      d.records.a = { status: 'present' }
      d.records.b = { status: d.date === '2027-01-19' ? 'absent' : 'present' }
      d.records.c = { status: ['2027-01-19', '2027-01-20', '2027-01-21'].includes(d.date) ? 'absent' : 'present' }
      if (d.date >= '2027-01-18') d.records.d = { status: 'present' }
    }
  }
  return { roster, termInfo, daysWithRecords: days, todayIso: TODAY }
}

const renderSummary = (hook = makeHook()) => render(
  <TermWeekSummary registerHook={hook} policy={resolveAttendancePolicy()} />,
)
const rowFor = (name) => screen.getByRole('rowheader', { name }).closest('tr')
const cellsOf = (row) => [...row.querySelectorAll('td')].map((td) => td.textContent)

afterEach(() => { viewport.mobile = false })

describe('TermWeekSummary', () => {
  it('names the term, its dates, its weeks and its school days', () => {
    renderSummary()
    expect(screen.getByText('Term 1 2027')).toBeInTheDocument()
    expect(screen.getByText('11 January to 9 April 2027')).toBeInTheDocument()
    expect(screen.getByText('13 weeks')).toBeInTheDocument()
    expect(screen.getByText('61 school days')).toBeInTheDocument()
  })

  it('has a column for every week, headed by its number and the date it starts', () => {
    renderSummary()
    const heads = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(heads.slice(0, 4)).toEqual(['No.', 'Learner', 'Adm. no.', 'Gender'])
    expect(heads.slice(4, 17)).toEqual([
      'Wk 111 Jan', 'Wk 218 Jan', 'Wk 325 Jan', 'Wk 41 Feb', 'Wk 58 Feb', 'Wk 615 Feb', 'Wk 722 Feb',
      'Wk 81 Mar', 'Wk 98 Mar', 'Wk 1015 Mar', 'Wk 1122 Mar', 'Wk 1229 Mar', 'Wk 135 Apr',
    ])
    expect(heads.slice(17)).toEqual(['Present', 'Rate'])
  })

  it('shows each learner’s details and the days they came each week', () => {
    renderSummary()
    const bwalya = cellsOf(rowFor('Bwalya Banda'))
    expect(bwalya.slice(0, 3)).toEqual(['1', 'ADM-001', 'Girl'])
    expect(bwalya.slice(3, 6)).toEqual(['5/5', '5/5', '–']) // week 3 has not started
    expect(bwalya.slice(-2)).toEqual(['10/10', '100.0%'])

    const thandiwe = rowFor('Thandiwe Daka')
    expect(cellsOf(thandiwe).slice(0, 3)).toEqual(['3', '—', '—'])
    expect(cellsOf(thandiwe).slice(-2)).toEqual(['7/10', '70.0%'])
    // A week the learner mostly missed is picked out.
    expect(within(thandiwe).getByText('2/5').className).toContain('bg-red-100')
    expect(within(rowFor('Chanda Mulenga')).getByText('4/5').className).not.toContain('bg-red-100')
  })

  it('shows N/A, not absences, for the week before a learner joined', () => {
    renderSummary()
    const mutale = cellsOf(rowFor('Mutale Phiri'))
    expect(mutale.slice(3, 5)).toEqual(['N/A', '5/5'])
    expect(mutale.slice(-2)).toEqual(['5/5', '100.0%'])
  })

  it('gives the class row: how much of the class came each week and overall', () => {
    renderSummary()
    const klass = cellsOf(rowFor('Class'))
    expect(klass.slice(3, 6)).toEqual(['100%', '80%', '–']) // 15/15, then 16/20
    expect(klass.slice(-2)).toEqual(['31/35', '88.6%'])
  })

  it('answers the four questions above the table', () => {
    renderSummary()
    const card = (label) => screen.getByText(label).closest('div')
    expect(card('Class attendance')).toHaveTextContent('88.6%')
    expect(card('Class attendance')).toHaveTextContent('so far this term')
    expect(card('Days marked')).toHaveTextContent('10 of 61')
    expect(card('Days marked')).toHaveTextContent('51 school days still to come')
    expect(card('Below 80%')).toHaveTextContent('1 learner')
    expect(card('Below 80%')).toHaveTextContent('Thandiwe Daka, 70.0%')
    expect(card('Lowest week')).toHaveTextContent('Week 2')
    expect(card('Lowest week')).toHaveTextContent('80% of the class came')
  })

  it('says "for the whole term" only when every day is marked, once the term is over', () => {
    const card = () => screen.getByText('Class attendance').closest('div')
    const over = (marked) => {
      const days = buildTermDays({ termInfo, todayIso: '2027-04-20' })
        .map((d, i) => ({ ...d, records: marked(i) ? { a: { status: 'present' } } : {} }))
      return { roster: ROSTER.slice(0, 1), termInfo, daysWithRecords: days, todayIso: '2027-04-20' }
    }
    const { unmount } = renderSummary(over((i) => i < 10))
    expect(card()).toHaveTextContent('of the days marked')
    unmount()
    renderSummary(over(() => true))
    expect(card()).toHaveTextContent('for the whole term')
  })

  it('says which weeks are short, so 4/4 is not read as a missed day', () => {
    renderSummary()
    expect(screen.getByText(/Shorter weeks: Week 9 \(3 days\), Week 11 \(4 days\), Week 12 \(4 days\)\./)).toBeInTheDocument()
  })

  it('stays quiet before anything is marked: dashes, not zeros', () => {
    renderSummary(makeHook({ marked: false }))
    const card = (label) => screen.getByText(label).closest('div')
    expect(card('Class attendance')).toHaveTextContent('—')
    expect(card('Lowest week')).toHaveTextContent('no week marked yet')
    expect(card('Days marked')).toHaveTextContent('0 of 61')
    expect(card('Days marked')).toHaveTextContent('10 days so far not fully marked')
    expect(card('Below 80%')).toHaveTextContent('0 learners')
    // A week nobody marked is a dot — unmarked is not absent — and no rate is shown.
    const bwalya = cellsOf(rowFor('Bwalya Banda'))
    expect(bwalya.slice(3, 6)).toEqual(['·', '·', '–'])
    expect(bwalya.slice(-2)).toEqual(['—', '—'])
    expect(cellsOf(rowFor('Class')).slice(3, 5)).toEqual(['–', '–'])
  })

  it('says so when the class has no learners yet', () => {
    renderSummary(makeHook({ roster: [] }))
    expect(screen.getByText('No learners on this register yet.')).toBeInTheDocument()
    expect(screen.queryByTestId('term-week-table')).toBeNull()
  })

  it('on a phone: names pinned and shortened, the rate beside them, weeks to the right', () => {
    viewport.mobile = true
    renderSummary()
    const heads = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(heads.slice(0, 3)).toEqual(['Learner', 'Rate', 'Wk 111 Jan'])
    expect(heads).not.toContain('Adm. no.')
    const name = screen.getByRole('rowheader', { name: 'Bwalya B.' })
    expect(name.className).toContain('sticky')
    expect(name.className).toContain('left-0')
    expect(cellsOf(name.closest('tr')).slice(0, 3)).toEqual(['100.0%', '5/5', '5/5'])
    expect(screen.getByText(/Swipe the table to see every week\. Names stay in place\./)).toBeInTheDocument()
  })
})
