import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

const { phone, share } = vi.hoisted(() => ({ phone: { native: true, plugin: null }, share: vi.fn(async () => true) }))
vi.mock('../utils/runtime', () => ({ isNativePlatform: () => phone.native }))
vi.mock('../utils/runtime.js', () => ({ isNativePlatform: () => phone.native, nativePlugin: () => phone.plugin }))
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: vi.fn(async () => ({ uri: 'file:///cache/x' })) }, Directory: { Cache: 'CACHE' } }))
vi.mock('@capacitor/share', () => ({ Share: { share } }))

import SavedFileNote from './SavedFileNote'
import { saveBlobNative } from '../utils/nativeDownload.js'

const save = () => act(async () => { await saveBlobNative(new Blob(['x'], { type: 'application/pdf' }), 'Test paper.pdf') })
const plugin = (over) => ({ saveToDownloads: vi.fn(async () => ({ uri: 'content://media/external/downloads/42', filename: 'Test paper.pdf' })), openFile: vi.fn(async () => {}), ...over })

beforeEach(() => { phone.native = true; phone.plugin = plugin(); share.mockClear() })

describe('SavedFileNote', () => {
  it('says where the file is, once, and opens it', async () => {
    render(<SavedFileNote />)
    await save()
    expect(await screen.findByText('Saved to Downloads')).toBeInTheDocument()
    expect(screen.getByText('Test paper.pdf')).toBeInTheDocument()
    expect(phone.plugin.saveToDownloads.mock.calls[0][0].quiet).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(screen.queryByText('Saved to Downloads')).toBeNull())
    expect(phone.plugin.openFile).toHaveBeenCalledWith({ uri: 'content://media/external/downloads/42', mimeType: 'application/pdf' })
  })

  it('shares it only when Share is tapped', async () => {
    render(<SavedFileNote />)
    await save()
    const button = await screen.findByRole('button', { name: 'Share' })
    expect(share).not.toHaveBeenCalled()
    fireEvent.click(button)
    await waitFor(() => expect(share).toHaveBeenCalledOnce())
  })

  it('says what to do when no app can open the file', async () => {
    phone.plugin = plugin({ openFile: vi.fn(async () => { throw new Error('NO_APP') }) })
    render(<SavedFileNote />)
    await save()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    expect(await screen.findByText(/This phone could not open the file/)).toBeInTheDocument()
  })

  it('an older app without Open still offers Share', async () => {
    phone.plugin = plugin({ openFile: undefined })
    render(<SavedFileNote />)
    await save()
    expect(await screen.findByRole('button', { name: 'Share' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull()
  })

  it('leaves the phone to say it when this message is not on the page', async () => {
    await save()
    expect(phone.plugin.saveToDownloads.mock.calls[0][0].quiet).toBe(false)
  })
})
