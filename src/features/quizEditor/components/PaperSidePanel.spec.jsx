/**
 * The paper panel: which page it asks the provider for, the page and zoom
 * controls, the loading and failure states, and Close. The provider is a
 * stand-in; the page and zoom rules are the real lib/paperPanel.js.
 *
 * NOT covered here: the real layout (docked from 1280px, full screen below)
 * and the real page pictures — jsdom has no layout and no pdf.js canvas.
 */
import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PaperSidePanel from './PaperSidePanel'

function makeProvider({ pageCount = 12, getPageImage } = {}) {
  const provider = {
    getPageImage: vi.fn(getPageImage || (page => Promise.resolve(`blob:page-${page}`))),
    getPageCount: vi.fn(() => (pageCount instanceof Error ? Promise.reject(pageCount) : Promise.resolve(pageCount))),
  }
  return { provider, getProvider: vi.fn(() => Promise.resolve(provider)) }
}

// The panel is controlled; this holds its page and zoom like the editor does.
function Harness({ getProvider, startPage = 1, onClose = () => {}, open = true }) {
  const [page, setPage] = useState(startPage)
  const [zoom, setZoom] = useState(1)
  return (
    <PaperSidePanel
      open={open}
      getProvider={getProvider}
      page={page}
      zoom={zoom}
      onPageChange={setPage}
      onZoomChange={setZoom}
      onClose={onClose}
    />
  )
}

describe('PaperSidePanel', () => {
  it('draws nothing and loads nothing while closed', () => {
    const { getProvider } = makeProvider()
    render(<Harness getProvider={getProvider} open={false} />)
    expect(screen.queryByLabelText('Source paper')).toBeNull()
    expect(getProvider).not.toHaveBeenCalled()
  })

  it('shows the requested page and the page count', async () => {
    const { provider, getProvider } = makeProvider()
    render(<Harness getProvider={getProvider} startPage={3} />)
    const img = await screen.findByAltText('Paper, page 3')
    expect(img.getAttribute('src')).toBe('blob:page-3')
    expect(provider.getPageImage).toHaveBeenCalledWith(3)
    expect(await screen.findByText('Page 3 of 12')).toBeTruthy()
  })

  it('says it is loading until the page arrives', async () => {
    let finish
    const { getProvider } = makeProvider({ getPageImage: () => new Promise((resolve) => { finish = resolve }) })
    render(<Harness getProvider={getProvider} />)
    expect(await screen.findByText('Loading page 1…')).toBeTruthy()
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    finish('blob:page-1')
    expect(await screen.findByAltText('Paper, page 1')).toBeTruthy()
  })

  it('Next and Previous turn the page and stop at the ends', async () => {
    const { getProvider } = makeProvider({ pageCount: 2 })
    render(<Harness getProvider={getProvider} />)
    await screen.findByText('Page 1 of 2')
    expect(screen.getByRole('button', { name: 'Previous page' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByAltText('Paper, page 2')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next page' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))
    expect(await screen.findByAltText('Paper, page 1')).toBeTruthy()
  })

  it('a page past the end is shown as the last page once the count is known', async () => {
    const { getProvider } = makeProvider({ pageCount: 4 })
    render(<Harness getProvider={getProvider} startPage={9} />)
    expect(await screen.findByText('Page 4 of 4')).toBeTruthy()
    expect(await screen.findByAltText('Paper, page 4')).toBeTruthy()
  })

  it('still turns pages when the page count could not be read', async () => {
    const { getProvider } = makeProvider({ pageCount: new Error('no count') })
    render(<Harness getProvider={getProvider} />)
    await screen.findByAltText('Paper, page 1')
    expect(screen.getByText('Page 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByAltText('Paper, page 2')).toBeTruthy()
  })

  it('zooms the page in steps and Fit returns to the panel width', async () => {
    const { getProvider } = makeProvider()
    render(<Harness getProvider={getProvider} />)
    const img = await screen.findByAltText('Paper, page 1')
    expect(img.style.width).toBe('100%')
    expect(screen.getByRole('button', { name: 'Zoom out' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(screen.getByAltText('Paper, page 1').style.width).toBe('150%')
    expect(screen.getByText('150%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }))
    expect(screen.getByAltText('Paper, page 1').style.width).toBe('100%')
  })

  it('says so when a page cannot be loaded, and Try again asks for it again', async () => {
    let fail = true
    const { provider, getProvider } = makeProvider({
      getPageImage: page => (fail ? Promise.reject(new Error('Could not download the paper PDF (403).')) : Promise.resolve(`blob:page-${page}`)),
    })
    render(<Harness getProvider={getProvider} />)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Page 1 could not be shown.')
    expect(alert.textContent).toContain('Could not download the paper PDF (403).')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByAltText('Paper, page 1')).toBeTruthy()
    expect(provider.getPageImage).toHaveBeenCalledTimes(2)
  })

  it('Close and Escape inside the panel both close it', async () => {
    const onClose = vi.fn()
    const { getProvider } = makeProvider()
    render(<Harness getProvider={getProvider} onClose={onClose} />)
    await screen.findByAltText('Paper, page 1')
    fireEvent.click(screen.getByRole('button', { name: 'Close paper' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Next page' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
