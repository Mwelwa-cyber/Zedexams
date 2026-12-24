import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

const mock = vi.hoisted(() => ({}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../firebase/config', () => ({ default: {}, storage: {}, db: {} }))
vi.mock('../../../firebase/attestedStorage', () => ({ uploadBytes: vi.fn(async () => {}) }))
vi.mock('../../../utils/fileSignature', () => ({ assertFileSignature: vi.fn(async () => {}) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'a1' } }) }))
vi.mock('../lib/syllabusReplaceService', () => ({ getActiveVersionMeta: () => mock.meta() }))
vi.mock('firebase/storage', () => ({ ref: () => ({}) }))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}), httpsCallable: (_f, name) => (...args) => mock[name](...args),
}))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), orderBy: () => ({}), query: () => ({}), limit: () => ({}),
  onSnapshot: (_q, _o, next, fail) => { mock.next = next; mock.fail = fail; return () => {} },
}))

import CurriculumUploadPanel from './CurriculumUploadPanel'

const snap = (rows, fromCache = false) => ({ docs: rows.map(({ id, ...d }) => ({ id, data: () => d })), empty: !rows.length, metadata: { fromCache } })
const book = { id: 'b1', filename: 'Science notes.docx', grade: 'G7', subject: 'mathematics', documentType: 'module', chunkCount: 18, embeddedCount: 18 }
const open = async () => {
  await act(async () => { render(<MemoryRouter><ToastProvider><CurriculumUploadPanel /></ToastProvider></MemoryRouter>) })
}

beforeEach(() => {
  mock.meta = vi.fn(async () => ({ usePrivateCurriculum: true }))
  mock.uploadCurriculumModule = vi.fn(async () => ({ data: {} }))
  mock.deleteCurriculumUpload = vi.fn(async () => ({ data: {} }))
})

describe('CurriculumUploadPanel', () => {
  it('starts with no grade or subject, and cannot add until both are chosen', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Book file'), { target: { files: [new File(['x'], 'big notes.docx')] } })
    const add = screen.getByRole('button', { name: 'Add the book' })
    expect(screen.getByLabelText('Grade')).toHaveValue('')
    expect(add).toBeDisabled()
    expect(screen.getByText('Choose the grade and the subject first.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: 'G7' } })
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'mathematics' } })
    expect(add).toBeEnabled()
    await act(async () => { fireEvent.click(add) })
    expect(mock.uploadCurriculumModule).toHaveBeenCalledWith(expect.objectContaining({ grade: 'G7', subject: 'mathematics' }))
    expect(await screen.findByText(/big notes.docx is added to/)).toBeInTheDocument()
  })

  it('an empty answer from this device is not "No books yet"', async () => {
    await open()
    act(() => mock.next(snap([], true)))
    expect(screen.queryByText('No books yet.')).toBeNull()
    act(() => mock.next(snap([])))
    expect(screen.getByText('No books yet.')).toBeInTheDocument()
    act(() => mock.fail({ code: 'permission-denied', message: 'x' }))
    expect(screen.getByText('The books did not load')).toBeInTheDocument()
  })

  it('names the book before deleting it and says when it is gone', async () => {
    await open()
    act(() => mock.next(snap([book])))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('Delete Science notes.docx?')
    await act(async () => { fireEvent.click(within(ask).getByRole('button', { name: 'Delete the book' })) })
    expect(mock.deleteCurriculumUpload).toHaveBeenCalledWith({ id: 'b1' })
    expect(await screen.findByText('Science notes.docx is deleted.')).toBeInTheDocument()
  })

  it('says when a new national syllabus has switched the books off', async () => {
    mock.meta = vi.fn(async () => ({ usePrivateCurriculum: false }))
    await open()
    expect(await screen.findByText(/not reading these books now/)).toBeInTheDocument()
  })
})
