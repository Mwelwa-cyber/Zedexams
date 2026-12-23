import { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SlideEditor from './SlideEditor'
import SlideRenderer from './SlideRenderer'
import { createBlankSlide, normalizeSlideForSave } from '../lib/lessonConstants'

describe('SlideEditor — bullet points', () => {
  let current
  function Host() {
    const [slide, setSlide] = useState(() => createBlankSlide('bullets', { bullets: [] }))
    current = slide
    return <SlideEditor slide={slide} index={0} total={1} onChange={setSlide} onDuplicate={() => {}} onDelete={() => {}} onMove={() => {}} />
  }

  it('keeps a trailing space and a new empty line while typing, and saves them tidy', () => {
    render(<Host />)
    const box = screen.getByPlaceholderText('Write one point per line')
    fireEvent.change(box, { target: { value: 'hello ' } })
    expect(box.value).toBe('hello ')
    fireEvent.change(box, { target: { value: 'hello world\n' } })
    expect(box.value).toBe('hello world\n')
    expect(normalizeSlideForSave(current, 0).bullets).toEqual(['hello world'])
  })
})

describe('SlideRenderer — a picture that will not load', () => {
  it('does not hide the next slide’s picture', () => {
    const slide = (imageUrl) => ({ type: 'imageText', title: 'T', imageUrl, imageAlt: 'pic' })
    const { rerender } = render(<SlideRenderer slide={slide('https://a.example/broken.png')} />)
    fireEvent.error(screen.getByAltText('pic'))
    rerender(<SlideRenderer slide={slide('https://a.example/good.png')} />)
    expect(screen.getByAltText('pic').style.display).toBe('')
  })
})
