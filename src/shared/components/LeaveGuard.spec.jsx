import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import LeaveGuard from './LeaveGuard'

const App = ({ when }) => (
  <MemoryRouter initialEntries={['/edit']}>
    <Routes>
      <Route path="/edit" element={<><Link to="/list">Back to list</Link><LeaveGuard when={when} /></>} />
      <Route path="/list" element={<p>The list</p>} />
    </Routes>
  </MemoryRouter>
)

it('lets a page with nothing to lose go at once', () => {
  render(<App when={false} />)
  fireEvent.click(screen.getByText('Back to list'))
  expect(screen.getByText('The list')).toBeInTheDocument()
})

it('asks first, stays on "Stay here" and goes on "Leave"', () => {
  render(<App when />)
  fireEvent.click(screen.getByText('Back to list'))
  expect(screen.queryByText('The list')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  fireEvent.click(screen.getByText('Back to list'))
  fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
  expect(screen.getByText('The list')).toBeInTheDocument()
})
