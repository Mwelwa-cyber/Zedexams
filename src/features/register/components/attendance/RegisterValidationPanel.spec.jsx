/**
 * "Before you finalise" — what was checked, what is still to finish, where to
 * fix it, and a Finalise button that asks before it hands the register in.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import RegisterValidationPanel from './RegisterValidationPanel'
import { buildTermDays, resolveTermInfo } from '../../../../utils/attendanceCalendarResolver'

const TODAY = '2027-01-13' // Wednesday of week 1: three school days so far
const termInfo = resolveTermInfo({ term: 'Term 1', year: 2027 })

const COMPLETE = [
  { id: 'a', fullName: 'Bwalya Banda', admissionNumber: 'ADM-001', gender: 'F', status: 'active' },
  { id: 'b', fullName: 'Chanda Mulenga', admissionNumber: 'ADM-002', gender: 'M', status: 'active' },
]

function makeHook({ roster = COMPLETE, skip = [] } = {}) {
  const days = buildTermDays({ termInfo, todayIso: TODAY }).map((d) => {
    const records = {}
    if (d.markable && !skip.includes(d.date)) for (const l of roster) records[l.id] = { status: 'present' }
    return { ...d, records }
  })
  return {
    classId: 'class-1', roster, termInfo, daysWithRecords: days, todayIso: TODAY,
    pendingCount: 0, syncIssues: [],
  }
}

function renderPanel(hook, props = {}) {
  const onFinalise = vi.fn()
  render(
    <MemoryRouter>
      <RegisterValidationPanel registerHook={hook} stage="draft" canFinalise onFinalise={onFinalise} {...props} />
    </MemoryRouter>,
  )
  return { onFinalise }
}

describe('RegisterValidationPanel', () => {
  it('says what was checked when everything is in order', () => {
    renderPanel(makeHook())
    expect(screen.getByRole('heading', { name: 'Before you finalise' })).toBeInTheDocument()
    expect(screen.getByText('All 3 school days so far marked')).toBeInTheDocument()
    expect(screen.getByText('All 2 learners match the Class List')).toBeInTheDocument()
    expect(screen.getByText('Every learner has an admission number and gender')).toBeInTheDocument()
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument()
  })

  it('counts the days still to finish, and still lets the teacher finalise', () => {
    renderPanel(makeHook({ skip: ['2027-01-12'] }))
    expect(screen.getByText('1 of 3 school days not fully marked yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalise term register' })).toBeEnabled()
  })

  it('names a learner with details missing and links to the Class List to fix it', () => {
    const roster = [...COMPLETE, { id: 'c', fullName: 'Kondwani Tembo', admissionNumber: 'ADM-003', gender: null, status: 'active' }]
    renderPanel(makeHook({ roster }))
    expect(screen.getByText(/Kondwani Tembo has details missing\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fix in Class List' })).toHaveAttribute('href', '/teacher/register/class-1/class-list')
  })

  it('finds marks on a closed day, blocks on them, and can remove them', async () => {
    const hook = { ...makeHook(), setStatusOn: vi.fn() }
    const closed = hook.daysWithRecords.find((d) => !d.markable && !d.isFuture && d.date <= TODAY)
      || (() => { const d = hook.daysWithRecords[1]; d.markable = false; d.classification = 'school_closure'; return d })()
    closed.records = { a: { status: 'present' } }
    renderPanel(hook)
    expect(screen.getByText(/is not a teaching day but has 1 mark\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalise term register' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Remove these marks' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove marks' }))
    expect(hook.setStatusOn).toHaveBeenCalledTimes(1)
    expect(hook.setStatusOn).toHaveBeenCalledWith(closed.date, 'a', null)
  })

  it('asks before finalising, and "Not yet" changes nothing', async () => {
    const { onFinalise } = renderPanel(makeHook())
    await userEvent.click(screen.getByRole('button', { name: 'Finalise term register' }))
    expect(screen.getByText('Finalise the Term 1 register?')).toBeInTheDocument()
    expect(screen.getByText(/All 3 school days so far are marked\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(onFinalise).not.toHaveBeenCalled()
    expect(screen.queryByText('Finalise the Term 1 register?')).not.toBeInTheDocument()
  })

  it('finalises once the teacher confirms', async () => {
    const { onFinalise } = renderPanel(makeHook())
    await userEvent.click(screen.getByRole('button', { name: 'Finalise term register' }))
    await userEvent.click(screen.getByRole('button', { name: 'Finalise register' }))
    expect(onFinalise).toHaveBeenCalledTimes(1)
  })

  it('still blocks a register with changes that have not reached the server', () => {
    renderPanel({ ...makeHook(), pendingCount: 2 })
    expect(screen.getByText(/2 changes on this device have not synchronised yet\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalise term register' })).toBeDisabled()
  })
})
