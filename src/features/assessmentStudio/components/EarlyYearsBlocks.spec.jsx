import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BlockPickerSlide } from './AssessmentSlideOvers.jsx'
import { OralItemControl } from './AssessmentQuestionBlock.jsx'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {}, app: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => vi.fn() }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), doc: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(),
  addDoc: vi.fn(), setDoc: vi.fn(), updateDoc: vi.fn(), deleteDoc: vi.fn(),
  query: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
  serverTimestamp: vi.fn(), writeBatch: vi.fn(), onSnapshot: vi.fn(),
}))

describe('Block picker — early years', () => {
  it('leads with the early-years activities on an early-years paper', () => {
    const onPick = vi.fn()
    const { container } = render(<BlockPickerSlide open onClose={() => {}} onPick={onPick} earlyYears />)
    const firstCat = container.querySelector('.sv-block-cat')
    expect(firstCat.textContent).toMatch(/Early years/)
    fireEvent.click(screen.getByText('Picture sum'))
    expect(onPick).toHaveBeenCalledWith('early_picture_sum')
  })

  it('still offers them, further down, on any other paper', () => {
    const { container } = render(<BlockPickerSlide open onClose={() => {}} onPick={() => {}} />)
    const cats = [...container.querySelectorAll('.sv-block-cat')].map((c) => c.textContent)
    expect(cats[0]).toBe('Structure')
    expect(cats.some((c) => /Early years/.test(c))).toBe(true)
  })
})

describe('OralItemControl', () => {
  it('switches a question to oral and records what the teacher says', () => {
    const onUpdate = vi.fn()
    render(<OralItemControl question={{ localId: 'q1', oral: false, teacherScript: '' }} onUpdate={onUpdate} />)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onUpdate).toHaveBeenCalledWith('oral', true)
    fireEvent.change(screen.getByLabelText(/What the teacher says/), { target: { value: 'Show me your pencil.' } })
    expect(onUpdate).toHaveBeenCalledWith('teacherScript', 'Show me your pencil.')
  })
})
