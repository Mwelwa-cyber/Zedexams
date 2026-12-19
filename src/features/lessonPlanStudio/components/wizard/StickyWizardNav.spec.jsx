import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { StickyWizardNav } from './StickyWizardNav.jsx'

// The floating-bar shrink relies on real window-scroll events + rAF, so drive
// them directly. Helper: set scrollY, dispatch a scroll, then flush the one
// rAF the hook schedules before its state update lands.
async function scrollTo(y) {
  await act(async () => {
    window.scrollY = y
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve()))
  })
}

describe('StickyWizardNav — floating shrink-on-scroll', () => {
  const baseProps = {
    currentStep: 0,
    canProceed: true,
    onBack: () => {},
    onNext: () => {},
    onGenerate: () => {},
    onSaveExit: () => {},
    onBackToReview: () => {},
  }

  it('renders full-size (not compact) at the top of the page', async () => {
    const { container } = render(<StickyWizardNav {...baseProps} />)
    await scrollTo(0)
    expect(container.querySelector('.lpw-nav')).not.toHaveClass('lpw-nav--compact')
  })

  it('shrinks to compact while scrolling down and grows back when scrolling up', async () => {
    const { container } = render(<StickyWizardNav {...baseProps} />)
    const nav = () => container.querySelector('.lpw-nav')

    await scrollTo(0)
    // Scroll well past the threshold — bar collapses.
    await scrollTo(400)
    expect(nav()).toHaveClass('lpw-nav--compact')

    // Scroll back up — bar grows again.
    await scrollTo(200)
    expect(nav()).not.toHaveClass('lpw-nav--compact')
  })

  it('never shrinks while a validation hint is showing (keeps the reason visible)', async () => {
    const { container } = render(
      <StickyWizardNav
        {...baseProps}
        canProceed={false}
        stepError="Pick a class before continuing."
      />,
    )
    await scrollTo(0)
    await scrollTo(400)
    expect(container.querySelector('.lpw-nav')).not.toHaveClass('lpw-nav--compact')
  })
})

describe('StickyWizardNav — centre progress block', () => {
  const baseProps = {
    currentStep: 0,
    canProceed: true,
    onBack: () => {},
    onNext: () => {},
    onGenerate: () => {},
    onSaveExit: () => {},
    onBackToReview: () => {},
  }

  it('shows the "Step n of 3: Title" caption for the active step', () => {
    render(<StickyWizardNav {...baseProps} currentStep={0} />)
    expect(screen.getByText('Step 1 of 3: Lesson setup')).toBeInTheDocument()
  })

  it('fills the slim bar to n/3 of the width', () => {
    const { container, rerender } = render(<StickyWizardNav {...baseProps} currentStep={0} />)
    expect(container.querySelector('.lpw-nav-fill').style.width).toMatch(/^33\.3/)
    rerender(<StickyWizardNav {...baseProps} currentStep={1} />)
    expect(screen.getByText('Step 2 of 3: Topic and lesson')).toBeInTheDocument()
    expect(container.querySelector('.lpw-nav-fill').style.width).toMatch(/^66\.6/)
    rerender(<StickyWizardNav {...baseProps} currentStep={2} />)
    expect(container.querySelector('.lpw-nav-fill').style.width).toBe('100%')
  })
})

// The same buttons serve both layouts: a sticky bar from 768px up, and — on a
// phone, where the site's own bottom dock keeps the bottom of the screen — a
// block in the page with the main action first. jsdom applies no stylesheet, so
// these pin the markup the CSS depends on (see `.lpw-nav-*` in lessonStudio.css).
describe('StickyWizardNav — one set of buttons for the bar and the phone layout', () => {
  const baseProps = {
    canProceed: true,
    onBack: () => {},
    onNext: () => {},
    onGenerate: () => {},
    onSaveExit: () => {},
    onBackToReview: () => {},
  }

  it('step 1 offers Save and exit (always shown) and no Back', () => {
    render(<StickyWizardNav {...baseProps} currentStep={0} />)
    const save = screen.getByRole('button', { name: 'Save and exit' })
    expect(save).not.toHaveClass('lpw-nav-save--phone')
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next: Topic' })).toHaveClass('lpw-nav-next')
  })

  it('later steps offer Back, and keep Save and exit for the phone layout only', () => {
    const onSaveExit = vi.fn()
    render(<StickyWizardNav {...baseProps} currentStep={1} onSaveExit={onSaveExit} />)
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save and exit' })
    expect(save).toHaveClass('lpw-nav-save--phone')
    fireEvent.click(save)
    expect(onSaveExit).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Next: Check' })).toBeInTheDocument()
  })

  it('the last step always says "Generate lesson plan", whatever lessons already exist', () => {
    render(<StickyWizardNav {...baseProps} currentStep={2} />)
    const generate = screen.getByRole('button', { name: 'Generate lesson plan' })
    expect(generate).toHaveClass('lpw-nav-next')
    expect(screen.queryByRole('button', { name: /^next/i })).not.toBeInTheDocument()
  })

  it('keeps Back and Save and exit together, apart from the main action', () => {
    const { container } = render(<StickyWizardNav {...baseProps} currentStep={1} />)
    const group = container.querySelector('.lpw-nav-back')
    expect(group.contains(screen.getByRole('button', { name: 'Back' }))).toBe(true)
    expect(group.contains(screen.getByRole('button', { name: 'Save and exit' }))).toBe(true)
    expect(group.contains(screen.getByRole('button', { name: 'Next: Check' }))).toBe(false)
  })
})
