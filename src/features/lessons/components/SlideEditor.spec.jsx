import { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SlideEditor from './SlideEditor'
import SlideRenderer from './SlideRenderer'
import { readFileSync } from 'node:fs'
import { createBlankSlide, normalizeSlideForSave, LESSON_THEMES, SLIDE_TYPES } from '../lib/lessonConstants'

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

// A slide is light in every theme, so its colours come from slide.css. Night
// repaints Tailwind colour classes, which once put pale words on a white slide.
describe('SlideRenderer — readable in every theme', () => {
  it('takes no colour from a Tailwind class', () => {
    const slide = {
      title: 'T', subtitle: 'S', body: 'B', bullets: ['one'], example: 'E', prompt: 'P', answer: 'A', explanation: 'X',
    }
    const lesson = { grade: '5', subject: 'Mathematics', topic: 'Fractions' }
    for (const { id } of SLIDE_TYPES) {
      const { container, unmount } = render(<SlideRenderer lesson={lesson} slide={{ ...slide, type: id }} showAnswer />)
      const classes = [...container.querySelectorAll('*')].flatMap((el) => [...el.classList])
      expect(classes.filter((c) => /^(text|bg|border|from|via|to)-([a-z]+-\d|white|gradient)/.test(c)), id).toEqual([])
      expect(container.querySelector('.ls-slide')).toBeTruthy()
      unmount()
    }
  })

  it('has dark enough words on every slide colour', () => {
    const css = readFileSync('src/features/lessons/components/slide.css', 'utf8')
    const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
    const contrast = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }
    const inks = ['ink', 'body', 'quiet'].map((n) => css.match(new RegExp(`\\.ls-${n} \\{ color: (#\\w{6})`))[1])
    const sets = [...css.matchAll(/--ls-from: (#\w{6}); --ls-to: (#\w{6}); --ls-line: #\w{6}; --ls-accent: (#\w{6}); --ls-solid: (#\w{6})/g)]
    expect(sets).toHaveLength(LESSON_THEMES.length)
    for (const [, from, to, accent, solid] of sets) {
      for (const bg of [from, to, '#ffffff']) {
        for (const ink of [...inks, accent]) expect(contrast(ink, bg)).toBeGreaterThan(4.5)
      }
      expect(contrast('#ffffff', solid)).toBeGreaterThan(4.5)
    }
  })
})
