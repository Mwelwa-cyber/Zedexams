/** Tick on the paper: marks placed by hand are never thrown away without asking. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))
vi.mock('../lib/paperFigureAttach', () => ({
  openPaperPages: async () => ({ numPages: 3, sourcePath: () => 'p.pdf', render: async () => new Blob(['x']) }),
}))
const append = vi.hoisted(() => vi.fn())
vi.mock('../services/tickPageService', () => ({
  appendTickQuestions: append, existingTickPageUrls: async () => ({}), tickPageKey: () => 'k', uploadTickPage: async () => 'https://x/y.jpg',
}))

import TickPageDialog from './TickPageDialog'

const onClose = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  URL.createObjectURL = () => 'blob:page'
  URL.revokeObjectURL = () => {}
  // The page as drawn: 100 by 100, so a click at 20 is a mark at 20%.
  HTMLImageElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 })
})

async function open() {
  render(
    <MemoryRouter>
      <TickPageDialog paperId="p" quizId="q" uid="u" assets={ASSETS} localFiles={FILES} onClose={onClose} onSaved={vi.fn()} />
    </MemoryRouter>,
  )
  return screen.findByAltText('Page 1')
}
const ASSETS = [{ path: 'p.pdf' }]
const FILES = {}
const place = (img, n) => { for (let i = 0; i < n; i += 1) fireEvent.click(img, { clientX: 20 + i * 15, clientY: 50 }) }

async function addOne(img) {
  place(img, 4)
  fireEvent.click(screen.getByRole('button', { name: 'B' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add question' }))
  await screen.findByText('Ready to save (1)')
}

describe('TickPageDialog', () => {
  it('closes at once when nothing was placed', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Close', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape and the phone\'s back button', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s asks before added questions are lost', async (_, leave) => {
    await addOne(await open())
    leave()
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Leave without saving 1 question?')
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay here' }))
    expect(screen.getByText('Ready to save (1)')).toBeInTheDocument()
    leave()
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks before another page clears the marks on this one', async () => {
    place(await open(), 2)
    fireEvent.change(screen.getByLabelText('Page'), { target: { value: '2' } })
    const dialog = await screen.findByRole('alertdialog')
    expect(screen.getByLabelText('Page')).toHaveValue('1')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Go to page 2' }))
    expect(await screen.findByAltText('Page 2')).toBeInTheDocument()
  })

  it('makes the page twice as wide in a box that scrolls', async () => {
    const img = await open()
    fireEvent.click(screen.getByRole('button', { name: 'Make the page bigger' }))
    expect(img.parentElement).toHaveStyle({ width: '200%' })
    expect(img.parentElement.parentElement).toHaveClass('overflow-auto')
  })

  it('never tells a phone to hold Alt, and says it to a mouse', async () => {
    await open()
    expect(screen.queryByText(/hold Alt/)).not.toBeInTheDocument()
    expect(screen.getByText(/^Tap just beside/)).toBeInTheDocument()
  })

  it('keeps the questions on screen when saving fails', async () => {
    append.mockRejectedValue(new Error('PERMISSION_DENIED'))
    await addOne(await open())
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 question' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/were not saved\. They are still here/)
    expect(screen.getByText('Ready to save (1)')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
