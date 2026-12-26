import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CaptureClassListFlow from './CaptureClassListFlow'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

const api = vi.hoisted(() => ({
  preparePageImage: vi.fn(), pdfToPageImages: vi.fn(), extractClassListPages: vi.fn(),
}))
let ids = 0
vi.mock('../services/classListCapture', () => ({
  ACCEPTED_CAPTURE_TYPES: 'image/*,application/pdf', nextPageId: () => `p${ids += 1}`, ...api,
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))

const image = (n = 1) => ({ previewUrl: `blob:${n}`, dataUrl: `data:${n}`, digest: `d${n}`, width: 1, height: 1, blob: new Blob([`${n}`]) })
const page = (n, over = {}) => ({ id: `s${n}`, position: n, previewUrl: `blob:${n}`, dataUrl: `data:${n}`, status: 'captured', rows: [], ...over })
const read = (p) => ({ ...p, status: 'extracted', rows: [{ fullName: `Learner ${p.position}`, admissionNumber: `A${p.position}` }] })
const lost = (p) => ({ ...p, status: 'failed', rows: [], readError: { kind: 'connection', message: 'Check your connection and try again.' } })

function show(props) {
  const onExtracted = vi.fn()
  const onCancel = vi.fn()
  const view = render(<CaptureClassListFlow className="4A" onCancel={onCancel} onExtracted={onExtracted} {...props} />)
  return { ...view, onExtracted, onCancel }
}

beforeEach(() => {
  vi.clearAllMocks()
  URL.revokeObjectURL = vi.fn()
  api.preparePageImage.mockImplementation(async () => image())
})

describe('CaptureClassListFlow', () => {
  it('reports a dropped connection as one, and Try again sends the same pages', async () => {
    api.extractClassListPages.mockImplementationOnce(async (pages) => pages.map(lost))
    const { onExtracted } = show({ initialPages: [page(1)] })
    await userEvent.click(screen.getByRole('button', { name: 'Finish scanning' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection')
    api.extractClassListPages.mockImplementationOnce(async (pages) => pages.map(read))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(onExtracted).toHaveBeenCalled())
  })

  it('does not read a page twice', async () => {
    api.extractClassListPages.mockImplementation(async (pages) => pages.map(read))
    const { onExtracted } = show({ initialPages: [read(page(1)), page(2)] })
    await userEvent.click(screen.getByRole('button', { name: 'Finish scanning' }))
    await waitFor(() => expect(onExtracted).toHaveBeenCalled())
    expect(api.extractClassListPages.mock.calls[0][0].map((p) => p.position)).toEqual([2])
    expect(onExtracted.mock.calls[0][0].rows).toHaveLength(2)
  })

  it('does not hand anything over after it has been closed', async () => {
    let finish
    api.extractClassListPages.mockImplementation((pages) => new Promise((r) => { finish = () => r(pages.map(read)) }))
    const { onExtracted, unmount } = show({ initialPages: [page(1)] })
    await userEvent.click(screen.getByRole('button', { name: 'Finish scanning' }))
    unmount()
    await act(async () => finish())
    expect(onExtracted).not.toHaveBeenCalled()
  })

  it('keeps the good photos when one will not open, and names that one', async () => {
    const { container } = show()
    api.preparePageImage.mockImplementation(async (f) => { if (f.name === 'bad.heic') throw new Error('x'); return image(2) })
    const file = (name) => new File(['x'], name, { type: 'image/jpeg' })
    fireEvent.change(container.querySelectorAll('input[type="file"]')[1], {
      target: { files: [file('one.jpg'), file('bad.heic'), file('two.jpg')] },
    })
    expect(await screen.findByText('2 pages captured')).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('bad.heic'))
  })

  it('starts with a file picked in the Import dialog, and rotates a PDF page from its picture', async () => {
    const rendered = image(3)
    api.pdfToPageImages.mockResolvedValue({ images: [rendered], totalPages: 1, truncated: false })
    show({ initialFiles: [new File(['x'], 'list.pdf', { type: '' })] })
    await userEvent.click(await screen.findByRole('button', { name: 'Rotate page 1' }))
    expect(api.preparePageImage).toHaveBeenCalledWith(rendered.blob, { rotation: 90, enhance: false })
  })

  it("the phone's Back closes the page view first, then asks before losing the pages", async () => {
    const { onCancel } = show({ initialPages: [page(1)] })
    const back = () => act(() => { expect(handleBackPress()).toBe(true) })
    await userEvent.click(screen.getByRole('button', { name: /^(view|open|look at) page 1/i }))
    expect(screen.getByRole('dialog', { name: 'Page 1' })).toBeInTheDocument()
    back()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Page 1' })).toBeNull())
    back()
    expect(onCancel).not.toHaveBeenCalled()
    await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
