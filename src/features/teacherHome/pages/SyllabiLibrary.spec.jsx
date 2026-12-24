import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import SyllabiLibrary from './SyllabiLibrary.jsx'
import { getMergedSyllabi } from '../../../utils/syllabusKbService'

// The studio loads the merged curriculum JSON via the KB service — feed it a
// tiny fixture so the reading-first behaviours (subject panel, full screen
// reading mode, column width hints) can be exercised without the ~1.3MB file.
vi.mock('../../../utils/syllabusKbService', () => ({
  getMergedSyllabi: vi.fn(async () => ({
    'Physics Syllabus (Forms 1-4)': {
      'Form 1': {
        columns: ['TOPIC', 'SUB-TOPIC', 'SPECIFIC COMPETENCES', 'LEARNING ACTIVITIES', 'EXPECTED STANDARD'],
        rows: [
          { type: 'section', label: 'MECHANICS' },
          {
            type: 'data',
            cells: {
              'TOPIC': 'Measurements',
              'SUB-TOPIC': 'Length and time',
              'SPECIFIC COMPETENCES': 'Measure length using appropriate instruments',
              'LEARNING ACTIVITIES': '• Measuring desks\n• Using stop watches',
              'EXPECTED STANDARD': 'Length measured accurately',
            },
          },
        ],
      },
      'Form 2': {
        columns: ['TOPIC', 'SUB-TOPIC', 'SPECIFIC COMPETENCES', 'LEARNING ACTIVITIES', 'EXPECTED STANDARD'],
        rows: [
          {
            type: 'data',
            cells: {
              'TOPIC': 'Forces',
              'SUB-TOPIC': 'Types of forces',
              'SPECIFIC COMPETENCES': 'Describe types of forces',
              'LEARNING ACTIVITIES': '• Demonstrating friction',
              'EXPECTED STANDARD': 'Forces described correctly',
            },
          },
          {
            type: 'data',
            cells: {
              'TOPIC': 'Energy',
              'SUB-TOPIC': 'Sources of energy',
              'SPECIFIC COMPETENCES': 'Identify sources of energy',
              'LEARNING ACTIVITIES': '• Listing sources',
              'EXPECTED STANDARD': 'Sources identified',
            },
          },
          // Page-break continuation of the Energy row: blank structure cells.
          {
            type: 'data',
            cells: {
              'TOPIC': '',
              'SUB-TOPIC': '',
              'SPECIFIC COMPETENCES': '',
              'LEARNING ACTIVITIES': '• Building a solar cooker',
              'EXPECTED STANDARD': '',
            },
          },
        ],
      },
    },
  })),
}))

const profile = { assignments: [] }
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => profile }))

// What the browser shows and does: the address, and its Back button.
let address = ''
let browserBack = null
function Browser() {
  const location = useLocation()
  const navigate = useNavigate()
  address = `${location.pathname}${location.search}`
  browserBack = () => navigate(-1)
  return null
}

function renderStudio(at = '/teacher/syllabi') {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/teacher', at]} initialIndex={1}>
        <Browser />
        <SyllabiLibrary />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

// "Physics" appears twice (sidebar nav item + home card) — open via the card.
async function openPhysics() {
  const utils = renderStudio()
  const buttons = await screen.findAllByRole('button', { name: /Physics/ })
  fireEvent.click(buttons.find(b => b.classList.contains('ss-subj-card')))
  return utils
}

describe('SyllabiLibrary (Syllabus Studio)', () => {
  afterEach(() => {
    cleanup()
    document.body.style.overflow = ''
    vi.unstubAllGlobals()
  })

  it('opens a subject and marks the root as subject view (collapses nav to a rail via CSS)', async () => {
    const { container } = await openPhysics()
    const root = container.querySelector('.ss-root')
    expect(root.getAttribute('data-view')).toBe('subject')
    // Grade tabs render inside the sticky tabs bar.
    expect(screen.getByRole('tab', { name: 'Form 1' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Form 2' })).toBeInTheDocument()
    // The rail expander is in the DOM so tablet/desktop users can reopen the
    // list (visibility is media-query driven, which jsdom doesn't evaluate).
    expect(container.querySelector('.ss-rail-toggle')).toBeTruthy()
  })

  it('sizes columns ≈25/45/30 via colgroup hints (TOPIC hidden until filtering)', async () => {
    const { container } = await openPhysics()
    let cols = [...container.querySelectorAll('colgroup col')].map(c => c.style.width)
    // 4 visible content columns → 22/40/23/15.
    expect(cols).toEqual(['22%', '40%', '23%', '15%'])
    // Filtering brings TOPIC back with a slim 10% share.
    fireEvent.change(screen.getByPlaceholderText('Filter rows in this level…'), {
      target: { value: 'length' },
    })
    cols = [...container.querySelectorAll('colgroup col')].map(c => c.style.width)
    expect(cols).toHaveLength(5)
    expect(cols[0]).toBe('10%')
  })

  it('enters and exits full screen reading mode, locking the page scroll behind it', async () => {
    const { container } = await openPhysics()
    fireEvent.click(screen.getByRole('button', { name: /Full screen/ }))
    const root = container.querySelector('.ss-root')
    expect(root.classList.contains('is-reading')).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    // Reading bar shows the subject + active level and the exit control.
    expect(screen.getByText('Form 1', { selector: '.ss-rb-title span' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Exit full screen/ }))
    expect(root.classList.contains('is-reading')).toBe(false)
    expect(document.body.style.overflow).toBe('')
  })

  it('exits reading mode on Escape', async () => {
    const { container } = await openPhysics()
    fireEvent.click(screen.getByRole('button', { name: /Full screen/ }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(container.querySelector('.ss-root').classList.contains('is-reading')).toBe(false)
  })

  it('wraps section and topic banner labels for the pinned-label scroll trick', async () => {
    const { container } = await openPhysics()
    // The spans stick horizontally on phones (CSS-driven) so banner text
    // stays readable while the table h-scrolls under the pinned column.
    // Direct-child selectors guard against wrapper elements sneaking in
    // between td and span, which would break the sticky trick.
    expect(container.querySelector('.ss-section-row td > .ss-rowlabel')).toHaveTextContent('MECHANICS')
    expect(container.querySelector('.ss-topic-header-row td > .ss-rowlabel')).toHaveTextContent('Measurements')
  })

  it('defers Escape to a stacked modal dialog instead of exiting reading mode beneath it', async () => {
    const { container } = await openPhysics()
    fireEvent.click(screen.getByRole('button', { name: /Full screen/ }))
    const root = container.querySelector('.ss-root')
    expect(root.classList.contains('is-reading')).toBe(true)

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    document.body.appendChild(dialog)
    try {
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(root.classList.contains('is-reading')).toBe(true)
      expect(document.body.style.overflow).toBe('hidden')
    } finally {
      dialog.remove()
    }

    // With the modal gone, Escape exits as normal.
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(root.classList.contains('is-reading')).toBe(false)
  })

  it('opens the subject panel from the hamburger and closes it on selection', async () => {
    const { container } = renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    // The hamburger is media-query gated (hidden on desktop), so target it by
    // class — jsdom leaves the base display:none in force.
    fireEvent.click(container.querySelector('.ss-menu-btn'))
    const sidebar = container.querySelector('.ss-sidebar')
    expect(sidebar.classList.contains('is-open')).toBe(true)
    expect(container.querySelector('.ss-backdrop')).toBeTruthy()
    // Picking a subject from the panel closes it and opens the subject view.
    fireEvent.click(sidebar.querySelector('.ss-nav-item'))
    expect(sidebar.classList.contains('is-open')).toBe(false)
    expect(container.querySelector('.ss-backdrop')).toBeNull()
  })

  it('renders even a SINGLE learning activity as a bullet (matches the source syllabus)', async () => {
    const { container } = await openPhysics()
    // Form 1 has two activities → bulleted list (baseline).
    const form1Items = container.querySelectorAll('.ss-activities-cell li')
    expect(form1Items.length).toBe(2)
    // Switch to Form 2, whose subtopic has ONE activity ("• Demonstrating
    // friction"). It must still render inside a bulleted <li>, not as plain
    // text — otherwise single-activity cells look bullet-less next to
    // multi-activity ones.
    fireEvent.click(screen.getByRole('tab', { name: 'Form 2' }))
    const cell = container.querySelector('.ss-activities-cell')
    expect(cell.querySelector('li')).toHaveTextContent('Demonstrating friction')
  })

  it('era switcher in the slide-out panel switches to the 2013 curriculum and closes the panel', async () => {
    // Stub fetch so the lazy 2013 data load resolves immediately rather than
    // leaving async state updates pending after the synchronous assertion.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })))

    const { container } = renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })

    // Open the subject slide-out panel.
    fireEvent.click(container.querySelector('.ss-menu-btn'))
    const sidebar = container.querySelector('.ss-sidebar')
    expect(sidebar.classList.contains('is-open')).toBe(true)

    // The panel-era-switch control must be present inside the open slide-out.
    const eraBtns = [...sidebar.querySelectorAll('.ss-panel-era-btn')]
    expect(eraBtns).toHaveLength(2)
    const legacyBtn = eraBtns.find((b) => /2013/.test(b.textContent))
    expect(legacyBtn).toBeTruthy()

    // Clicking '2013' switches the era and closes the panel (switchEra calls
    // setSubjectPanelOpen(false) so the slide-out collapses).
    fireEvent.click(legacyBtn)
    const root = container.querySelector('.ss-root')
    expect(root.getAttribute('data-era')).toBe('legacy')
    expect(sidebar.classList.contains('is-open')).toBe(false)
  })

  it('fills the viewport from its measured page offset rather than a fixed guess', async () => {
    // The studio's height is `100dvh - var(--ss-vh-offset)`, and the offset is
    // how far down the page it starts. Hard-coding it (it used to be 160px)
    // either overshoots the fold or leaves a dead strip at the bottom, so the
    // value has to come from the element's own position — 200px down here.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 200, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 200,
      toJSON: () => ({}),
    })
    try {
      const { container } = renderStudio()
      await screen.findAllByRole('button', { name: /Physics/ })
      expect(container.querySelector('.ss-root').style.getPropertyValue('--ss-vh-offset'))
        .toBe('208px')
    } finally {
      rect.mockRestore()
    }
  })

  it('filtering never merges a continuation row into an unrelated row', async () => {
    const { container } = await openPhysics()
    fireEvent.click(screen.getByRole('tab', { name: 'Form 2' }))
    const input = container.querySelector('.ss-tbl-search')
    // Matches ONLY the continuation text; its parent (Energy) must come with it.
    fireEvent.change(input, { target: { value: 'solar cooker' } })
    const rows = container.querySelectorAll('tr.ss-data-row')
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toContain('Sources of energy')
    expect(rows[0].textContent).not.toContain('Types of forces')
  })

  it('says so when a filter matches nothing', async () => {
    const { container } = await openPhysics()
    fireEvent.change(container.querySelector('.ss-tbl-search'), { target: { value: 'zzzz' } })
    expect(screen.getByText(/match/i, { selector: '.ss-empty' })).toBeInTheDocument()
  })

  it('home copy reports the real subject count', async () => {
    renderStudio()
    expect(await screen.findByText(/Browse all 1 subjects/)).toBeInTheDocument()
  })
})

describe('SyllabiLibrary — loading and counting', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const legacy = {
    'Technology Studies Syllabus (Grades 5-7, 2013)': {
      'Grade 5': {
        columns: ['TOPICS', 'SUB-TOPIC'],
        rows: [
          { type: 'data', cells: { TOPICS: 'Drawing', 'SUB-TOPIC': 'Lines' } },
          { type: 'data', cells: { TOPICS: 'Woodwork', 'SUB-TOPIC': 'Tools' } },
        ],
      },
    },
  }

  it('offers Try again after a failed load, and loads', async () => {
    getMergedSyllabi.mockRejectedValueOnce(new Error('offline'))
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect((await screen.findAllByRole('button', { name: /Physics/ })).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('counts topics in a 2013 table whose column is TOPICS, and reloads the current syllabi on the way back', async () => {
    getMergedSyllabi.mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => legacy })))
    renderStudio()
    await screen.findByRole('button', { name: 'Try again' })
    fireEvent.click(screen.getByRole('tab', { name: /2013 Curriculum/ }))
    const card = (await screen.findAllByRole('button', { name: /Technology Studies/ })).find((b) => b.classList.contains('ss-subj-card'))
    expect(card).toHaveTextContent(/2 topics/i)
    fireEvent.click(screen.getByRole('tab', { name: /Current Curriculum/ }))
    expect((await screen.findAllByRole('button', { name: /Physics/ })).length).toBeGreaterThan(0)
  })
})

describe('SyllabiLibrary — the address', () => {
  afterEach(() => {
    cleanup()
    profile.assignments = []
    vi.unstubAllGlobals()
  })

  const TABLE = (topic) => ({ columns: ['TOPIC', 'SUB-TOPIC'], rows: [{ type: 'data', cells: { TOPIC: topic, 'SUB-TOPIC': 'One' } }] })
  const legacy = {
    'Chemistry Syllabus (Grades 10-12, 2013)': { 'Grade 10': TABLE('Alkanes') },
    'Social Studies Syllabus (Grades 1-7, 2013)': { 'Grade 3': TABLE('Homes'), 'Grade 7': TABLE('Trade') },
  }
  const stub2013 = () => {
    const get = vi.fn(async () => ({ ok: true, json: async () => legacy }))
    vi.stubGlobal('fetch', get)
    return get
  }
  const search = (text) => fireEvent.change(screen.getByPlaceholderText(/^Search/), { target: { value: text } })

  it('puts the subject and level in the address, and Back returns to the list', async () => {
    await openPhysics()
    expect(address).toBe('/teacher/syllabi?subject=physics-syllabus-forms-1-4')
    fireEvent.click(screen.getByRole('tab', { name: 'Form 2' }))
    expect(address).toBe('/teacher/syllabi?subject=physics-syllabus-forms-1-4&level=form-2')
    // One step, whatever levels were looked at.
    act(() => browserBack())
    expect(address).toBe('/teacher/syllabi')
    expect(screen.getByText(/Browse all 1 subjects/)).toBeInTheDocument()
  })

  it('opens a shared address on its subject, level and curriculum', async () => {
    renderStudio('/teacher/syllabi?subject=physics-syllabus-forms-1-4&level=form-2')
    expect(await screen.findByRole('tab', { name: 'Form 2' })).toHaveAttribute('aria-selected', 'true')
    // With no list behind it, the button still leads to the list.
    fireEvent.click(screen.getByRole('button', { name: /All Subjects/ }))
    expect(address).toBe('/teacher/syllabi')
    cleanup()

    stub2013()
    renderStudio('/teacher/syllabi?era=2013&subject=social-studies-syllabus-grades-1-7-2013&level=grade-7')
    expect(await screen.findByRole('tab', { name: 'Grade 7' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the list for a subject that does not exist', async () => {
    renderStudio('/teacher/syllabi?subject=nothing-here')
    expect(await screen.findByText(/Browse all 1 subjects/)).toBeInTheDocument()
  })

  it('switches syllabus from the page itself', async () => {
    stub2013()
    renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    // `hidden`: jsdom applies the wide-screen rule, where the tabs do this job.
    const button = () => screen.getByRole('button', { name: '2013 syllabus', hidden: true })
    fireEvent.click(button())
    expect(address).toBe('/teacher/syllabi?era=2013')
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    expect((await screen.findAllByRole('button', { name: /Chemistry/ })).length).toBeGreaterThan(0)
  })

  it('searches the other syllabus only when asked, and opens what it finds', async () => {
    const get = stub2013()
    renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    search('alkanes')
    const ask = await screen.findByRole('button', { name: 'Search the 2013 syllabus too' })
    expect(get).not.toHaveBeenCalled()
    fireEvent.click(ask)
    const found = await screen.findByRole('button', { name: /Chemistry/ })
    expect(found).toHaveTextContent('Grade 10 · 2013 syllabus')
    expect(get).toHaveBeenCalledTimes(1)
    fireEvent.click(found)
    expect(address).toBe('/teacher/syllabi?era=2013&subject=chemistry-syllabus-grades-10-12-2013&level=grade-10')
    // Back shows the search again; its words were never in the address.
    act(() => browserBack())
    expect(address).toBe('/teacher/syllabi')
    expect(await screen.findByDisplayValue('alkanes')).toBeInTheDocument()
  })

  it('says so when the other syllabus does not load, and tries again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    search('alkanes')
    fireEvent.click(await screen.findByRole('button', { name: 'Search the 2013 syllabus too' }))
    const again = await screen.findByRole('button', { name: 'Try again' })
    stub2013()
    fireEvent.click(again)
    expect(await screen.findByRole('button', { name: /Chemistry/ })).toBeInTheDocument()
  })

  it('offers the teacher’s own subjects, each in the syllabus that has it', async () => {
    stub2013()
    profile.assignments = [
      { grade: 'G9', subject: 'physics', curriculumType: 'cbc' },
      { grade: 'G7', subject: 'social_studies', curriculumType: 'previous' },
    ]
    renderStudio()
    expect(await screen.findByRole('button', { name: /Physics.*Form 2 · 2023 syllabus/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Social Studies.*Grade 7 · 2013 syllabus/ }))
    expect(address).toContain('era=2013')
    expect(await screen.findByRole('tab', { name: 'Grade 7' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows no "Your subjects" when the profile has none', async () => {
    renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    expect(screen.queryByText('Your subjects')).toBeNull()
  })

  it('names every cell of a row, for the phone layout', async () => {
    const { container } = await openPhysics()
    expect([...container.querySelectorAll('.ss-data-row td')].map((td) => td.dataset.label))
      .toEqual(['SUB-TOPIC', 'SPECIFIC COMPETENCES', 'LEARNING ACTIVITIES', 'EXPECTED STANDARD'])
  })

  it('keeps both phone switches tall enough to tap', async () => {
    const { container } = renderStudio()
    await screen.findAllByRole('button', { name: /Physics/ })
    const css = container.querySelector('.ss-root style').textContent
    expect(css).toMatch(/\.ss-panel-era-switch \{[^}]*flex-shrink: 0;/)
    expect(css).toMatch(/\.ss-panel-era-btn \{[^}]*min-height: 44px;/)
    expect(css).toMatch(/\.ss-page-era-btn \{[^}]*min-height: 44px;/)
  })
})
