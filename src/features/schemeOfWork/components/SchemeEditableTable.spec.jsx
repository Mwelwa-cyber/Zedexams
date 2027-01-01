import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import SchemeEditableTable from './SchemeEditableTable'

const SCHEME = {
  header: { curriculum: 'cbc' },
  weeks: [1, 2, 3].map((week) => ({ week, topic: `Topic ${week}`, subtopic: '', specificCompetences: [], learningActivities: [], methods: [], tlAids: [] })),
}
function Table({ start = SCHEME, ...props }) {
  const [scheme, setScheme] = useState(start)
  return <SchemeEditableTable scheme={scheme} onChange={setScheme} {...props} />
}
const openWeeks = () => screen.getAllByRole('button', { expanded: true }).map((b) => b.textContent)

describe('SchemeEditableTable', () => {
  it('opens on the week it is told, with the others folded to their topic', () => {
    render(<Table openWeek={2} />)
    expect(openWeeks()).toHaveLength(1)
    expect(screen.getByLabelText('TOPIC')).toHaveValue('Topic 2')
    expect(screen.getByRole('button', { name: /Week 3.*Topic 3/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens a folded week with one tap, and all of them at once', () => {
    render(<Table />)
    fireEvent.click(screen.getByRole('button', { name: /Week 3/ }))
    expect(screen.getAllByLabelText('TOPIC').map((t) => t.value)).toEqual(['Topic 1', 'Topic 3'])
    fireEvent.click(screen.getByRole('button', { name: 'Open all weeks' }))
    expect(screen.getAllByLabelText('TOPIC')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Close all weeks' }))
    expect(screen.queryByLabelText('TOPIC')).toBeNull()
  })

  it('opens a week that was just added, and names every box', () => {
    render(<Table />)
    fireEvent.click(screen.getByRole('button', { name: /Add week/ }))
    expect(screen.getByLabelText('TOPIC')).toHaveValue('')
    screen.getAllByRole('textbox').forEach((box) => expect(box).toHaveAccessibleName())
  })

  it('switches a finished OBC scheme between its two looks, and back', () => {
    const weeks = SCHEME.weeks.map((w) => ({ ...w, knowledge: [`k${w.week}`], skills: ['s'], values: ['v'] }))
    render(<Table start={{ header: { curriculum: 'obc' }, weeks }} />)
    expect(screen.getByRole('radio', { name: 'Standard' })).toBeChecked()
    expect(screen.queryByLabelText(/CONTENT/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'With Knowledge, Skills and Values' }))
    expect(screen.getByLabelText('CONTENT: KNOWLEDGE (one per line)')).toHaveValue('k1')
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Standard' }))
    expect(screen.queryByLabelText(/CONTENT/)).toBeNull()
  })

  it('says so when a scheme has nothing under Content, and names the empty weeks', () => {
    render(<Table start={{ ...SCHEME, header: { curriculum: 'obc', obcLayout: 'content' } }} />)
    expect(screen.getByRole('status')).toHaveTextContent('no Knowledge, Skills or Values yet')
    const box = screen.getByLabelText('CONTENT: KNOWLEDGE (one per line)')
    fireEvent.change(box, { target: { value: 'Gradient\nGradient point form' } })
    expect(box).toHaveValue('Gradient\nGradient point form')
    expect(screen.getByRole('status')).toHaveTextContent('in weeks 1, 2, 3.')
  })

  it('offers a CBC scheme no second look', () => {
    render(<Table start={{ ...SCHEME, header: { curriculum: 'cbc', obcLayout: 'content' } }} />)
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByLabelText(/CONTENT/)).toBeNull()
  })
})
