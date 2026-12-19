import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FormatOptionsForm } from './FormatOptionsForm'
import { initialFormatOptions } from '../../../../utils/lessonPlanFormat'

// ── Default props ─────────────────────────────────────────────────────────────

// The studio's real defaults, so this spec cannot drift from the shape the
// form actually receives — with the advanced toggles forced off so the
// "clicking turns it on" cases below start from a known state.
const DEFAULT_FORMAT_OPTIONS = {
  ...initialFormatOptions('2'),
  advanced: {
    compactMetadata: false,
    includeEnrolment: false,
    includeAttendance: false,
    autoIllustrations: false,
    localLanguage: false,
  },
}

function renderForm(props = {}) {
  const defaults = {
    formatOptions: { ...DEFAULT_FORMAT_OPTIONS, advanced: { ...DEFAULT_FORMAT_OPTIONS.advanced } },
    onUpdateFormat: vi.fn(),
    onUpdateAdvanced: vi.fn(),
    onUpdateSection: vi.fn(),
    onUpdateMedium: vi.fn(),
    lessonMedium: 'English',
    ...props,
  }
  return {
    ...render(<FormatOptionsForm {...defaults} />),
    onUpdateFormat: defaults.onUpdateFormat,
    onUpdateAdvanced: defaults.onUpdateAdvanced,
    onUpdateSection: defaults.onUpdateSection,
    onUpdateMedium: defaults.onUpdateMedium,
  }
}

// ── Section header ────────────────────────────────────────────────────────────

// Helper: the section header button is the one with aria-expanded (not aria-pressed)
function getSectionToggle() {
  return screen
    .getAllByRole('button')
    .find((btn) => btn.hasAttribute('aria-expanded') && btn.textContent.includes('Format'))
}

// Everything that is already set for a new plan lives behind this accordion.
function openAdvanced() {
  fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
}

const PLAN_LENGTH_HEADING = 'How long should the plan be?'

describe('FormatOptionsForm — section header', () => {
  it('renders "Format & Options" heading', () => {
    renderForm()
    expect(screen.getByText('Format & Options')).toBeInTheDocument()
  })

  it('toggle button has aria-expanded="true" by default', () => {
    renderForm()
    const btn = getSectionToggle()
    expect(btn).toHaveAttribute('aria-expanded', 'true')
  })

  it('collapses body on header click', () => {
    renderForm()
    const btn = getSectionToggle()
    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    // body content disappears — check the first question is gone
    expect(screen.queryByText(PLAN_LENGTH_HEADING)).not.toBeInTheDocument()
  })

  it('expands body on second header click', () => {
    renderForm()
    const btn = getSectionToggle()
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(PLAN_LENGTH_HEADING)).toBeInTheDocument()
  })
})

// ── What is asked up front, and what waits under Advanced options ─────────────

describe('FormatOptionsForm — three questions up front, the rest under Advanced options', () => {
  it('asks how long the plan should be', () => {
    renderForm()
    // §2.1 — the plan's length replaced Detail Level, which changed tone and
    // called it length. What a teacher cares about is how much paper it costs.
    expect(screen.getByText(PLAN_LENGTH_HEADING)).toBeInTheDocument()
    expect(screen.queryByText('Lesson Plan Detail')).not.toBeInTheDocument()
  })

  it('does not ask for a writing style while the plan has a page limit', () => {
    renderForm()
    expect(screen.queryByRole('group', { name: 'Writing style' })).not.toBeInTheDocument()
  })

  it('keeps header, paper fit, the printed environment line and layout out of the way until opened', () => {
    renderForm()
    for (const label of ['Header', 'Paper Fit', 'Layout', 'Parts of the plan', 'Learning environment on the plan']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
    openAdvanced()
    for (const label of ['Header', 'Paper Fit', 'Layout', 'Parts of the plan', 'Learning environment on the plan']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('does NOT render the "Illustrations" sub-section label (bar is hidden)', () => {
    renderForm()
    openAdvanced()
    expect(screen.queryByText('Illustrations')).not.toBeInTheDocument()
  })

  it('renders "Advanced options" toggle button', () => {
    renderForm()
    expect(screen.getByRole('button', { name: /advanced options/i })).toBeInTheDocument()
  })

  it('in the wizard (embedded) draws the same controls without the section header', () => {
    renderForm({ embedded: true })
    expect(screen.queryByText('Format & Options')).not.toBeInTheDocument()
    expect(screen.getByText(PLAN_LENGTH_HEADING)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /advanced options/i })).toBeInTheDocument()
  })
})

// ── Plan length (§2.1) ────────────────────────────────────────────────────────

describe('FormatOptionsForm — plan length (§2.1)', () => {
  const budgetOptions = { ...DEFAULT_FORMAT_OPTIONS, pageBudget: '1' }

  it('renders 1 page, 2 pages and No page limit option cards', () => {
    renderForm()
    expect(screen.getByText('1 page')).toBeInTheDocument()
    expect(screen.getByText('2 pages')).toBeInTheDocument()
    expect(screen.getByText('No page limit')).toBeInTheDocument()
  })

  it('calls onUpdateFormat("pageBudget", "1") when 1 page is clicked', () => {
    const { onUpdateFormat } = renderForm()
    fireEvent.click(screen.getByText('1 page').closest('button'))
    expect(onUpdateFormat).toHaveBeenCalledWith('pageBudget', '1')
  })

  it('calls onUpdateFormat("pageBudget", "none") when No page limit is clicked', () => {
    const { onUpdateFormat } = renderForm()
    fireEvent.click(screen.getByText('No page limit').closest('button'))
    expect(onUpdateFormat).toHaveBeenCalledWith('pageBudget', 'none')
  })

  it('marks the selected card as pressed, in the accent colour', () => {
    renderForm({ formatOptions: budgetOptions })
    const card = screen.getByText('1 page').closest('button')
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(card.className).toMatch(/border-accent/)
  })

  it('leaves an unselected card unpressed', () => {
    renderForm({ formatOptions: budgetOptions })
    const card = screen.getByText('No page limit').closest('button')
    expect(card).toHaveAttribute('aria-pressed', 'false')
    expect(card.className).not.toMatch(/border-accent/)
  })
})

// ── Paper Fit (§2.5) ──────────────────────────────────────────────────────────

describe('FormatOptionsForm — Paper Fit (§2.5)', () => {
  it('offers the three margin presets and a fine slider', () => {
    renderForm()
    openAdvanced()
    expect(screen.getByText('Normal')).toBeInTheDocument()
    expect(screen.getByText('Narrow')).toBeInTheDocument()
    expect(screen.getByText('Minimum')).toBeInTheDocument()
    expect(screen.getByLabelText('Margin in millimetres')).toBeInTheDocument()
  })

  it('a preset sets the margin in millimetres', () => {
    const { onUpdateFormat } = renderForm()
    openAdvanced()
    fireEvent.click(screen.getByText('Narrow'))
    expect(onUpdateFormat).toHaveBeenCalledWith('marginMm', 10)
  })

  it('warns below 8 mm but never blocks', () => {
    renderForm({ formatOptions: { ...DEFAULT_FORMAT_OPTIONS, marginMm: 7 } })
    openAdvanced()
    const warning = screen.getByTestId('margin-safe-warning')
    expect(warning.textContent).toMatch(/cut off/i)
    expect(warning.textContent).toMatch(/You can still print/i)
    // The slider stays usable — a warning is advice, not a gate.
    expect(screen.getByLabelText('Margin in millimetres')).not.toBeDisabled()
  })

  it('turns red at the printer safe area', () => {
    renderForm({ formatOptions: { ...DEFAULT_FORMAT_OPTIONS, marginMm: 5 } })
    openAdvanced()
    expect(screen.getByTestId('margin-safe-warning').className).toMatch(/red/)
  })

  it('says nothing at a normal margin', () => {
    renderForm({ formatOptions: { ...DEFAULT_FORMAT_OPTIONS, marginMm: 15 } })
    openAdvanced()
    expect(screen.queryByTestId('margin-safe-warning')).not.toBeInTheDocument()
  })

  it('offers a density choice', () => {
    const { onUpdateFormat } = renderForm()
    openAdvanced()
    fireEvent.click(screen.getByText('Comfortable'))
    expect(onUpdateFormat).toHaveBeenCalledWith('density', 'comfortable')
  })
})

// ── Learning environment display (§2.3) ───────────────────────────────────────

describe('FormatOptionsForm — Learning Environment display (§2.3)', () => {
  const envGroup = () => screen.getByRole('group', { name: 'Learning environment display' })

  it('offers Simple and Detailed, and explains what each prints', () => {
    renderForm()
    openAdvanced()
    const group = envGroup()
    expect(within(group).getByRole('button', { name: 'Simple' })).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: 'Detailed' })).toBeInTheDocument()
    expect(screen.getByText(/Prints one line/)).toBeInTheDocument()
  })

  it('switches to Detailed', () => {
    const { onUpdateFormat } = renderForm()
    openAdvanced()
    fireEvent.click(within(envGroup()).getByRole('button', { name: 'Detailed' }))
    expect(onUpdateFormat).toHaveBeenCalledWith('environmentDisplay', 'detailed')
  })

  it('is hidden for OBC, which has no learning-environment section', () => {
    renderForm({ curriculumMode: 'previous' })
    openAdvanced()
    expect(screen.queryByText('Learning environment on the plan')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Learning environment display' })).not.toBeInTheDocument()
  })
})

// ── Header style (§4.3) ───────────────────────────────────────────────────────

describe('FormatOptionsForm — Header style (§4.3)', () => {
  it('offers School and Ministry + School', () => {
    renderForm()
    openAdvanced()
    expect(screen.getByText('School')).toBeInTheDocument()
    expect(screen.getByText('Ministry + School')).toBeInTheDocument()
  })

  it('reveals an editable ministry line when Ministry is chosen', () => {
    renderForm({ formatOptions: { ...DEFAULT_FORMAT_OPTIONS, headerStyle: 'ministry' } })
    openAdvanced()
    // The wording stays editable — older documents say "Ministry of General
    // Education", and a GRZ teacher sets theirs once.
    expect(screen.getByLabelText('Ministry line')).toBeInTheDocument()
  })

  it('hides the ministry line for the School header', () => {
    renderForm()
    openAdvanced()
    expect(screen.queryByLabelText('Ministry line')).not.toBeInTheDocument()
  })
})

// ── Writing ───────────────────────────────────────────────────────────────────

describe('FormatOptionsForm — writing', () => {
  const styleGroup = () => screen.getByRole('group', { name: 'Writing style' })

  it('a plan with a page limit is point form, said in words — there is nothing to pick (§2.2)', () => {
    renderForm({ formatOptions: initialFormatOptions('2') })
    expect(screen.getByTestId('writing-point-form-note').textContent).toMatch(/Writing: point form/)
    expect(screen.queryByRole('group', { name: 'Writing style' })).not.toBeInTheDocument()
  })

  it('says point form even when an older draft carries another style beside a page limit', () => {
    // "Simple" + "2 pages" is the pair the form used to allow; the prompt's
    // page-budget line demands point form regardless, so the form says so.
    renderForm({ formatOptions: { ...initialFormatOptions('2'), writingStyle: 'simple' } })
    expect(screen.getByTestId('writing-point-form-note')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Writing style' })).not.toBeInTheDocument()
  })

  it('with no page limit offers Simple, Standard and Professional', () => {
    renderForm({ formatOptions: initialFormatOptions('none') })
    expect(screen.queryByTestId('writing-point-form-note')).not.toBeInTheDocument()
    const group = styleGroup()
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Simple/),
      expect.stringMatching(/^Standard/),
      expect.stringMatching(/^Professional/),
    ])
  })

  it('No page limit keeps the old Standard prose default', () => {
    renderForm({ formatOptions: initialFormatOptions('none') })
    expect(within(styleGroup()).getByRole('button', { name: /^Standard/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps Point form on offer for a teacher whose no-limit plans already use it', () => {
    renderForm({ formatOptions: { ...initialFormatOptions('none'), writingStyle: 'point' } })
    expect(within(styleGroup()).getByRole('button', { name: /^Point form/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('calls onUpdateFormat("writingStyle", "simple") when Simple is clicked', () => {
    const { onUpdateFormat } = renderForm({ formatOptions: initialFormatOptions('none') })
    fireEvent.click(within(styleGroup()).getByRole('button', { name: /^Simple/ }))
    expect(onUpdateFormat).toHaveBeenCalledWith('writingStyle', 'simple')
  })

  it('calls onUpdateFormat("writingStyle", "professional") when Professional is clicked', () => {
    const { onUpdateFormat } = renderForm({ formatOptions: initialFormatOptions('none') })
    fireEvent.click(within(styleGroup()).getByRole('button', { name: /^Professional/ }))
    expect(onUpdateFormat).toHaveBeenCalledWith('writingStyle', 'professional')
  })

  it('marks the selected style as pressed', () => {
    renderForm({ formatOptions: { ...initialFormatOptions('none'), writingStyle: 'professional' } })
    const btn = within(styleGroup()).getByRole('button', { name: /^Professional/ })
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    expect(btn.className).toMatch(/border-accent/)
  })
})

// ── Layout (FormatCard) ───────────────────────────────────────────────────────

describe('FormatOptionsForm — layout cards', () => {
  it('offers Classic only — Modern Clean and Official CBC are hidden from the picker', () => {
    renderForm()
    openAdvanced()
    expect(screen.getByAltText('Classic format preview')).toBeInTheDocument()
    expect(screen.queryByAltText('Modern Clean format preview')).not.toBeInTheDocument()
    expect(screen.queryByAltText('Official CBC format preview')).not.toBeInTheDocument()
  })

  it('calls onUpdateFormat("format", "classic") when Classic card is clicked', () => {
    const { onUpdateFormat } = renderForm()
    openAdvanced()
    const classicCard = screen.getByAltText('Classic format preview').closest('button')
    fireEvent.click(classicCard)
    expect(onUpdateFormat).toHaveBeenCalledWith('format', 'classic')
  })

  it('selected format card has aria-pressed="true"', () => {
    renderForm({
      formatOptions: {
        ...DEFAULT_FORMAT_OPTIONS,
        advanced: { ...DEFAULT_FORMAT_OPTIONS.advanced },
        format: 'classic',
      },
    })
    openAdvanced()
    const classicCard = screen.getByAltText('Classic format preview').closest('button')
    expect(classicCard).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows Classic as selected when an older draft still carries a hidden layout', () => {
    // A draft started before Modern Clean was hidden restores `format: 'modern'`.
    // The new plan is generated in Classic (layoutForNewPlan), so the one card
    // on offer must say so rather than look unselected.
    renderForm({
      formatOptions: {
        ...DEFAULT_FORMAT_OPTIONS,
        advanced: { ...DEFAULT_FORMAT_OPTIONS.advanced },
        format: 'modern',
      },
    })
    openAdvanced()
    const classicCard = screen.getByAltText('Classic format preview').closest('button')
    expect(classicCard).toHaveAttribute('aria-pressed', 'true')
  })
})

// ── Illustrations ─────────────────────────────────────────────────────────────

// The Illustrations bar is temporarily hidden behind SHOW_ILLUSTRATIONS while
// the feature is reworked. None of its controls should render.
describe('FormatOptionsForm — Illustrations (hidden)', () => {
  it('does NOT render the None / Automatic / Add Manually pills', () => {
    renderForm()
    expect(screen.queryByRole('button', { name: 'None' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Automatic' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Manually' })).not.toBeInTheDocument()
  })

  it('does NOT show the Add Diagram note even when illustrations is "manual"', () => {
    renderForm({
      formatOptions: {
        ...DEFAULT_FORMAT_OPTIONS,
        advanced: { ...DEFAULT_FORMAT_OPTIONS.advanced },
        illustrations: 'manual',
      },
    })
    expect(
      screen.queryByText(/use the add diagram button/i),
    ).not.toBeInTheDocument()
  })
})

// ── Advanced Options — collapse/expand ────────────────────────────────────────

describe('FormatOptionsForm — Advanced Options collapse/expand', () => {
  it('advanced toggle rows are hidden by default', () => {
    renderForm()
    expect(screen.queryByText('Compact Metadata Layout')).not.toBeInTheDocument()
  })

  it('advanced toggle rows appear after clicking Advanced Options', () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    expect(screen.getByText('Compact Metadata Layout')).toBeInTheDocument()
  })

  it('Advanced Options button has aria-expanded="false" by default', () => {
    renderForm()
    expect(
      screen.getByRole('button', { name: /advanced options/i }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('Advanced Options button has aria-expanded="true" after clicking', () => {
    renderForm()
    const btn = screen.getByRole('button', { name: /advanced options/i })
    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
  })

  it('advanced rows collapse again after a second click', () => {
    renderForm()
    const btn = screen.getByRole('button', { name: /advanced options/i })
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(screen.queryByText('Compact Metadata Layout')).not.toBeInTheDocument()
  })
})

// ── Advanced Options — all 7 toggle rows ─────────────────────────────────────

describe('FormatOptionsForm — Advanced toggle rows', () => {
  function renderWithAdvancedOpen(advancedOverrides = {}) {
    const result = renderForm({
      formatOptions: {
        ...DEFAULT_FORMAT_OPTIONS,
        advanced: { ...DEFAULT_FORMAT_OPTIONS.advanced, ...advancedOverrides },
      },
    })
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    return result
  }

  // 'Auto-add AI Illustrations' is intentionally omitted — it's hidden along
  // with the Illustrations bar (see SHOW_ILLUSTRATIONS in FormatOptionsForm).
  // "Include Lesson Evaluation" moved into the per-section checkboxes (§2.4),
  // where it sits with every other section a teacher can drop.
  const ALL_TOGGLE_LABELS = [
    'Compact Metadata Layout',
    'Include Enrolment Row',
    'Include Attendance Row',
    'Write in Local Language',
  ]

  it('renders every layout toggle row', () => {
    renderWithAdvancedOpen()
    for (const label of ALL_TOGGLE_LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('offers a checkbox per optional section (§2.4)', () => {
    renderWithAdvancedOpen()
    for (const label of ['Rationale', 'Prior knowledge', 'References', 'Remedial work', 'Lesson evaluation']) {
      expect(screen.getByRole('checkbox', { name: label })).toBeInTheDocument()
    }
  })

  it('switching a section off reports it through onUpdateSection', () => {
    const { onUpdateSection } = renderWithAdvancedOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Rationale' }))
    expect(onUpdateSection).toHaveBeenCalledWith('rationale', false)
  })

  it('the 1-page budget shows rationale, remedial and extension already off', () => {
    renderForm({ formatOptions: initialFormatOptions('1') })
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    expect(screen.getByRole('checkbox', { name: 'Rationale' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Remedial work' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Prior knowledge' })).toBeChecked()
  })

  it('a new plan starts with remedial work and extension activity off, at any budget', () => {
    // Neither is in the Ministry's lesson plan template, so a teacher opts in.
    renderWithAdvancedOpen()
    expect(screen.getByRole('checkbox', { name: 'Remedial work' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Extension activity' })).not.toBeChecked()
    // Lesson evaluation is not part of that change and stays on.
    expect(screen.getByRole('checkbox', { name: 'Lesson evaluation' })).toBeChecked()
  })

  it('ticking remedial work or extension activity switches it on', () => {
    const { onUpdateSection } = renderWithAdvancedOpen()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Remedial work' }))
    expect(onUpdateSection).toHaveBeenCalledWith('remedialWork', true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Extension activity' }))
    expect(onUpdateSection).toHaveBeenCalledWith('extensionActivity', true)
  })

  it('does NOT render the "Auto-add AI Illustrations" toggle while illustrations are hidden', () => {
    renderWithAdvancedOpen()
    expect(screen.queryByText('Auto-add AI Illustrations')).not.toBeInTheDocument()
  })

  it('calls onUpdateAdvanced("compactMetadata", true) when its checkbox is clicked (currently false)', () => {
    const { onUpdateAdvanced } = renderWithAdvancedOpen({ compactMetadata: false })
    const checkbox = screen.getByRole('checkbox', { name: /compact metadata layout/i })
    fireEvent.click(checkbox)
    expect(onUpdateAdvanced).toHaveBeenCalledWith('compactMetadata', true)
  })

  it('calls onUpdateAdvanced("includeEnrolment", true) when its checkbox is clicked', () => {
    const { onUpdateAdvanced } = renderWithAdvancedOpen({ includeEnrolment: false })
    const checkbox = screen.getByRole('checkbox', { name: /include enrolment row/i })
    fireEvent.click(checkbox)
    expect(onUpdateAdvanced).toHaveBeenCalledWith('includeEnrolment', true)
  })

  it('calls onUpdateAdvanced("includeAttendance", true) when its checkbox is clicked', () => {
    const { onUpdateAdvanced } = renderWithAdvancedOpen({ includeAttendance: false })
    const checkbox = screen.getByRole('checkbox', { name: /include attendance row/i })
    fireEvent.click(checkbox)
    expect(onUpdateAdvanced).toHaveBeenCalledWith('includeAttendance', true)
  })

  it('calls onUpdateAdvanced with toggled value (true → false)', () => {
    const { onUpdateAdvanced } = renderWithAdvancedOpen({ compactMetadata: true })
    fireEvent.click(screen.getByRole('checkbox', { name: /compact metadata layout/i }))
    expect(onUpdateAdvanced).toHaveBeenCalledWith('compactMetadata', false)
  })
})

// ── Medium of Instruction (moved into Advanced) ───────────────────────────────

describe('FormatOptionsForm — Medium of Instruction', () => {
  it('is hidden until Advanced Options is expanded', () => {
    renderForm()
    expect(screen.queryByLabelText(/medium of instruction/i)).not.toBeInTheDocument()
  })

  it('appears inside Advanced Options with the current medium selected', () => {
    renderForm({ lessonMedium: 'Bemba' })
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    const select = screen.getByLabelText(/medium of instruction/i)
    expect(select).toBeInTheDocument()
    expect(select).toHaveValue('Bemba')
  })

  it('calls onUpdateMedium when a different language is chosen', () => {
    const { onUpdateMedium } = renderForm()
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    fireEvent.change(screen.getByLabelText(/medium of instruction/i), {
      target: { value: 'Nyanja' },
    })
    expect(onUpdateMedium).toHaveBeenCalledWith('Nyanja')
  })
})

// ── localLanguage enable/disable ──────────────────────────────────────────────

describe('FormatOptionsForm — localLanguage toggle', () => {
  function openAdvanced(lessonMedium) {
    const result = renderForm({ lessonMedium })
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }))
    return result
  }

  it('Write in Local Language checkbox is disabled when medium is English', () => {
    openAdvanced('English')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Bemba', () => {
    openAdvanced('Bemba')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Nyanja', () => {
    openAdvanced('Nyanja')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Tonga', () => {
    openAdvanced('Tonga')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Lozi', () => {
    openAdvanced('Lozi')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Kaonde', () => {
    openAdvanced('Kaonde')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('Write in Local Language checkbox is enabled when medium is Luvale', () => {
    openAdvanced('Luvale')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    expect(checkbox).not.toBeDisabled()
  })

  it('calls onUpdateAdvanced("localLanguage", true) when enabled and clicked', () => {
    const { onUpdateAdvanced } = openAdvanced('Bemba')
    const checkbox = screen.getByRole('checkbox', { name: /write in local language/i })
    fireEvent.click(checkbox)
    expect(onUpdateAdvanced).toHaveBeenCalledWith('localLanguage', true)
  })
})

// ── Class exercise ────────────────────────────────────────────────────────────

describe('FormatOptionsForm — class exercise', () => {
  it('is visible without opening Advanced options and starts unticked', () => {
    renderForm()
    const box = screen.getByRole('checkbox', { name: /add a class exercise to the plan/i })
    expect(box).not.toBeChecked()
    expect(screen.queryByLabelText(/your exercise/i)).toBeNull()
  })

  it('tolerates a draft saved before the field existed', () => {
    const { formatOptions } = { formatOptions: { ...DEFAULT_FORMAT_OPTIONS } }
    delete formatOptions.classExercise
    renderForm({ formatOptions })
    expect(screen.getByRole('checkbox', { name: /add a class exercise to the plan/i })).not.toBeChecked()
  })

  it('ticking it saves { include: true } and keeps any details already typed', () => {
    const { onUpdateFormat } = renderForm({
      formatOptions: { ...DEFAULT_FORMAT_OPTIONS, classExercise: { include: false, details: 'kept' } },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: /add a class exercise to the plan/i }))
    expect(onUpdateFormat).toHaveBeenCalledWith('classExercise', { include: true, details: 'kept' })
  })

  it('ticked: shows the details box and saves exactly what is typed, spaces included', () => {
    const { onUpdateFormat } = renderForm({
      formatOptions: { ...DEFAULT_FORMAT_OPTIONS, classExercise: { include: true, details: '' } },
    })
    const box = screen.getByLabelText(/your exercise/i)
    fireEvent.change(box, { target: { value: '5 questions ' } })
    // Trailing space survives: the field shows RAW text; cleaning happens only
    // when the prompt is built, otherwise every space after a word would vanish.
    expect(onUpdateFormat).toHaveBeenCalledWith('classExercise', { include: true, details: '5 questions ' })
  })

  it('shows the teacher\'s text back and a character counter', () => {
    renderForm({
      formatOptions: { ...DEFAULT_FORMAT_OPTIONS, classExercise: { include: true, details: 'Define gender' } },
    })
    expect(screen.getByLabelText(/your exercise/i)).toHaveValue('Define gender')
    expect(screen.getByText('13/600')).toBeInTheDocument()
  })

  it('explains where the exercise lands, per curriculum', () => {
    const { unmount } = renderForm({ curriculumMode: 'previous' })
    expect(screen.getByText(/adds a "class exercise" stage after development/i)).toBeInTheDocument()
    unmount()
    renderForm({ curriculumMode: 'cbc' })
    expect(screen.getByText(/exercise \/ assessment stage/i)).toBeInTheDocument()
  })
})

