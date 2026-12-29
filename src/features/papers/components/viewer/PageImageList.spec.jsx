/**
 * A scanned paper is read here and nowhere else (owner, 2026-12-29: "No one
 * should be able to download it"), so a long press or right click on a page
 * offers no "Save image".
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PageImageList from './PageImageList'

beforeAll(() => {
  globalThis.IntersectionObserver ||= class { observe() {} unobserve() {} disconnect() {} }
  globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} }
})

const list = () => render(
  <PageImageList
    pages={[{ key: 'a', pageNumber: 1, path: 'a.jpg', url: 'https://files.test/a.jpg' }]}
    totalPages={1}
    loading={false}
    loadedPages={{ a: true }}
    failedPages={{}}
    onLoad={() => {}}
    onError={() => {}}
    onRetry={() => {}}
  />,
)

describe('PageImageList', () => {
  it('stops the save menu on a page', () => {
    list()
    expect(fireEvent.contextMenu(screen.getByAltText(/page 1/i))).toBe(false)
  })

  it('stops it on the enlarged page too', async () => {
    list()
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in on page 1' }))
    const big = await screen.findByRole('dialog')
    expect(fireEvent.contextMenu(big.querySelector('img'))).toBe(false)
  })
})
