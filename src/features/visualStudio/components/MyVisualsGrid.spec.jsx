import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MyVisualsGrid from './MyVisualsGrid'

// A saved picture is a flat image. Its teacher version has the answer words in
// the pixels, so a learner's paper must never be handed that image.

const mocks = vi.hoisted(() => ({
  listMyVisualAssets: vi.fn(),
  uploadVisualImage: vi.fn(async () => ({ url: 'https://x/learner.png' })),
  bakeVisual: vi.fn(async () => ({ blob: {} })),
  writeVisualHandoff: vi.fn(),
}))
vi.mock('../../../contexts/AuthContext', () => {
  const auth = { currentUser: { uid: 'u1' } }
  return { useAuth: () => auth }
})
vi.mock('../services/visualAssetService', () => ({
  listMyVisualAssets: mocks.listMyVisualAssets,
  deleteVisualAsset: vi.fn(),
  uploadVisualImage: mocks.uploadVisualImage,
}))
vi.mock('../../../utils/pictureBankService', () => ({ searchActivePictures: vi.fn() }))
vi.mock('../lib/visualCanvasRaster', () => ({ bakeVisual: mocks.bakeVisual }))
vi.mock('../../../utils/studioHandoff', () => ({ writeVisualHandoff: mocks.writeVisualHandoff }))

const ROW = {
  id: 'v1',
  title: 'Heart',
  imageUrl: 'https://x/teacher.png',
  storagePath: 'visual-studio/u1/abc-teacher-1700000000000.png',
  labels: [{ id: 'l1', text: 'Aorta', x: 0.2, y: 0.3 }],
}
const open = async (row, onEdit = vi.fn()) => {
  mocks.listMyVisualAssets.mockResolvedValue([row])
  render(<MemoryRouter><MyVisualsGrid onEdit={onEdit} /></MemoryRouter>)
  await screen.findByText('Heart')
  return onEdit
}
const useButton = () => screen.getByRole('button', { name: 'Use in Assessment Paper Studio' })

describe('MyVisualsGrid', () => {
  beforeEach(() => vi.clearAllMocks())

  it('bakes the learner version from the label-free picture for a paper', async () => {
    await open({ ...ROW, sourceImageUrl: 'https://x/clean.png' })
    fireEvent.click(useButton())
    await waitFor(() => expect(mocks.writeVisualHandoff).toHaveBeenCalled())
    expect(mocks.bakeVisual).toHaveBeenCalledWith(expect.objectContaining({
      imageUrl: 'https://x/clean.png',
      version: 'learner',
      objects: [expect.objectContaining({ type: 'label', letter: 'P' })],
    }))
    expect(mocks.writeVisualHandoff.mock.calls[0][0]).toMatchObject({
      imageUrl: 'https://x/learner.png', blankLabels: ['P'],
    })
  })

  it('refuses an older picture that only exists with its words printed on it', async () => {
    await open(ROW)
    fireEvent.click(useButton())
    expect(await screen.findByText(/answer words printed on it/)).toBeInTheDocument()
    expect(mocks.writeVisualHandoff).not.toHaveBeenCalled()
  })

  it('tells the editor when the words cannot be removed', async () => {
    const onEdit = await open(ROW)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ wordsPrinted: true }))
  })

  it('opens the label-free picture for editing', async () => {
    const onEdit = await open({ ...ROW, sourceImageUrl: 'https://x/clean.png' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: 'https://x/clean.png' }))
  })
})
