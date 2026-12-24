import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SharingNotice from './SharingNotice'

const show = (uid = 'ann') => render(<MemoryRouter><SharingNotice uid={uid} /></MemoryRouter>)
const line = () => screen.queryByTestId('sharing-notice')

beforeEach(() => localStorage.clear())

describe('SharingNotice', () => {
  it('says that saved plans are shared, and links to the switch', () => {
    show()
    expect(line()).toHaveTextContent('Other teachers can copy your saved plans, without your name, school or private notes.')
    expect(screen.getByRole('link', { name: 'Change this' })).toHaveAttribute('href', '/settings/advanced')
  })

  it('stays until it is closed, then stays away for that account', () => {
    show().unmount()
    const { unmount } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Close this message' }))
    expect(line()).toBeNull()
    unmount()
    const again = show()
    expect(line()).toBeNull()
    again.unmount()
    show('ben')
    expect(line()).toBeInTheDocument()
  })

  it('still closes when the device keeps nothing', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('off') })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('off') })
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Close this message' }))
    expect(line()).toBeNull()
    get.mockRestore()
    set.mockRestore()
  })
})
