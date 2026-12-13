import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'

const native = vi.hoisted(() => ({ on: false }))
vi.mock('../../../utils/runtime', () => ({
  SITE_ORIGIN: 'https://zedexams.com',
  isNativePlatform: () => native.on,
}))

import NoteImage from './NoteImage'

describe('NoteImage', () => {
  it('on the website loads the bundled copy, even from a stored site address', () => {
    native.on = false
    const { container } = render(<NoteImage src="https://zedexams.com/notes/a.jpg" alt="" />)
    expect(container.querySelector('img').getAttribute('src')).toBe('/notes/a.jpg')
  })

  it('in the app falls back to the live site when the picture is not bundled', () => {
    native.on = true
    const onError = vi.fn()
    const { container } = render(<NoteImage src="/notes/new.jpg" alt="" onError={onError} />)
    const img = container.querySelector('img')
    expect(img.getAttribute('src')).toBe('/notes/new.jpg')
    fireEvent.error(img)
    expect(img.getAttribute('src')).toBe('https://zedexams.com/notes/new.jpg')
    expect(onError).not.toHaveBeenCalled()
    fireEvent.error(img)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('leaves uploaded pictures alone', () => {
    native.on = true
    const url = 'https://firebasestorage.googleapis.com/v0/b/x/o/a.png?alt=media'
    const { container } = render(<NoteImage src={url} alt="" />)
    expect(container.querySelector('img').getAttribute('src')).toBe(url)
  })
})
