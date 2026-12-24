import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import useHideOnScroll from './useHideOnScroll'

function scrollTo(y) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
    window.dispatchEvent(new Event('scroll'))
  })
}

beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => { fn(); return 1 })
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2700, configurable: true })
})

describe('useHideOnScroll', () => {
  it('hides on the way down and returns on the way up', () => {
    const { result } = renderHook(() => useHideOnScroll())
    scrollTo(600)
    expect(result.current).toBe(true)
    scrollTo(500)
    expect(result.current).toBe(false)
    scrollTo(2000) // the end, and nobody asked for it there
    expect(result.current).toBe(true)
  })

  it('showAtEnd: back at the bottom of the page, and steady while a thumb rests there', () => {
    const { result } = renderHook(() => useHideOnScroll({ showAtEnd: true }))
    scrollTo(1200)
    expect(result.current).toBe(true)
    scrollTo(1996)
    expect(result.current).toBe(false)
    scrollTo(1930); scrollTo(1960) // a small up and down near the end
    expect(result.current).toBe(false)
    scrollTo(1500)
    expect(result.current).toBe(false) // scrolling up
    scrollTo(1700)
    expect(result.current).toBe(true) // and down again, well above the end
  })
})
