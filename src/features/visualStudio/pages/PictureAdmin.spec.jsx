/**
 * The two picture pages for admins: money is asked for first and can be
 * stopped, a failed read is not an empty page, a failed delete says so, and
 * nothing reaches teachers or learners without a person's say.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../utils/pictureBankService', () => ({
  listBankPictures: vi.fn(), activateBankPicture: vi.fn(), deleteBankPicture: vi.fn(), uploadBankPicture: vi.fn(),
  generateBankPicture: vi.fn(), warmPictureUrls: vi.fn(), bulkUploadStagedPictures: vi.fn(), nameStagedPictures: vi.fn(),
}))
vi.mock('../services/visualAssetService', () => ({
  listAllVisualAssets: vi.fn(), moderateVisualAsset: vi.fn(), deleteVisualAsset: vi.fn(), fetchMakerNames: vi.fn(),
}))
vi.mock('../lib/visualCostReport', () => ({ fetchImageCostReport: vi.fn() }))

import PictureBankAdmin from './PictureBankAdmin'
import VisualStudioAdmin from './VisualStudioAdmin'
import * as bank from '../../../utils/pictureBankService'
import * as visuals from '../services/visualAssetService'
import { fetchImageCostReport } from '../lib/visualCostReport'

const open = async (page, path = '/x') => {
  await act(async () => { render(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>) })
}
const settle = () => act(async () => {})
const press = async (name, where = screen) => { fireEvent.click(where.getByRole('button', { name })); await settle() }
const ask = () => within(screen.getByRole('alertdialog'))

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  bank.listBankPictures.mockResolvedValue([
    { id: 'p1', name: 'Goat', keywords: ['farm'], subject: '_generic', status: 'active', url: 'https://x.test/goat.png' },
    { id: 'p2', name: 'Bean', keywords: ['seed'], subject: '_generic', status: 'staged', source: 'ai', url: 'https://x.test/bean.png' },
  ])
  visuals.fetchMakerNames.mockResolvedValue({ u1: 'Bupe Phiri' })
  visuals.listAllVisualAssets.mockResolvedValue([
    { id: 'v1', title: 'Lungs', status: 'draft', visibility: 'private', createdBy: 'u1', imageUrl: 'https://x.test/l.png' },
    { id: 'v2', title: 'Heart', status: 'approved', visibility: 'public', createdBy: 'u2', imageUrl: 'https://x.test/h.png' },
  ])
  fetchImageCostReport.mockResolvedValue({
    all: { count: 3, cost: 0.15 }, month: { count: 1, cost: 0.06 }, since: 1, complete: true,
    byMaker: [{ uid: 'u1', count: 3, cost: 0.15 }], byService: [{ service: 'OpenAI', count: 3, cost: 0.15 }],
  })
})

describe('Picture bank', () => {
  it('asks with the number and cost before making pictures, and stops when told to', async () => {
    let done
    bank.generateBankPicture.mockImplementation(() => new Promise((r) => { done = r }))
    await open(<PictureBankAdmin />)
    await press(/^Make the \d+$/)
    expect(bank.generateBankPicture).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog').textContent).toMatch(/Make \d+ pictures\?.*about \$\d+\.\d\d to \$\d+\.\d\d/)
    await press('Make them', ask())
    expect(bank.generateBankPicture).toHaveBeenCalledTimes(1)
    await press('Stop')
    await act(async () => { done({}) })
    expect(bank.generateBankPicture).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('1 picture made'))
  })

  it('offers to make nothing when the bank could not be read', async () => {
    bank.listBankPictures.mockRejectedValueOnce(new Error('no'))
    await open(<PictureBankAdmin />)
    expect(screen.getByText('Couldn’t load the pictures')).toBeInTheDocument()
    expect(screen.queryByText(/not in the bank/)).toBeNull()
    await press('Try again')
    expect(screen.getByText('In the bank (1)')).toBeInTheDocument()
  })

  it('changes the name of a picture already in the bank', async () => {
    bank.activateBankPicture.mockResolvedValue('p1')
    await open(<PictureBankAdmin />)
    await press(/Goat/)
    const box = within(screen.getByRole('dialog'))
    fireEvent.change(box.getByLabelText('Name'), { target: { value: 'Goat, side view' } })
    await press('Save', box)
    expect(bank.activateBankPicture).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), expect.objectContaining({ name: 'Goat, side view', keywords: 'farm' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks before closing a picture with typed changes', async () => {
    await open(<PictureBankAdmin />)
    await press(/Goat/)
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Name'), { target: { value: 'Sheep' } })
    await press('Close', within(screen.getByRole('dialog')))
    await press('Go back', ask())
    expect(within(screen.getByRole('dialog')).getByLabelText('Name')).toHaveValue('Sheep')
  })

  it('says when a picture could not be deleted', async () => {
    bank.deleteBankPicture.mockResolvedValue(false)
    await open(<PictureBankAdmin />)
    await press('Delete')
    await press('Delete it', ask())
    expect(toast.error).toHaveBeenCalledWith('Could not delete it. Please try again.')
    expect(screen.getByText('Check these first (1)')).toBeInTheDocument()
  })
})

describe('Visual Studio admin', () => {
  it('opens on the waiting ones and shows only what fits each', async () => {
    await open(<VisualStudioAdmin />)
    expect(screen.getByText('Lungs')).toBeInTheDocument()
    expect(screen.getAllByText(/Bupe Phiri/).length).toBeGreaterThan(0)
    expect(screen.queryByText('Heart')).toBeNull()
    await press('Approve and share')
    expect(visuals.moderateVisualAsset).toHaveBeenCalledWith('v1', 'approve')
    await press('Approved (2)')
    expect(screen.queryByRole('button', { name: 'Approve and share' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Take back' })).toHaveLength(2)
  })

  it('keeps the picture and says so when a delete fails', async () => {
    visuals.deleteVisualAsset.mockResolvedValue(false)
    await open(<VisualStudioAdmin />)
    await press('Delete')
    expect(screen.getByRole('alertdialog').textContent).toContain('Bupe Phiri made this picture')
    await press('Delete it', ask())
    expect(screen.getByText('Lungs')).toBeInTheDocument()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('tells a failed read from an empty list, for pictures and for costs', async () => {
    visuals.listAllVisualAssets.mockRejectedValue(new Error('no'))
    fetchImageCostReport.mockRejectedValue(new Error('no'))
    await open(<VisualStudioAdmin />)
    expect(screen.getAllByText('Try again')).toHaveLength(2)
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull()
  })
})
