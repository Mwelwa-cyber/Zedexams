/**
 * The header design chooser and its Edit header step.
 *
 * What matters here is the contract with the page: the slide works on a draft,
 * hands back exactly the fields it owns in ONE onApply, and changes nothing
 * when it is closed any other way. The designs themselves are tested where
 * they are drawn (PaperBlocks.spec.jsx, paperHeaderDesign.test.js).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HeaderDesignSlide } from './HeaderDesignSlide.jsx'

vi.mock('./studioIcons', () => ({ default: () => null }))

const form = {
  schoolName: 'Kabulonga Primary',
  motto: '',
  schoolLogoUrl: '',
  headerDesign: 'current',
  headerTitleAlign: 'auto',
  headerAccent: 'black',
  headerShowBadge: true,
  // A field the slide does not own — it must never come back in onApply.
  subject: 'Integrated Science',
}
const assessment = {
  schoolName: 'Kabulonga Primary', subject: 'Integrated Science', grade: '4',
  assessmentType: 'end_of_term', term: '1', year: 2026, duration: 60,
}

function renderSlide(props = {}) {
  const onApply = vi.fn()
  const onClose = vi.fn()
  const ui = (extra = {}) => (
    <MemoryRouter>
      <HeaderDesignSlide
        open
        form={form}
        assessment={assessment}
        totalMarks={20}
        onApply={onApply}
        onClose={onClose}
        {...props}
        {...extra}
      />
    </MemoryRouter>
  )
  const utils = render(ui())
  return { ...utils, onApply, onClose, rerenderWith: (extra) => utils.rerender(ui(extra)) }
}

const radio = (name) => screen.getByRole('radio', { name })

describe('HeaderDesignSlide — choosing a design', () => {
  afterEach(cleanup)

  it('renders nothing inside the slide while it is closed', () => {
    const { container } = renderSlide({ open: false })
    expect(container.querySelector('.sv-slideover')).toBeTruthy()
    expect(container.querySelector('.sv-slideover.open')).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('offers the current header first, then A, B and D, with the paper\'s own design selected', () => {
    renderSlide()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)
    expect(radio(/Current · Grey band/)).toBeChecked()
    expect(radio(/A · Classic lines/)).not.toBeChecked()
    expect(radio(/B · Badge on the left/)).not.toBeChecked()
    expect(radio(/D · Bold subject/)).not.toBeChecked()
  })

  it('draws each card from the real header, with this paper\'s details', () => {
    const { container } = renderSlide()
    const thumbs = container.querySelectorAll('.sv-hd-thumb')
    expect(thumbs).toHaveLength(4)
    expect(thumbs[0].querySelector('.sv-paper-banner')).toBeTruthy()
    expect(thumbs[1].querySelector('.phd-d-classic .phd-school')).toHaveTextContent('KABULONGA PRIMARY')
    expect(thumbs[2].querySelector('.phd-d-badge')).toBeTruthy()
    expect(thumbs[3].querySelector('.phd-d-bold .phd-marks-total')).toHaveTextContent('/ 20')
  })

  it('hands back the chosen design, and only the fields the slide owns', () => {
    const { onApply } = renderSlide()
    fireEvent.click(radio(/B · Badge on the left/))
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Use this design/ }))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply).toHaveBeenCalledWith({
      headerDesign: 'badge',
      headerTitleAlign: 'auto',
      headerAccent: 'black',
      headerShowBadge: true,
      schoolName: 'Kabulonga Primary',
      motto: '',
      schoolLogoUrl: '',
    })
  })

  it('changes nothing when it is closed without choosing', () => {
    const { onApply, onClose } = renderSlide()
    fireEvent.click(radio(/D · Bold subject/))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('starts again from the paper each time it opens', () => {
    const { rerenderWith } = renderSlide()
    fireEvent.click(radio(/D · Bold subject/))
    expect(radio(/D · Bold subject/)).toBeChecked()
    rerenderWith({ open: false })
    rerenderWith({ open: true })
    expect(radio(/Current · Grey band/)).toBeChecked()
  })
})

describe('HeaderDesignSlide — Edit header', () => {
  afterEach(cleanup)

  const openEdit = () => fireEvent.click(screen.getByRole('button', { name: /Edit header/ }))

  it('keeps the grey band\'s own look: no title position or line colour for the current header', () => {
    renderSlide()
    openEdit()
    expect(screen.getByRole('heading', { name: /Edit header/ })).toHaveTextContent('Current · Grey band')
    expect(screen.getByText(/The grey band keeps its own look/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Title position' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Line colour' })).toBeNull()
  })

  it('saves the wording, the title position and the line colour for a chosen design', () => {
    const { onApply, container } = renderSlide()
    fireEvent.click(radio(/A · Classic lines/))
    openEdit()
    expect(screen.getByRole('heading', { name: /Edit header/ })).toHaveTextContent('Design A · Classic lines')

    // Design A centres the title until the teacher says otherwise.
    expect(screen.getByRole('button', { name: 'Centre' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Left' }))
    expect(screen.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Line colour: Navy' }))
    expect(screen.getByRole('button', { name: 'Line colour: Navy' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(screen.getByLabelText('School name'), { target: { value: 'Chelstone School' } })
    fireEvent.change(screen.getByLabelText('Motto line (optional)'), { target: { value: 'Learn and serve' } })
    // The preview follows every change.
    const preview = container.querySelector('.sv-hd-preview')
    expect(preview.querySelector('.phd-d-classic.phd-a-left .phd-school')).toHaveTextContent('CHELSTONE SCHOOL')
    expect(preview.querySelector('.phd-motto')).toHaveTextContent('Learn and serve')

    fireEvent.click(screen.getByRole('button', { name: /Save header/ }))
    expect(onApply).toHaveBeenCalledWith({
      headerDesign: 'classic',
      headerTitleAlign: 'left',
      headerAccent: 'navy',
      headerShowBadge: true,
      schoolName: 'Chelstone School',
      motto: 'Learn and serve',
      schoolLogoUrl: '',
    })
  })

  it('shows the test line and subject as they come from the paper details, not as fields', () => {
    renderSlide()
    openEdit()
    expect(screen.getByText('Test line').nextSibling).toHaveTextContent(/GRADE 4 END OF TERM 1 TEST/)
    expect(screen.getByText('Subject').nextSibling).toHaveTextContent('INTEGRATED SCIENCE')
    expect(screen.queryByLabelText('Subject')).toBeNull()
  })

  it('offers the school badge from School details, and can leave it off this paper', () => {
    const { onApply } = renderSlide({ profileBadgeUrl: 'https://example.test/badge.png' })
    openEdit()
    expect(screen.getByText(/No badge on this paper yet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use my school badge' }))
    const show = screen.getByRole('checkbox', { name: 'Show the badge on this paper' })
    expect(show).toBeChecked()
    expect(screen.getByRole('img', { name: 'School badge' })).toHaveAttribute('src', 'https://example.test/badge.png')
    fireEvent.click(show)
    fireEvent.click(screen.getByRole('button', { name: /Save header/ }))
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      schoolLogoUrl: 'https://example.test/badge.png',
      headerShowBadge: false,
    }))
  })

  it('points to School details when there is no badge anywhere', () => {
    renderSlide()
    openEdit()
    expect(screen.getByRole('link', { name: 'School details' })).toHaveAttribute('href', '/settings?tab=school')
    expect(screen.queryByRole('button', { name: 'Use my school badge' })).toBeNull()
  })

  it('goes back to the designs without losing what was typed', () => {
    renderSlide()
    fireEvent.click(radio(/B · Badge on the left/))
    openEdit()
    fireEvent.change(screen.getByLabelText('School name'), { target: { value: 'Chelstone School' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change design' }))
    expect(radio(/B · Badge on the left/)).toBeChecked()
    openEdit()
    expect(screen.getByLabelText('School name')).toHaveValue('Chelstone School')
  })
})
