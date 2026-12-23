/**
 * Behaviour tests for QuizSectionsEditor.jsx — the section/question editor
 * canvas shared by the quiz + past-paper studios.
 *
 * It's a large (2.7k-line) controlled component that was previously untested.
 * These cover the orchestration logic that is the editor's *own* (not a
 * child card's): the empty state, the Add-Question menu wiring, and the
 * ConfirmDialog-gated destructive actions (shuffle). The real, a11y-hardened
 * ConfirmDialog is kept so the confirm flow is exercised end-to-end; the
 * heavy per-question leaves (rich editor, AI assistant, diagrams) are stubbed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { emptyQuestion } from '../../../utils/quizSections.js'

// Heavy per-card leaves — stub so the editor mounts fast and self-contained.
// Editable stub: a textarea keyed by placeholder so the card-editing tests
// below can type into a question stem / option and see the card's onChange
// fire. The rich editor's real onChange hands back its value; we forward the
// textarea value, which is all the card's setOption/set() paths need.
vi.mock('./QuizRichField', () => ({
  default: ({ value, placeholder, onChange, onPastePlainText }) => (
    <textarea
      placeholder={placeholder || ''}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange?.(event.target.value)}
      // The real editor hands the clipboard's plain text to onPastePlainText
      // and inserts nothing when it answers true (RichEditor.paste.spec.jsx).
      onPaste={(event) => {
        if (onPastePlainText?.(event.clipboardData.getData('text/plain')) === true) event.preventDefault()
      }}
    />
  ),
}))
vi.mock('./QuestionAiAssistant.jsx', () => ({ default: () => null }))
// The topic review has its own spec; here it is a stub that applies one
// ticked topic so the editor's wiring (selection → onStandaloneChange) shows.
vi.mock('./AiTopicSuggestModal.jsx', () => ({
  default: ({ items, onApply }) => (
    <div role="dialog" aria-label="Suggested topics">
      {items.length} to review
      <button type="button" onClick={() => onApply([{ id: items[0].id, topic: 'Fractions' }])}>Use ticked</button>
    </div>
  ),
}))
vi.mock('../../../curriculum/diagrams/DiagramSvg.jsx', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramPicker.jsx', () => ({ default: () => null }))
vi.mock('../../../editor/RichContent', () => ({ default: () => null }))

import QuizSectionsEditor from './QuizSectionsEditor'

function standaloneSection(id, overrides = {}) {
  return { id, kind: 'standalone', question: emptyQuestion({ text: `Question ${id}`, ...overrides }) }
}

function passageSection(id, questions = [emptyQuestion({ localId: `${id}-q1`, text: `Question ${id}` })]) {
  return {
    id,
    kind: 'passage',
    passage: {
      localId: `${id}-p`,
      title: `Passage ${id}`,
      passageText: `Read passage ${id}.`,
      passageKind: 'comprehension',
      questions,
    },
  }
}

// Minimal required props: the editor reads many callbacks but tolerates
// undefined ones (they only fire on interaction). These are the ones our
// assertions exercise.
function renderEditor(props = {}) {
  return render(
    <QuizSectionsEditor
      sections={[]}
      parts={[]}
      quizContext={{ subject: 'Mathematics', grade: '5' }}
      questionNumbers={{}}
      totalQuestions={0}
      {...props}
    />,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('QuizSectionsEditor — empty state', () => {
  it('shows the default empty state when there are no sections', () => {
    renderEditor()
    expect(screen.getByText('No questions yet')).toBeInTheDocument()
    expect(
      screen.getByText('Click "Add Question" below to start building this quiz.'),
    ).toBeInTheDocument()
  })

  it('renders a custom empty-state title and description', () => {
    renderEditor({
      emptyStateTitle: 'Nothing here',
      emptyStateDescription: 'Import a past paper to begin.',
    })
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.getByText('Import a past paper to begin.')).toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — Add Question menu', () => {
  it('opens the menu and adds a standalone (multiple choice) question', () => {
    const onAddStandalone = vi.fn()
    renderEditor({ onAddStandalone })
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }))
    fireEvent.click(screen.getByText('Multiple Choice'))
    expect(onAddStandalone).toHaveBeenCalledTimes(1)
  })

  it('adds a comprehension passage from the menu', () => {
    const onAddPassage = vi.fn()
    renderEditor({ onAddPassage })
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }))
    fireEvent.click(screen.getByText('Comprehension Passage'))
    expect(onAddPassage).toHaveBeenCalledTimes(1)
  })
})

describe('QuizSectionsEditor — add many multiple-choice questions', () => {
  function openMenu(props) {
    renderEditor(props)
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }))
  }

  it('asks the parent ONCE for the whole run, with the count typed', () => {
    const onAddManyStandalone = vi.fn()
    openMenu({ onAddManyStandalone })
    fireEvent.change(screen.getByLabelText('Add many at once'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add 40 questions' }))
    expect(onAddManyStandalone).toHaveBeenCalledTimes(1)
    expect(onAddManyStandalone).toHaveBeenCalledWith({ count: 40, partId: null })
    // The menu closes, like every other Add Question choice.
    expect(screen.queryByLabelText('Add many at once')).toBeNull()
  })

  it('caps the count at 100 and refuses an empty or non-numeric one', () => {
    const onAddManyStandalone = vi.fn()
    openMenu({ onAddManyStandalone })
    const input = screen.getByLabelText('Add many at once')
    fireEvent.change(input, { target: { value: '' } })
    expect(screen.getByRole('button', { name: '+ Add questions' })).toBeDisabled()
    fireEvent.change(input, { target: { value: '0' } })
    expect(screen.getByRole('button', { name: '+ Add 1 question' })).toBeEnabled()
    fireEvent.change(input, { target: { value: '750' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add 100 questions' }))
    expect(onAddManyStandalone).toHaveBeenCalledWith({ count: 100, partId: null })
  })

  it('offers the quiz\'s Parts and sends the one chosen', () => {
    const onAddManyStandalone = vi.fn()
    openMenu({
      onAddManyStandalone,
      onAssignSectionToPart: vi.fn(),
      parts: [{ id: 'partA', title: 'QUESTIONS 1-15', order: 0 }, { id: 'partB', title: '', order: 1 }],
    })
    fireEvent.change(screen.getByLabelText('Where to add the questions'), { target: { value: 'partA' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add 10 questions' }))
    expect(onAddManyStandalone).toHaveBeenCalledWith({ count: 10, partId: 'partA' })
  })

  it('shows no Part picker without Parts, and no row at all when the parent has not wired it', () => {
    openMenu({ onAddManyStandalone: vi.fn() })
    expect(screen.queryByLabelText('Where to add the questions')).toBeNull()
    cleanup()
    openMenu({})
    expect(screen.queryByLabelText('Add many at once')).toBeNull()
  })
})

describe('QuizSectionsEditor — tick on the paper questions', () => {
  const tickPage = {
    imageUrl: 'https://example.com/p4.jpg',
    imageAlt: '',
    page: 4,
    zones: [{ x: 0.68, y: 0.2 }, { x: 0.83, y: 0.2 }, { x: 0.68, y: 0.38 }, { x: 0.83, y: 0.38 }],
    zoneSize: 0.062,
    zoneShape: 'circle',
  }
  function tickSection(extra = {}) {
    const section = standaloneSection('tick')
    section.question = {
      ...section.question,
      text: 'Question 8 — tick the correct answer on the paper.',
      type: 'mcq',
      options: ['A', 'B', 'C', 'D'],
      correctAnswer: 1,
      imageUrl: tickPage.imageUrl,
      tickPage,
      ...extra,
    }
    return section
  }
  const preview = () => screen.getByRole('region', { name: 'Tick on the paper question' })

  it('shows the page with one ring per option and marks the correct one', () => {
    renderEditor({ sections: [tickSection()], totalQuestions: 1 })
    const region = preview()
    expect(region.querySelector('img').getAttribute('src')).toBe(tickPage.imageUrl)
    expect(within(region).getByText('Answered on the page (page 4)')).toBeInTheDocument()
    expect(within(region).getByText('Correct answer: B')).toBeInTheDocument()
    const rings = within(region).getAllByRole('button', { name: /^Option / })
    expect(rings.map(r => r.getAttribute('aria-label'))).toEqual([
      'Option A', 'Option B, correct answer', 'Option C', 'Option D',
    ])
    expect(rings[1]).toHaveAttribute('aria-pressed', 'true')
    expect(rings[0].style.left).toBe('68%')
    expect(rings[0].style.top).toBe('20%')
  })

  it('tapping a ring makes that letter the correct answer', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [tickSection()], totalQuestions: 1, onStandaloneChange })
    fireEvent.click(within(preview()).getByRole('button', { name: 'Option D' }))
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'correctAnswer', 3)
    // Choosing the answer never rewrites the rings.
    expect(onStandaloneChange.mock.calls.some(call => call[1] === 'tickPage')).toBe(false)
  })

  it('hides the figure control while the figure is only the page repeated', () => {
    renderEditor({ sections: [tickSection()], totalQuestions: 1, onStandaloneCropFromPage: vi.fn() })
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Re-crop from paper' })).toBeNull()
  })

  it('offers no add/remove option and locks the question type', () => {
    renderEditor({ sections: [tickSection()], totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /Add option/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove option/ })).toBeNull()
    expect(screen.getByDisplayValue('MCQ (4 options)')).toBeDisabled()
  })

  it('says so when options and rings no longer agree', () => {
    renderEditor({ sections: [tickSection({ options: ['A', 'B', 'C'] })], totalQuestions: 1 })
    expect(within(preview()).getByRole('alert')).toHaveTextContent('3 options but 4 rings')
  })

  it('draws nothing extra on an ordinary question', () => {
    renderEditor({ sections: [standaloneSection('plain')], totalQuestions: 1 })
    expect(screen.queryByRole('region', { name: 'Tick on the paper question' })).toBeNull()
    expect(screen.getByDisplayValue('MCQ (4 options)')).not.toBeDisabled()
  })

  describe('editing the rings', () => {
    const patchesOf = mock => Object.fromEntries(mock.mock.calls.map(call => [call[1], call[2]]))
    function openEdit(props = {}) {
      const onStandaloneChange = vi.fn()
      renderEditor({ sections: [tickSection(props)], totalQuestions: 1, onStandaloneChange })
      fireEvent.click(within(preview()).getByRole('button', { name: 'Edit rings' }))
      return onStandaloneChange
    }

    it('keeps every ring absolutely positioned inline, so a focus rule cannot drop it into the page flow', () => {
      // The global `button:focus-visible { position: relative }` out-ranks the
      // `absolute` class; measured in a real browser by smoke:quiz-editor.
      renderEditor({ sections: [tickSection()], totalQuestions: 1 })
      const picking = within(preview()).getAllByRole('button', { name: /^Option / })
      expect(picking.length).toBeGreaterThan(1)
      picking.forEach(ring => expect(ring.style.position).toBe('absolute'))
      fireEvent.click(within(preview()).getByRole('button', { name: 'Edit rings' }))
      const moving = within(preview()).getAllByRole('button', { name: /^Move ring / })
      expect(moving.length).toBe(picking.length)
      moving.forEach(ring => expect(ring.style.position).toBe('absolute'))
    })

    it('is off until "Edit rings" is pressed, and Done turns it off again', () => {
      renderEditor({ sections: [tickSection()], totalQuestions: 1 })
      expect(within(preview()).queryByRole('button', { name: /Add ring/ })).toBeNull()
      fireEvent.click(within(preview()).getByRole('button', { name: 'Edit rings' }))
      expect(within(preview()).getByRole('button', { name: /Add ring/ })).toBeInTheDocument()
      expect(within(preview()).getByRole('button', { name: 'Move ring B, correct answer' })).toHaveTextContent('B')
      fireEvent.click(within(preview()).getByRole('button', { name: 'Done' }))
      expect(within(preview()).getByRole('button', { name: 'Option A' })).toBeInTheDocument()
    })

    it('an arrow key moves the selected ring one step and nothing else', () => {
      const onChange = openEdit()
      fireEvent.keyDown(within(preview()).getByRole('button', { name: 'Move ring A' }), { key: 'ArrowRight' })
      expect(onChange).toHaveBeenCalledTimes(1)
      const [, field, value] = onChange.mock.calls[0]
      expect(field).toBe('tickPage')
      expect(value.zones).toEqual([{ x: 0.685, y: 0.2 }, ...tickPage.zones.slice(1)])
    })

    it('in edit mode a click on a ring does not change the correct answer', () => {
      const onChange = openEdit()
      fireEvent.click(within(preview()).getByRole('button', { name: 'Move ring D' }))
      expect(onChange).not.toHaveBeenCalled()
    })

    it('dragging a ring writes its new place once, on release', () => {
      const onChange = openEdit()
      const ring = within(preview()).getByRole('button', { name: 'Move ring A' })
      ring.parentElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 })
      fireEvent.pointerDown(ring, { clientX: 272, clientY: 160, pointerId: 1 })
      fireEvent.pointerMove(ring, { clientX: 150, clientY: 300, pointerId: 1 })
      fireEvent.pointerMove(ring, { clientX: 100, clientY: 400, pointerId: 1 })
      expect(onChange).not.toHaveBeenCalled()
      fireEvent.pointerUp(ring, { clientX: 100, clientY: 400, pointerId: 1 })
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange.mock.calls[0][2].zones[0]).toEqual({ x: 0.25, y: 0.5 })
    })

    it('adding a ring adds its letter and keeps the answer', () => {
      const onChange = openEdit()
      fireEvent.click(within(preview()).getByRole('button', { name: /Add ring/ }))
      const patch = patchesOf(onChange)
      expect(patch.tickPage.zones).toHaveLength(5)
      expect(patch.options).toEqual(['A', 'B', 'C', 'D', 'E'])
      expect('correctAnswer' in patch).toBe(false)
    })

    it('removing a ring above the answer moves the answer with it', () => {
      const onChange = openEdit()
      fireEvent.click(within(preview()).getByRole('button', { name: 'Remove A' }))
      const patch = patchesOf(onChange)
      expect(patch.tickPage.zones).toEqual(tickPage.zones.slice(1))
      expect(patch.options).toEqual(['A', 'B', 'C'])
      expect(patch.correctAnswer).toBe(0)
    })

    it('the correct ring cannot be removed, and says why', () => {
      openEdit()
      const button = within(preview()).getByRole('button', { name: 'Remove B' })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('title', expect.stringContaining('Choose another correct answer first'))
    })

    it('stops at six rings and at two', () => {
      const six = [...tickPage.zones, { x: 0.3, y: 0.3 }, { x: 0.3, y: 0.5 }]
      openEdit({ tickPage: { ...tickPage, zones: six }, options: ['A', 'B', 'C', 'D', 'E', 'F'] })
      expect(within(preview()).getByRole('button', { name: /Add ring/ })).toBeDisabled()
    })

    it('keeps two rings at least', () => {
      openEdit({ tickPage: { ...tickPage, zones: tickPage.zones.slice(0, 2) }, options: ['A', 'B'], correctAnswer: 0 })
      expect(within(preview()).getByRole('button', { name: 'Remove B' })).toBeDisabled()
    })

    it('changes the shape and the size', () => {
      const onChange = openEdit()
      fireEvent.change(within(preview()).getByLabelText('Ring shape'), { target: { value: 'box' } })
      expect(onChange.mock.calls[0][2].zoneShape).toBe('box')
      fireEvent.change(within(preview()).getByLabelText('Ring size'), { target: { value: '0.1' } })
      expect(onChange.mock.calls[1][2].zoneSize).toBe(0.1)
    })

    it('works on a tick question inside a passage', () => {
      const onPassageQuestionChange = vi.fn()
      const question = { ...tickSection().question, localId: 'p-tick' }
      renderEditor({ sections: [passageSection('p', [question])], totalQuestions: 1, onPassageQuestionChange })
      fireEvent.click(within(preview()).getByRole('button', { name: 'Edit rings' }))
      fireEvent.keyDown(within(preview()).getByRole('button', { name: 'Move ring A' }), { key: 'ArrowDown' })
      const [s, q, field, value] = onPassageQuestionChange.mock.calls[0]
      expect([s, q, field]).toEqual([0, 0, 'tickPage'])
      expect(value.zones[0]).toEqual({ x: 0.68, y: 0.205 })
    })
  })

  it('shows the page on a tick question that sits inside a passage', () => {
    const onPassageQuestionChange = vi.fn()
    const question = { ...tickSection().question, localId: 'p-tick' }
    renderEditor({
      sections: [passageSection('p', [question])],
      totalQuestions: 1,
      onPassageQuestionChange,
    })
    fireEvent.click(within(preview()).getByRole('button', { name: 'Option A' }))
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'correctAnswer', 0)
  })
})

describe('QuizSectionsEditor — populated', () => {
  it('renders question cards instead of the empty state when sections exist', () => {
    renderEditor({
      sections: [standaloneSection('a'), standaloneSection('b')],
      totalQuestions: 2,
    })
    expect(screen.queryByText('No questions yet')).not.toBeInTheDocument()
    // The Add-Question affordance is still present below the cards.
    expect(screen.getByRole('button', { name: /Add Question/i })).toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — insert question between cards', () => {
  it('renders an insert affordance between cards and fires onInsertStandalone with the anchor + Part', () => {
    const onInsertStandalone = vi.fn()
    renderEditor({
      sections: [standaloneSection('a'), standaloneSection('b')],
      totalQuestions: 2,
      onInsertStandalone,
    })
    // One divider at the top of the (ungrouped) group + one after each card = 3.
    const inserts = screen.getAllByRole('button', { name: 'Insert a new question here' })
    expect(inserts).toHaveLength(3)
    // The divider after the first card inserts AFTER card 'a'.
    fireEvent.click(inserts[1])
    expect(onInsertStandalone).toHaveBeenCalledWith({ anchorId: 'a', mode: 'after', partId: null })
  })

  it('omits the insert affordances when the parent does not wire onInsertStandalone', () => {
    renderEditor({
      sections: [{ id: 'a', kind: 'standalone', question: emptyQuestion({ text: 'Q1' }) }],
      totalQuestions: 1,
    })
    expect(screen.queryByRole('button', { name: 'Insert a new question here' })).not.toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — shuffle confirm flow', () => {
  it('requires confirmation before shuffling and then calls onShuffleSections', () => {
    const onShuffleSections = vi.fn()
    renderEditor({
      sections: [standaloneSection('a'), standaloneSection('b')],
      totalQuestions: 2,
      onShuffleSections,
    })
    // Clicking shuffle opens the confirm dialog rather than firing immediately.
    fireEvent.click(screen.getByRole('button', { name: /Shuffle questions/i }))
    expect(onShuffleSections).not.toHaveBeenCalled()
    expect(screen.getByText('Shuffle the order of all questions?')).toBeInTheDocument()
    // Confirming fires the callback.
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }))
    expect(onShuffleSections).toHaveBeenCalledTimes(1)
  })

  it('does not offer shuffle with fewer than two questions', () => {
    renderEditor({
      sections: [standaloneSection('a')],
      totalQuestions: 1,
      onShuffleSections: vi.fn(),
    })
    expect(screen.queryByRole('button', { name: /Shuffle questions/i })).not.toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — editing a question card', () => {
  // A ready-to-edit standalone MCQ: four filled options, A currently correct.
  function mcqSection(id = 'a') {
    return standaloneSection(id, {
      type: 'mcq',
      options: ['Lusaka', 'Ndola', 'Kitwe', 'Livingstone'],
      correctAnswer: 0,
    })
  }

  it('marks a different option as correct via onStandaloneChange', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [mcqSection()], totalQuestions: 1, onStandaloneChange })
    // Option C (index 2) — the radio is labelled by its letter.
    fireEvent.click(screen.getByLabelText('Mark option C as correct'))
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'correctAnswer', 2)
  })

  it('edits an option\'s text via onStandaloneChange', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [mcqSection()], totalQuestions: 1, onStandaloneChange })
    fireEvent.change(screen.getByPlaceholderText('Option B'), { target: { value: 'Kabwe' } })
    // setOption rebuilds the options array with B replaced.
    expect(onStandaloneChange).toHaveBeenCalledWith(
      0,
      'options',
      ['Lusaka', 'Kabwe', 'Kitwe', 'Livingstone'],
    )
  })

  it('adds a 4th option to an imported question that arrived with 3', () => {
    const onStandaloneChange = vi.fn()
    const section = standaloneSection('a', { type: 'mcq', options: ['Lusaka', 'Ndola', 'Kitwe'], correctAnswer: 1 })
    renderEditor({ sections: [section], totalQuestions: 1, onStandaloneChange })
    fireEvent.click(screen.getByRole('button', { name: /Add option D/ }))
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'options', ['Lusaka', 'Ndola', 'Kitwe', ''])
    // Appending never moves the answer.
    expect(onStandaloneChange).not.toHaveBeenCalledWith(0, 'correctAnswer', expect.anything())
  })

  it('removing an option above the answer moves the answer with its option', () => {
    const onStandaloneChange = vi.fn()
    const section = standaloneSection('a', {
      type: 'mcq',
      options: ['Lusaka', 'Ndola', 'Kitwe', 'Livingstone'],
      correctAnswer: 2,
    })
    renderEditor({ sections: [section], totalQuestions: 1, onStandaloneChange })
    fireEvent.click(screen.getByRole('button', { name: 'Remove option A' }))
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'options', ['Ndola', 'Kitwe', 'Livingstone'])
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'correctAnswer', 1)
  })

  it('will not remove the option marked correct', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [mcqSection()], totalQuestions: 1, onStandaloneChange })
    const removeCorrect = screen.getByRole('button', { name: 'Remove option A' })
    expect(removeCorrect).toBeDisabled()
    fireEvent.click(removeCorrect)
    expect(onStandaloneChange).not.toHaveBeenCalled()
  })

  it('stops offering options past 6 and removal at 2, and offers neither on true/false', () => {
    const six = standaloneSection('a', { type: 'mcq', options: ['a', 'b', 'c', 'd', 'e', 'f'], correctAnswer: 0 })
    const { unmount } = renderEditor({ sections: [six], totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /Add option/ })).not.toBeInTheDocument()
    // The fifth and sixth options are lettered, not "undefined".
    expect(screen.getByLabelText('Mark option F as correct')).toBeInTheDocument()
    unmount()

    const two = standaloneSection('b', { type: 'mcq', options: ['a', 'b'], correctAnswer: 0 })
    const second = renderEditor({ sections: [two], totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /Remove option/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add option C/ })).toBeInTheDocument()
    second.unmount()

    const tf = standaloneSection('c', { type: 'tf', options: ['True', 'False'], correctAnswer: 0 })
    renderEditor({ sections: [tf], totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /Add option/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove option/ })).not.toBeInTheDocument()
  })

  it('removes a question via onStandaloneRemove', () => {
    const onStandaloneRemove = vi.fn()
    renderEditor({ sections: [mcqSection()], totalQuestions: 1, onStandaloneRemove })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onStandaloneRemove).toHaveBeenCalledWith(0)
  })

  it('bulk-deletes selected questions behind a confirm dialog', () => {
    const onStandaloneRemove = vi.fn()
    renderEditor({
      sections: [mcqSection('a'), mcqSection('b')],
      totalQuestions: 2,
      onStandaloneRemove,
    })
    // Select the first question, then hit the bulk Delete affordance.
    fireEvent.click(screen.getByLabelText('Select question 1'))
    fireEvent.click(screen.getByRole('button', { name: /Delete 1/ }))
    // Nothing deleted until the confirm dialog is accepted.
    expect(onStandaloneRemove).not.toHaveBeenCalled()
    expect(screen.getByText('Delete 1 selected question?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onStandaloneRemove).toHaveBeenCalledWith(0)
  })
})

describe('QuizSectionsEditor — editing passage questions', () => {
  it('lets passage questions change type with the same presets as standalone questions', () => {
    const onPassageQuestionChange = vi.fn()
    const question = emptyQuestion({
      localId: 'passage-q1',
      text: 'What is the main idea?',
      type: 'mcq',
      subtype: 'spelling',
      options: ['A', 'B', 'C', 'D'],
      correctAnswer: 0,
    })
    renderEditor({
      sections: [passageSection('p1', [question])],
      questionNumbers: { 'passage-q1': 1 },
      totalQuestions: 1,
      onPassageQuestionChange,
    })

    fireEvent.change(screen.getByDisplayValue('MCQ (4 options)'), {
      target: { value: 'short_answer' },
    })

    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'type', 'short_answer')
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'options', [])
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'correctAnswer', '')
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'subtype', null)
  })
})

describe('QuizSectionsEditor — option count on a passage question', () => {
  it('adds and removes options through onPassageQuestionChange', () => {
    const onPassageQuestionChange = vi.fn()
    const question = emptyQuestion({
      localId: 'p-q1',
      text: 'Who wrote it?',
      type: 'mcq',
      options: ['Chanda', 'Mutale', 'Bwalya'],
      correctAnswer: 2,
    })
    renderEditor({
      sections: [passageSection('p', [question])],
      totalQuestions: 1,
      onPassageQuestionChange,
    })
    fireEvent.click(screen.getByRole('button', { name: /Add option D/ }))
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'options', ['Chanda', 'Mutale', 'Bwalya', ''])
    fireEvent.click(screen.getByRole('button', { name: 'Remove option B' }))
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'options', ['Chanda', 'Bwalya'])
    expect(onPassageQuestionChange).toHaveBeenCalledWith(0, 0, 'correctAnswer', 1)
  })
})

describe('QuizSectionsEditor — cropping a map from the source paper', () => {
  function mapSection(imageUrl = '') {
    const s = passageSection('m1')
    s.passage = { ...s.passage, passageKind: 'map', passageText: '', imageUrl }
    return s
  }

  it('offers "Crop from paper" on a hand-added map that has no known source page', () => {
    const onPassageCropFromPage = vi.fn()
    renderEditor({ sections: [mapSection()], onPassageCropFromPage })
    fireEvent.click(screen.getByRole('button', { name: /Crop from paper/ }))
    expect(onPassageCropFromPage).toHaveBeenCalledTimes(1)
    expect(onPassageCropFromPage.mock.calls[0][0]).toBe(0)
  })

  it('offers "Re-crop from paper" to re-crop a map that already has an image', () => {
    const onPassageCropFromPage = vi.fn()
    renderEditor({ sections: [mapSection('https://example.com/map.png')], onPassageCropFromPage })
    fireEvent.click(screen.getByRole('button', { name: /Re-crop from paper/ }))
    expect(onPassageCropFromPage).toHaveBeenCalledTimes(1)
  })

  it('offers "Re-crop from paper" beside Replace and Remove on a question picture', () => {
    const onStandaloneCropFromPage = vi.fn()
    const section = standaloneSection('with-pic')
    section.question = { ...section.question, imageUrl: 'https://example.com/fig.png' }
    const { container } = renderEditor({ sections: [section], onStandaloneCropFromPage })
    const frame = container.querySelector('img[src="https://example.com/fig.png"]').parentElement
    expect(within(frame).getByRole('button', { name: 'Replace' })).toBeInTheDocument()
    expect(within(frame).getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    fireEvent.click(within(frame).getByRole('button', { name: 'Re-crop from paper' }))
    expect(onStandaloneCropFromPage).toHaveBeenCalledTimes(1)
    expect(onStandaloneCropFromPage.mock.calls[0][0]).toBe(0)
  })

  it('keeps the current picture on screen while its replacement uploads', () => {
    const section = standaloneSection('swapping')
    section.question = {
      ...section.question,
      imageUrl: 'https://example.com/old.png',
      imageUploading: true,
      imageUploadStep: 'uploading',
    }
    const { container } = renderEditor({ sections: [section], onStandaloneCropFromPage: vi.fn() })
    const frame = container.querySelector('img[src="https://example.com/old.png"]').parentElement
    expect(within(frame).getByRole('status')).toHaveTextContent(/Uploading the new picture/)
    // Nothing to press on the picture while the swap is in flight.
    expect(within(frame).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Re-crop from paper' })).toBeNull()
  })

  it('shows the plain progress card when a first picture uploads', () => {
    const section = standaloneSection('first-pic')
    section.question = { ...section.question, imageUrl: '', imageUploading: true, imageUploadStep: 'uploading' }
    renderEditor({ sections: [section] })
    expect(screen.getByText('Uploading...')).toBeInTheDocument()
    expect(screen.queryByText(/This one stays/)).toBeNull()
  })

  it('offers "Crop from paper" under each option and says which option was asked for', () => {
    const onStandaloneOptionCropFromPage = vi.fn()
    const section = standaloneSection('pic-options')
    renderEditor({
      sections: [section],
      onStandaloneOptionImageUpload: vi.fn(),
      onStandaloneOptionCropFromPage,
    })
    expect(screen.getAllByRole('button', { name: /Crop option [A-D] picture from the paper/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Crop option C picture from the paper' }))
    expect(onStandaloneOptionCropFromPage).toHaveBeenCalledTimes(1)
    expect(onStandaloneOptionCropFromPage.mock.calls[0].slice(0, 2)).toEqual([0, 2])
    expect(onStandaloneOptionCropFromPage.mock.calls[0][2]).toBe(section.question)
  })

  it('offers it beside Replace on an option that already has a picture', () => {
    const onStandaloneOptionCropFromPage = vi.fn()
    const section = standaloneSection('pic-set')
    section.question = {
      ...section.question,
      optionMedia: [null, { imageUrl: 'https://example.com/opt-b.png', alt: 'B' }, null, null],
    }
    const { container } = renderEditor({
      sections: [section],
      onStandaloneOptionImageUpload: vi.fn(),
      onStandaloneOptionCropFromPage,
    })
    const frame = container.querySelector('img[src="https://example.com/opt-b.png"]').parentElement
    expect(within(frame).getByRole('button', { name: 'Replace' })).toBeInTheDocument()
    fireEvent.click(within(frame).getByRole('button', { name: 'Crop option B picture from the paper' }))
    expect(onStandaloneOptionCropFromPage.mock.calls[0].slice(0, 2)).toEqual([0, 1])
  })

  it('offers it on a question under a passage, with the question index', () => {
    const onPassageQuestionOptionCropFromPage = vi.fn()
    renderEditor({
      sections: [passageSection('story')],
      onPassageQuestionOptionImageUpload: vi.fn(),
      onPassageQuestionOptionCropFromPage,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crop option B picture from the paper' }))
    expect(onPassageQuestionOptionCropFromPage.mock.calls[0].slice(0, 3)).toEqual([0, 0, 1])
  })

  it('offers no option crop when the quiz is not linked to a paper', () => {
    renderEditor({ sections: [standaloneSection('unlinked')], onStandaloneOptionImageUpload: vi.fn() })
    expect(screen.queryByRole('button', { name: /picture from the paper/ })).toBeNull()
  })

  it('offers no paper crop when the quiz is not linked to a paper', () => {
    renderEditor({ sections: [mapSection()] })
    expect(screen.queryByRole('button', { name: /Crop from paper/ })).toBeNull()
  })

  it('offers "Crop from paper" on a hand-added question that has no known source page', () => {
    const onStandaloneCropFromPage = vi.fn()
    renderEditor({ sections: [standaloneSection('hand-added')], onStandaloneCropFromPage })
    fireEvent.click(screen.getByRole('button', { name: /Crop from paper/ }))
    expect(onStandaloneCropFromPage).toHaveBeenCalledTimes(1)
    expect(onStandaloneCropFromPage.mock.calls[0][0]).toBe(0)
  })
})

describe('QuizSectionsEditor — AI topic suggestions', () => {
  it('opens the review for the selected questions and writes only what is applied', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({
      sections: [standaloneSection('a'), standaloneSection('b')],
      totalQuestions: 2,
      onStandaloneChange,
    })
    fireEvent.click(screen.getByLabelText('Select question 2'))
    fireEvent.click(screen.getByRole('button', { name: /Suggest topics/ }))
    expect(screen.getByRole('dialog', { name: 'Suggested topics' })).toHaveTextContent('1 to review')
    expect(onStandaloneChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Use ticked' }))
    expect(onStandaloneChange).toHaveBeenCalledWith(1, 'topic', 'Fractions')
    expect(screen.queryByRole('dialog', { name: 'Suggested topics' })).not.toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — pasting a whole question into Question Text', () => {
  const PASTED = '12. Which gas do plants take in?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen\nAnswer: B'
  const blankMcq = (overrides = {}) => ({
    id: 's1',
    kind: 'standalone',
    question: emptyQuestion({ type: 'mcq', text: '', options: ['', '', '', ''], correctAnswer: 0, ...overrides }),
  })
  const paste = (text) => fireEvent.paste(screen.getByPlaceholderText('Write your question here...'), {
    clipboardData: { getData: () => text },
  })

  it('fills the stem and the options, marks the answer, and offers Undo', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [blankMcq()], totalQuestions: 1, onStandaloneChange })

    paste(PASTED)

    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'text', 'Which gas do plants take in?')
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'options', ['Oxygen', 'Carbon dioxide', 'Nitrogen'])
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'correctAnswer', 1)
    expect(screen.getByRole('status').textContent).toContain('Split into the question and 3 options.')

    onStandaloneChange.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'text', '')
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'options', ['', '', '', ''])
    expect(onStandaloneChange).toHaveBeenCalledWith(0, 'correctAnswer', 0)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('leaves a question that already has something in it alone', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({
      sections: [blankMcq({ text: '', options: ['', 'Ndola', '', ''] })],
      totalQuestions: 1,
      onStandaloneChange,
    })

    paste(PASTED)

    expect(onStandaloneChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('leaves ordinary text to the editor', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [blankMcq()], totalQuestions: 1, onStandaloneChange })

    paste('Plants make food in their leaves.')

    expect(onStandaloneChange).not.toHaveBeenCalled()
  })

  it('drops the Undo offer once the teacher edits the question', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({ sections: [blankMcq()], totalQuestions: 1, onStandaloneChange })

    paste(PASTED)
    fireEvent.change(screen.getByPlaceholderText('Option A'), { target: { value: 'Air' } })

    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})

describe('QuizSectionsEditor — collapsing question cards', () => {
  function filled(id, overrides = {}) {
    return standaloneSection(id, {
      type: 'mcq',
      options: ['Lusaka', 'Ndola', 'Kitwe', 'Livingstone'],
      correctAnswer: 1,
      marks: 2,
      ...overrides,
    })
  }
  const numbers = sections => Object.fromEntries(
    sections.map((section, index) => [section.question.localId, index + 1]),
  )
  function renderThree(extra = {}) {
    const sections = [filled('a'), filled('b'), standaloneSection('c', { text: '', options: ['', '', '', ''] })]
    const utils = renderEditor({ sections, questionNumbers: numbers(sections), totalQuestions: 3, ...extra })
    return { sections, ...utils }
  }

  it('folds one card to a row with its text, answer and marks, and opens it again', () => {
    renderThree()
    expect(screen.getAllByPlaceholderText('Option A')).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse question 1' }))

    // The card's editors are gone; its summary row is there instead.
    expect(screen.getAllByPlaceholderText('Option A')).toHaveLength(2)
    const row = document.querySelector('[data-question-collapsed="true"]')
    expect(row).not.toBeNull()
    expect(within(row).getByText('Question a')).toBeInTheDocument()
    expect(within(row).getByText('Answer: B')).toBeInTheDocument()
    expect(within(row).getByText('2 marks')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 question cards collapsed.')

    fireEvent.click(screen.getByRole('button', { name: 'Expand question 1' }))
    expect(screen.getAllByPlaceholderText('Option A')).toHaveLength(3)
    expect(document.querySelector('[data-question-collapsed="true"]')).toBeNull()
  })

  it('tapping the row text opens the card too', () => {
    renderThree()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse question 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Question b' }))
    expect(document.querySelector('[data-question-collapsed="true"]')).toBeNull()
  })

  it('"Collapse finished" leaves an empty card and a card with something to fix open', () => {
    const { sections } = renderThree({})
    cleanup()
    renderEditor({
      sections,
      questionNumbers: numbers(sections),
      totalQuestions: 3,
      issueCountsByLocalId: new Map([[sections[1].question.localId, 1]]),
    })
    fireEvent.click(screen.getByRole('button', { name: /^Collapse finished \(1\)$/ }))
    const rows = document.querySelectorAll('[data-question-collapsed="true"]')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Question a')).toBeInTheDocument()
    // Nothing finished is left open, so the button has nothing more to do.
    expect(screen.getByRole('button', { name: 'Collapse finished' })).toBeDisabled()
  })

  it('"Collapse all" and "Expand all" do what they say; a collapsed card still shows what is owed', () => {
    const { sections } = renderThree()
    cleanup()
    renderEditor({
      sections,
      questionNumbers: numbers(sections),
      totalQuestions: 3,
      issueCountsByLocalId: new Map([[sections[2].question.localId, 3]]),
    })
    expect(screen.getByRole('button', { name: 'Expand all' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
    const rows = document.querySelectorAll('[data-question-collapsed="true"]')
    expect(rows).toHaveLength(3)
    expect(within(rows[2]).getByText('No question text yet')).toBeInTheDocument()
    expect(within(rows[2]).getByText('3 to fix')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(document.querySelector('[data-question-collapsed="true"]')).toBeNull()
  })

  it('a collapsed card keeps select, move and remove', () => {
    const onStandaloneMove = vi.fn()
    const onStandaloneRemove = vi.fn()
    renderThree({ onStandaloneMove, onStandaloneRemove })
    fireEvent.click(screen.getByRole('button', { name: 'Collapse question 2' }))
    const row = document.querySelector('[data-question-collapsed="true"]')

    fireEvent.click(within(row).getByRole('button', { name: 'Move question 2 up' }))
    expect(onStandaloneMove).toHaveBeenCalledWith(1, -1)
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }))
    expect(onStandaloneRemove).toHaveBeenCalledWith(1)
    fireEvent.click(within(row).getByLabelText('Select question 2'))
    expect(within(row).getByLabelText('Select question 2')).toBeChecked()
  })

  it('a jump opens the collapsed card it points at, once per request', () => {
    const { sections, rerender } = renderThree()
    const props = { sections, parts: [], quizContext: {}, questionNumbers: numbers(sections), totalQuestions: 3 }
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
    expect(document.querySelectorAll('[data-question-collapsed="true"]')).toHaveLength(3)

    const request = { localId: sections[1].question.localId }
    rerender(<QuizSectionsEditor {...props} revealQuestion={request} />)
    expect(document.querySelectorAll('[data-question-collapsed="true"]')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Collapse question 2' })).toBeInTheDocument()

    // The same request does not re-open a card the admin folds again.
    fireEvent.click(screen.getByRole('button', { name: 'Collapse question 2' }))
    rerender(<QuizSectionsEditor {...props} revealQuestion={request} />)
    expect(document.querySelectorAll('[data-question-collapsed="true"]')).toHaveLength(3)
  })

  it('a new question starts open, and one card alone gets no collapse buttons above the list', () => {
    const one = [filled('a')]
    const { rerender } = renderEditor({ sections: one, questionNumbers: numbers(one), totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: 'Collapse all' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Collapse question 1' }))
    const two = [...one, filled('b')]
    rerender(
      <QuizSectionsEditor sections={two} parts={[]} quizContext={{}} questionNumbers={numbers(two)} totalQuestions={2} />,
    )
    expect(document.querySelectorAll('[data-question-collapsed="true"]')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Collapse question 2' })).toBeInTheDocument()
  })

  it('a passage keeps its own Collapse and gets none of this', () => {
    const sections = [passageSection('p')]
    renderEditor({ sections, questionNumbers: { 'p-q1': 1 }, totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /Collapse question/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Collapse' })).toBeInTheDocument()
  })
})

describe('QuizSectionsEditor — "Show on paper"', () => {
  const withPage = id => standaloneSection(id, { localId: `${id}-q`, figureMeta: { sourcePage: 6 } })

  it('a question with a known page offers it and hands the page over', () => {
    const onShowOnPaper = vi.fn()
    const sections = [withPage('a'), standaloneSection('b', { localId: 'b-q' })]
    renderEditor({ sections, questionNumbers: { 'a-q': 1, 'b-q': 2 }, totalQuestions: 2, onShowOnPaper })
    // Only the question with a page gets the link.
    const links = screen.getAllByRole('button', { name: /Show page \d+ on the paper/ })
    expect(links).toHaveLength(1)
    fireEvent.click(links[0])
    expect(onShowOnPaper).toHaveBeenCalledWith(6)
  })

  it('a question under a passage offers it too', () => {
    const onShowOnPaper = vi.fn()
    const sections = [passageSection('p', [emptyQuestion({ localId: 'p-q1', text: 'Under passage', sourcePage: 4 })])]
    renderEditor({ sections, questionNumbers: { 'p-q1': 1 }, totalQuestions: 1, onShowOnPaper })
    fireEvent.click(screen.getByRole('button', { name: 'Show page 4 on the paper' }))
    expect(onShowOnPaper).toHaveBeenCalledWith(4)
  })

  it('nothing is offered when the page has no paper panel to turn', () => {
    const sections = [withPage('a')]
    renderEditor({ sections, questionNumbers: { 'a-q': 1 }, totalQuestions: 1 })
    expect(screen.queryByRole('button', { name: /on the paper/ })).toBeNull()
  })
})

describe('QuizSectionsEditor — cards that showed or moved the wrong thing', () => {
  it('↑/↓ stop at the ends of a Part, not of the whole list', () => {
    const onStandaloneMove = vi.fn()
    renderEditor({
      sections: [
        standaloneSection('a', { partId: 'p1' }),
        standaloneSection('b', { partId: 'p2' }),
        standaloneSection('c', { partId: 'p1' }),
      ],
      parts: [{ id: 'p1', order: 0, title: '' }, { id: 'p2', order: 1, title: '' }],
      questionNumbers: {},
      totalQuestions: 3,
      onStandaloneMove,
    })
    expect(screen.getByRole('button', { name: 'Move question 2 up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move question 2 down' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move question 1 down' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Move question 3 down' })).toBeDisabled()
  })

  it('a word bank keeps the comma and space being typed, and stays when emptied', () => {
    const onStandaloneChange = vi.fn()
    renderEditor({
      sections: [standaloneSection('a', { type: 'fill_blanks', options: [], correctAnswer: '', statements: [], wordBank: ['soap'] })],
      totalQuestions: 1,
      onStandaloneChange,
    })
    const box = screen.getByLabelText('Word bank')
    fireEvent.change(box, { target: { value: 'soap, ' } })
    expect(onStandaloneChange).toHaveBeenLastCalledWith(0, 'wordBank', ['soap'])
    expect(box.value).toBe('soap, ')
  })

  it('a passage question numbers itself in the quiz and in the passage', () => {
    const qs = [1, 2].map(n => emptyQuestion({ localId: `q${n}`, text: `T${n}` }))
    renderEditor({ sections: [passageSection('p', qs)], questionNumbers: { q1: 32, q2: 33 }, totalQuestions: 40 })
    expect(screen.getByText('Q32 · 1 of 2 in this passage')).toBeInTheDocument()
  })

  it('a passage question offers only the types its card can edit, with a box for each', () => {
    renderEditor({
      sections: [passageSection('p', [emptyQuestion({ localId: 'q1', type: 'short_answer', options: [], correctAnswer: 'soap' })])],
      totalQuestions: 1,
    })
    const types = screen.getByDisplayValue('Short Answer')
    expect([...types.options].map(o => o.value)).toEqual(['mcq', 'tf', 'short_answer'])
    expect(screen.getByDisplayValue('soap')).toBeInTheDocument()
  })

  it('a True/False passage question shows its two fixed labels', () => {
    renderEditor({
      sections: [passageSection('p', [emptyQuestion({ localId: 'q1', type: 'tf', options: ['True', 'False'] })])],
      totalQuestions: 1,
    })
    expect(screen.getByDisplayValue('True')).toBeDisabled()
    expect(screen.getByDisplayValue('False')).toBeDisabled()
  })

  it('a spelling question shows the words of options written in the rich editor', () => {
    const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    renderEditor({
      sections: [standaloneSection('a', { subtype: 'spelling', options: [doc('receive'), '<p>recieve</p>'] })],
      totalQuestions: 1,
    })
    expect(screen.getByDisplayValue('receive')).toBeInTheDocument()
    expect(screen.getByDisplayValue('recieve')).toBeInTheDocument()
  })
})
