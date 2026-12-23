import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
import useGroupParam from './useGroupParam'

function Game() {
  const [n, toGroup] = useGroupParam()
  const navigate = useNavigate()
  return (
    <>
      <p>{n ? `group ${n}` : 'groups'}</p>
      <button onClick={() => toGroup(1)}>one</button>
      <button onClick={() => toGroup(2)}>two</button>
      <button onClick={() => toGroup(null)}>leave</button>
      <button onClick={() => navigate(-1)}>back</button>
    </>
  )
}
const open = (entries) => render(
  <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
    <Routes>
      <Route path="/doors" element={<p>doors</p>} />
      <Route path="/game" element={<Game />} />
    </Routes>
  </MemoryRouter>,
)
const press = (name) => fireEvent.click(screen.getByText(name))

describe('useGroupParam', () => {
  it('leaves one list behind, however many groups were played', async () => {
    open(['/doors', '/game'])
    press('one'); expect(screen.getByText('group 1')).toBeInTheDocument()
    press('two'); expect(screen.getByText('group 2')).toBeInTheDocument()
    press('leave'); expect(await screen.findByText('groups')).toBeInTheDocument()
    press('back')
    await waitFor(() => expect(screen.getByText('doors')).toBeInTheDocument())
  })

  it('puts the list in place of a group opened by its own address', async () => {
    open(['/doors', '/game?group=1'])
    press('leave'); expect(await screen.findByText('groups')).toBeInTheDocument()
    press('back')
    await waitFor(() => expect(screen.getByText('doors')).toBeInTheDocument())
  })
})
