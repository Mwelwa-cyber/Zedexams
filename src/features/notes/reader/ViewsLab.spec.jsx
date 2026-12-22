/**
 * The drawing explorer (Grade 7 Technology Studies): the solid turns to its
 * three views, the views change places between the angles, the sheet builds
 * step by step, a wrong view gets its own hint, and an answer stays shut
 * until the learner asks for it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'

const lab = (more) => render(<ReaderBlock block={{ type: 'viewslab', solid: 'lblock', options: [], replaces: [], ...more }} />)

describe('drawing explorer', () => {
  beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('turns the solid to each view and says which sizes it shows', () => {
    lab({ mode: 'explore' })
    fireEvent.click(screen.getByRole('button', { name: /Front view/ }))
    expect(screen.getByRole('img', { name: 'Front view of the L-shaped block' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toMatch(/length and the height/)
    fireEvent.click(screen.getByRole('button', { name: /End view/ }))
    fireEvent.click(screen.getByRole('button', { name: /Plan/ }))
    expect(screen.getByText(/found all three views/)).toBeTruthy()
  })

  it('moves the views between first and third angle', () => {
    lab({ mode: 'angle', angle: 'first' })
    expect(screen.getByRole('img', { name: /plan is below the front view and the end view is on the left/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Third angle' }))
    expect(screen.getByRole('img', { name: /plan is above the front view and the end view is on the right/ })).toBeTruthy()
  })

  it('builds the sheet one step at a time, with a hidden detail step for the bridge', () => {
    const { container } = lab({ mode: 'build', solid: 'bridge', angle: 'third' })
    expect(screen.getByText('STEP 1 OF 9')).toBeTruthy()
    const sheets = () => container.querySelectorAll('svg')[1]
    expect(sheets().querySelector('.lhx-vl-l-hidden')).toBeNull()
    for (let i = 0; i < 7; i++) fireEvent.click(screen.getByRole('button', { name: 'Next step →' }))
    expect(screen.getByRole('status').textContent).toMatch(/hidden detail/)
    expect(sheets().querySelectorAll('.lhx-vl-l-hidden').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Next step →' }))
    expect(screen.getByRole('button', { name: /Start again/ })).toBeTruthy()
  })

  it('gives the hint for the wrong drawing, then accepts the right one', () => {
    lab({ mode: 'spot', view: 'end', correctNote: '✓ Correct!', options: [
      { solid: 'lblock', view: 'front', hint: 'That is the front view.' },
      { solid: 'lblock', view: 'end', correct: true },
    ] })
    fireEvent.click(screen.getByRole('button', { name: 'Drawing A' }))
    expect(screen.getByRole('status').textContent).toBe('That is the front view.')
    fireEvent.click(screen.getByRole('button', { name: 'Drawing B' }))
    expect(screen.getByRole('status').textContent).toBe('✓ Correct!')
  })

  it('keeps the answer shut until the learner has drawn it', () => {
    lab({ mode: 'reveal', solid: 'steps', angle: 'first', correctNote: 'Only the end view shows the zigzag.' })
    expect(screen.queryByText(/zigzag/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Show the answer/ }))
    expect(screen.getByRole('img', { name: /finished first angle drawing/ })).toBeTruthy()
    expect(screen.getByText(/zigzag/)).toBeTruthy()
  })

  it('draws the isometric box in steps, and nothing for a solid it does not know', () => {
    lab({ mode: 'isobuild', solid: 'box' })
    expect(screen.getByText('STEP 1 OF 8')).toBeTruthy()
    const { container } = lab({ mode: 'explore', solid: 'castle' })
    expect(container.innerHTML).toBe('')
  })

  it('asks for a face by name, and the front moves when arrow F moves', () => {
    const asks = [{ q: 'Tap the front face.', face: 'front' }, { q: 'Tap the end face.', face: 'end' }]
    lab({ mode: 'faces', solid: 'box', front: 'right', asks })
    fireEvent.click(screen.getByRole('button', { name: 'Left-hand face' }))
    expect(screen.getByRole('status').textContent).toBe('That is the end face. Arrow E points at it. Look for the front face.')
    fireEvent.click(screen.getByRole('button', { name: 'Right-hand face' }))
    expect(screen.getByRole('status').textContent).toMatch(/Correct! That is the front face/)
    fireEvent.click(screen.getByRole('button', { name: /Next question/ }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Left-hand face' }), { key: 'Enter' })
    expect(screen.getByRole('button', { name: /Start again/ })).toBeTruthy()
  })

  it('shows one solid as an isometric and as an orthographic drawing', () => {
    lab({ mode: 'compare' })
    expect(screen.getByRole('img', { name: 'L-shaped block in an isometric drawing' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Orthographic' }))
    expect(screen.getByRole('img', { name: /orthographic drawing: front view, end view and plan/ })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toMatch(/separate flat views/)
  })

  it('waits for every face when a view shows more than one', () => {
    lab({ mode: 'faces', solid: 'lblock', asks: [{ q: 'Tap both top faces.', face: 'plan', every: true }] })
    const tops = screen.getAllByRole('button', { name: 'Top face' })
    expect(tops.length).toBe(2)
    fireEvent.click(tops[0])
    expect(screen.getByRole('status').textContent).toBe('Good. 1 more to find.')
    fireEvent.click(tops[1])
    expect(screen.getByRole('status').textContent).toMatch(/Correct/)
  })
})
