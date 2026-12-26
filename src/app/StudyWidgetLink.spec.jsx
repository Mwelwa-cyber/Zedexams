/** The page a widget tap asks for is opened, even while the start screen moves on. */
import { beforeEach, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'

const h = vi.hoisted(() => ({ answer: null, taken: 0 }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' }, loading: false, authReady: true }) }))
vi.mock('../utils/quizWidgetBridge', () => ({ clearQuizWidget: vi.fn() }))
vi.mock('../utils/runtime', () => ({
  isNativePlatform: () => true,
  nativePlugin: () => ({
    takeLaunchRoute: () => { h.taken += 1; return new Promise((resolve) => { h.answer = (route) => resolve({ route }) }) },
    addListener: async () => ({ remove() {} }),
  }),
}))
import StudyWidgetLink from './StudyWidgetLink'
import OutsideTapOpener from './OutsideTapOpener'

let go
function Where() {
  const { pathname, search } = useLocation()
  go = useNavigate()
  return <p data-testid="at">{pathname}{search}</p>
}
beforeEach(() => {
  h.taken = 0
  render(<MemoryRouter initialEntries={['/']}><StudyWidgetLink /><OutsideTapOpener /><Where /></MemoryRouter>)
})

it('keeps the page although the start screen went Home while the phone was answering', async () => {
  act(() => go('/dashboard', { replace: true }))
  await act(async () => h.answer('/study-topic?subject=mathematics&topic=sets'))
  await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent('/study-topic?subject=mathematics&topic=sets'))
  expect(h.taken).toBe(1)
})

it('opens Home for anything that is not a page of the app', async () => {
  await act(async () => h.answer('//example.com'))
  await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent('/dashboard'))
})
