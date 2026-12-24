import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ReportCardView from './ReportCardView'
import { buildReportCards } from '../utils/markSchedule'

const schedule = {
  header: { school: 'Kabulonga', grade: 'G5', title: 'Mid-term test', term: 'Term 2', year: 2026 },
  subjects: [{ key: 'm', label: 'Maths', max: 50 }],
  pupils: [{ sn: 1, name: 'Mary', marks: { m: 40 }, total: 40, position: 1 }, { sn: 2, name: 'John', marks: {} }],
}

describe('ReportCardView', () => {
  it('is headed like the Word file, not always the end of term', () => {
    render(<ReportCardView card={buildReportCards(schedule)[0]} header={schedule.header} />)
    expect(screen.getByText('MID-TERM TEST · TERM 2 REPORT — 2026')).toBeInTheDocument()
    expect(screen.getByText(/1 of 1/)).toBeInTheDocument()
  })

  it('says a learner with no marks was absent or not marked', () => {
    const { container } = render(<ReportCardView card={buildReportCards(schedule)[1]} header={schedule.header} />)
    expect(container).toHaveTextContent('MARKS: Absent or not marked')
    expect(container).not.toHaveTextContent('null')
    expect(container).toHaveTextContent('TOTAL–50–')
  })
})
