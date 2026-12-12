import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CLASS_REGISTER_GRADES } from '../../../shared/schemas/classRegister'
import { registerDraftKey } from '../lib/registerDraftCore'
import ClassRegisterEditor from './ClassRegisterEditor'

// A refresh used to empty the New Class form. These drive the REAL editor: the
// draft comes back, the last keystroke survives an immediate page-leave, the
// Autosave switch is honoured, and an existing class never drafts.

let mockParams = {}
vi.mock('react-router-dom', () => ({
  useParams: () => mockParams,
  useNavigate: () => vi.fn(),
}))
vi.mock('../../../utils/classRegister', () => ({
  getRegister: vi.fn(() => Promise.resolve(null)),
  createRegister: vi.fn(),
  updateRegister: vi.fn(),
}))
vi.mock('../../../utils/schoolProfileService', () => ({ getSchoolProfile: vi.fn(() => Promise.resolve(null)) }))
let mockProfile = { displayName: 'Mahenga Mwelwa' }
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: mockProfile }),
}))
vi.mock('../../../shared/components/Toast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const KEY = registerDraftKey('teacher-1')
const GRADE = CLASS_REGISTER_GRADES[0]
const seed = (over = {}) => localStorage.setItem(KEY, JSON.stringify({
  form: { className: 'Grade 4A', curriculum: 'cbc', grade: GRADE, stream: 'A', year: 2026, classTeacherName: 'Ms Banda', school: 'Chilanga Primary', status: 'active' },
  nameIsAuto: false,
  savedAt: Date.now() - 1000,
  ...over,
}))
const nameInput = () => screen.getByLabelText(/^Class name$/i)

beforeEach(() => {
  localStorage.clear()
  mockParams = {}
  mockProfile = { displayName: 'Mahenga Mwelwa' }
})

describe('ClassRegisterEditor — a new class survives a refresh', () => {
  it('restores the unsaved class', async () => {
    seed()
    render(<ClassRegisterEditor />)
    await waitFor(() => expect(nameInput().value).toBe('Grade 4A'))
    expect(screen.getByLabelText(/^Grade \/ Form$/i).value).toBe(GRADE)
  })

  it('opens empty when there is no draft', () => {
    render(<ClassRegisterEditor />)
    expect(nameInput().value).toBe('')
  })

  it('restores nothing when Autosave drafts is switched off', () => {
    mockProfile = { displayName: 'x', teacherPreferences: { advanced: { autosave: false } } }
    seed()
    render(<ClassRegisterEditor />)
    expect(nameInput().value).toBe('')
  })

  it('never restores another account’s draft', () => {
    localStorage.setItem(registerDraftKey('someone-else'), JSON.stringify({
      form: { className: 'Not yours', grade: GRADE }, nameIsAuto: false, savedAt: Date.now(),
    }))
    render(<ClassRegisterEditor />)
    expect(nameInput().value).toBe('')
  })

  it('writes what was typed an instant before the page is left', () => {
    render(<ClassRegisterEditor />)
    fireEvent.change(nameInput(), { target: { value: 'Grade 6 Blue' } })
    expect(localStorage.getItem(KEY)).toBeNull() // debounce has not fired
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)).form.className).toBe('Grade 6 Blue')
  })

  it('files nothing for a form nobody touched (seeding is not work)', () => {
    const { unmount } = render(<ClassRegisterEditor />)
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('writes nothing when the switch is off', () => {
    mockProfile = { displayName: 'x', teacherPreferences: { advanced: { autosave: false } } }
    render(<ClassRegisterEditor />)
    fireEvent.change(nameInput(), { target: { value: 'Grade 6 Blue' } })
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('never drafts while editing an existing class', async () => {
    mockParams = { classId: 'c1' }
    const { getRegister } = await import('../../../utils/classRegister')
    getRegister.mockResolvedValueOnce({ id: 'c1', className: 'Grade 5 Red', grade: GRADE, stream: 'Red', year: 2026, curriculum: 'cbc', school: 'S', classTeacherName: 'T', status: 'active' })
    render(<ClassRegisterEditor />)
    await waitFor(() => expect(nameInput().value).toBe('Grade 5 Red'))
    fireEvent.change(nameInput(), { target: { value: 'Edited' } })
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
