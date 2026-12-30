/**
 * The builder's toolbar.
 *
 * It was two rows of chips — four view links plus nine tools, every one the
 * same size and weight, with the destructive "Clear all" sitting immediately
 * beside "Save to library". These tests pin the three things that change makes
 * true: one row, the tools behind one menu, and Clear all reachable only by
 * opening the overflow AND confirming.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { BuilderView } from './AssessmentBuilderView.jsx'

// The canvas below the toolbar drags in the whole editor stack; this spec is
// about the bar, so the blocks are stubbed out.
vi.mock('./AssessmentBlocks', () => ({
  HeaderBlock: () => <div data-testid="header-block" />,
  InstructionsBlock: () => null,
  SectionBlock: () => null,
  FooterBlock: () => null,
}))
vi.mock('./MathsRichField.jsx', () => ({
  MathsEditingProvider: ({ children }) => children,
  default: () => null,
}))
vi.mock('./AssessmentQuestionEditors', () => ({ toEditableText: (v) => (typeof v === 'string' ? v : '') }))
vi.mock('../../../services/quizImport/documentQuizImporter', () => ({ QUIZ_DOCUMENT_ACCEPT: '.doc,.pdf' }))
vi.mock('./studioIcons', () => ({ default: () => null }))

const form = { grade: '4', subject: 'Mathematics', ungroupedOrder: 0 }

function renderBar(props = {}) {
  const handlers = {
    onAddBlock: vi.fn(),
    onClearAll: vi.fn(),
    onShowTemplates: vi.fn(),
    onCreatePaper: vi.fn(),
    onOpenBank: vi.fn(),
    onVerifyPaper: vi.fn(),
    onOpenDiagramFix: vi.fn(),
    onOpenAi: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onImportDocument: vi.fn(),
  }
  render(
    <BuilderView
      form={form}
      setF={vi.fn()}
      sections={[{ id: 's1', kind: 'standalone', question: { localId: 'q1', text: 'Hello', marks: 1 } }]}
      parts={[]}
      questionNumbers={{ q1: 1 }}
      questionCount={1}
      totalMarks={1}
      pagination={{ label: '2 pages', status: 'ready', pageCount: 2 }}
      canUndo
      canRedo
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

const openTools = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }))
  return screen.getByRole('menu')
}
const openOverflow = () => {
  fireEvent.click(screen.getByRole('button', { name: /more paper actions/i }))
  return screen.getByRole('menu')
}

describe('BuilderView — one toolbar row', () => {
  it('carries no view navigation of its own — the page draws one tab row', () => {
    // It used to hold a segmented "Builder / Preview / Key / Spec" control, a
    // second copy of what the bottom dock did, under different names.
    renderBar()
    expect(screen.queryByRole('group', { name: 'Paper view' })).toBeNull()
    for (const name of ['Builder', 'Preview', 'Key', 'Spec']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('Add is in the toolbar and opens the block picker at the end of the paper', () => {
    // It was a round button floating over the last question.
    const onAddBlock = vi.fn()
    renderBar({ onAddBlock })
    fireEvent.click(screen.getByRole('button', { name: 'Add a block' }))
    expect(onAddBlock).toHaveBeenCalledWith(null)
  })

  it('the nine tool chips are one menu', () => {
    const { onShowTemplates } = renderBar()
    const menu = openTools()
    const labels = within(menu).getAllByRole('menuitem').map(i => i.textContent.trim())
    expect(labels).toEqual([
      'Templates', 'Create with AI', 'Question bank', 'Import paper',
      'Check paper', 'Diagrams', 'More AI',
    ])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Templates' }))
    expect(onShowTemplates).toHaveBeenCalled()
  })

  it('undo and redo live here now, not in the app bar', () => {
    const { onUndo, onRedo } = renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect(onUndo).toHaveBeenCalled()
    expect(onRedo).toHaveBeenCalled()
  })

  it('Clear all is not a control on the surface any more', () => {
    // It used to be a chip one position away from "Save to library".
    const { onClearAll } = renderBar()
    expect(screen.queryByRole('button', { name: /^Clear all$/ })).toBeNull()
    expect(onClearAll).not.toHaveBeenCalled()
  })

  it('reaching Clear all takes the overflow, and then it only ASKS', () => {
    const { onClearAll } = renderBar()
    const menu = openOverflow()
    fireEvent.click(within(menu).getByRole('menuitem', { name: /clear all questions/i }))
    // The ellipsis in the label is the promise: this opens the studio's
    // confirm dialog, it does not clear anything. That is the pattern
    // ActionMenu documents for every danger item — the caller owns the confirm.
    expect(onClearAll).toHaveBeenCalledTimes(1)
  })

  it('an empty paper cannot clear itself', () => {
    renderBar({
      sections: [{ id: 's1', kind: 'standalone', question: { localId: 'q1', text: '', correctAnswer: 0 } }],
    })
    const menu = openOverflow()
    expect(within(menu).getByRole('menuitem', { name: /clear all questions/i })).toBeDisabled()
  })

  it('the page count is reported as measured, never guessed', () => {
    renderBar({ pagination: null })
    expect(screen.getByText(/Calculating pages…/)).toBeInTheDocument()
  })

  it('the timing note is handed to the header, not stacked with the warnings', () => {
    // Two renderers for one fact is how it ends up on screen twice, or lost
    // when the header collapses.
    renderBar({
      warnings: [
        { key: 'timing-under', severity: 'info', message: 'Estimated ~1 min — well under the 60 min allowed.' },
        { key: 'marks-mismatch', severity: 'warn', message: 'Section A marks do not add up.' },
      ],
    })
    expect(screen.getByText('Section A marks do not add up.')).toBeInTheDocument()
    expect(screen.queryByText(/Estimated ~1 min/)).toBeNull()
  })
})

describe('BuilderView — the status chip says what is left to do', () => {
  const blocked = { status: 'blocked', blockerCount: 45, advisoryCount: 0 }
  const blankSections = (n) => Array.from({ length: n }, (_, i) => ({
    id: `s${i}`, kind: 'standalone', question: { localId: `q${i}`, text: '', options: ['', '', '', ''], correctAnswer: 0 },
  }))

  it('questions nobody has started are "to write", not dozens of things "to fix"', () => {
    // A template of fifteen blank questions used to open on "45 to fix".
    renderBar({ sections: blankSections(15), health: blocked, progress: { questionCount: 15, toWrite: 15, toFix: 0 } })
    const chip = screen.getByRole('button', { name: '15 to write' })
    expect(chip.className).toContain('write')
    expect(chip.className).not.toContain('blocked')
    expect(screen.queryByText(/to fix/)).toBeNull()
  })

  it('a problem on a started question is "to fix", shown before what is left to write', () => {
    renderBar({ health: { ...blocked, blockerCount: 4 }, progress: { questionCount: 2, toWrite: 1, toFix: 1 } })
    const chip = screen.getByRole('button', { name: '1 to fix · 1 to write' })
    expect(chip.className).toContain('blocked')
  })

  it('the untouched starter paper says "1 to write" and nothing about fixing', () => {
    renderBar({
      sections: blankSections(1),
      health: { ...blocked, blockerCount: 6 },
      progress: { questionCount: 1, toWrite: 1, toFix: 3 },
    })
    expect(screen.getByRole('button', { name: '1 to write' })).toBeInTheDocument()
    expect(screen.queryByText(/to fix/)).toBeNull()
  })

  it('the chip still opens the full checklist', () => {
    const onShowHealth = vi.fn()
    renderBar({ health: blocked, progress: { questionCount: 1, toWrite: 0, toFix: 2 }, onShowHealth })
    fireEvent.click(screen.getByRole('button', { name: '2 to fix' }))
    expect(onShowHealth).toHaveBeenCalled()
  })

  it('without a progress summary it falls back to the blocker count', () => {
    renderBar({ health: { ...blocked, blockerCount: 3 } })
    expect(screen.getByRole('button', { name: '3 to fix' })).toBeInTheDocument()
  })
})

describe('BuilderView — "Add another question"', () => {
  it('sits under the last block and hands back where the paper ends', () => {
    const onAddQuestion = vi.fn()
    renderBar({
      onAddQuestion,
      sections: [
        { id: 's1', kind: 'standalone', question: { localId: 'q1', text: 'One', marks: 1 } },
        { id: 's2', kind: 'standalone', question: { localId: 'q2', text: 'Two', marks: 1 } },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Add another question/ }))
    expect(onAddQuestion).toHaveBeenCalledWith(1)
  })

  it('"Add a different block" opens the picker after the last block', () => {
    const onAddBlock = vi.fn()
    renderBar({ onAddBlock, onAddQuestion: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Add a different block' }))
    // The second argument is the Part that spot is in: none on this paper.
    expect(onAddBlock).toHaveBeenCalledWith(0, null)
  })

  it('both add buttons under Section A name Section A', () => {
    const onAddBlock = vi.fn()
    renderBar({
      onAddBlock,
      onAddQuestion: vi.fn(),
      parts: [{ id: 'part-a', title: 'Section A', order: 0 }],
      sections: [{ id: 's1', kind: 'standalone', question: { localId: 'q1', text: 'One', marks: 1, partId: 'part-a' } }],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add a different block' }))
    expect(onAddBlock).toHaveBeenLastCalledWith(0, 'part-a')
    onAddBlock.mockClear()
    const here = document.querySelectorAll('.sv-add-here button')
    fireEvent.click(here[here.length - 1])
    expect(onAddBlock).toHaveBeenLastCalledWith(0, 'part-a')
  })

  it('the "+" above the paper adds at the top, in the section that prints first', () => {
    const onAddBlock = vi.fn()
    // The list holds Section A first, but the loose question prints above it.
    renderBar({
      onAddBlock,
      parts: [{ id: 'part-a', title: 'Section A', order: 1 }],
      sections: [
        { id: 's1', kind: 'standalone', question: { localId: 'q1', text: 'In A', marks: 1, partId: 'part-a' } },
        { id: 's2', kind: 'standalone', question: { localId: 'q2', text: 'Loose', marks: 1 } },
      ],
    })
    fireEvent.click(document.querySelector('.sv-add-here button'))
    expect(onAddBlock).toHaveBeenCalledWith(0, null)
  })

  it('says "1 question" and "1 mark"', () => {
    renderBar({ questionCount: 1, totalMarks: 1 })
    const bar = document.querySelector('.sv-totals-bar')
    expect(bar.textContent).toContain('1 question')
    expect(bar.textContent).not.toMatch(/\b1 (questions|marks)/)
  })
})

describe('BuilderView — a section title a phone can show in full', () => {
  it('grows with its words, and a line break becomes a space', () => {
    const onUpdatePart = vi.fn()
    renderBar({
      onUpdatePart,
      parts: [{ id: 'part-a', title: 'MULTIPLE CHOICE QUESTIONS', instructions: 'Circle the letter.', order: 0 }],
      sections: [{ id: 's1', kind: 'standalone', question: { localId: 'q1', text: 'One', marks: 1, partId: 'part-a' } }],
    })
    const title = screen.getByRole('textbox', { name: 'Section title' })
    expect(title.tagName).toBe('TEXTAREA')
    fireEvent.change(title, { target: { value: 'Multiple\nchoice' } })
    expect(onUpdatePart).toHaveBeenLastCalledWith('part-a', 'title', 'Multiple choice')
    fireEvent.change(screen.getByRole('textbox', { name: 'Section instructions' }), { target: { value: 'Circle\r\n one' } })
    expect(onUpdatePart).toHaveBeenLastCalledWith('part-a', 'instructions', 'Circle one')
  })
})
