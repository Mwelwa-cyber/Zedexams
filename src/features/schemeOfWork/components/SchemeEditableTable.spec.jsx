import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import SchemeEditableTable from './SchemeEditableTable'

const SCHEME = {
  header: { curriculum: 'cbc' },
  weeks: [1, 2, 3].map((week) => ({ week, topic: `Topic ${week}`, subtopic: '', specificCompetences: [], learningActivities: [], methods: [], tlAids: [] })),
}
function Table(props) {
  const [scheme, setScheme] = useState(SCHEME)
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
})
