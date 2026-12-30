import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { countBlanks, statementLabel, BLANK_TOKEN } from '../../../utils/fillBlanks.js'
import { resolveNumericTolerance } from '../../../utils/numericTolerance.js'
import { clampInt } from '../../../utils/inputs.js'
import { questionValidationStatus } from '../../../utils/quizEngineAdapter.js'
import { isAnswerMissing } from '../../../utils/quizValidation.js'
import { measureTopChrome } from '../lib/topChrome.js'
import { sanitizeBulkPatch } from '../lib/bulkQuestionOps.js'
import { MAX_BULK_ADD_QUESTIONS } from '../../../utils/quizSections.js'
import {
  MAX_OPTIONS,
  OPTION_LETTERS as QUESTION_LETTERS,
  canAddOption,
  removeOptionBlocker,
  addOptionPatch,
  removeOptionPatch,
} from '../lib/mcqOptions.js'
import { pastedQuestionPatch } from '../lib/pastedQuestion.js'
import { sectionCardKey } from '../lib/contentRevision.js'
import { moveTargetIndex } from '../lib/sectionMove.js'
import { plainOptionText } from '../lib/plainOptionText.js'
import {
  addCollapsed,
  collapseCounts,
  collapseSummary,
  collapsedSectionForQuestion,
  collapsibleSectionIds,
  finishedSectionIds,
  toggleCollapsed,
} from '../lib/questionCollapse.js'
import {
  canDeferCards,
  eagerSectionIds,
  idsToDrawOnAdd,
  isCardDrawn,
  sectionIdForQuestion,
  withDrawn,
} from '../lib/deferredCards.js'
import { richTextToPlainText } from '../../../utils/quizRichText.js'
import TickPagePreview from './TickPagePreview'
import { hasTickPage } from '../../../utils/tickPageCore.js'
import { figureIsTickPageFallback } from '../lib/tickPageEditor.js'
import { imagePositionForUpload } from '../lib/paperCropDefaults.js'
import { questionPaperPage } from '../lib/paperPanel.js'
import { safeImageSrc } from '../../../shared/utils/safeImageSrc.js'
import DiagramSvg from '../../../curriculum/diagrams/DiagramSvg.jsx'
import DiagramPicker from '../../../curriculum/diagrams/DiagramPicker.jsx'
import { getDiagram } from '../../../curriculum/diagrams/diagramCatalog.js'

// Live per-card verdict chip from the shared Document Understanding Engine.
// Computed inside each memoised card (recomputes only when that card's
// question changes) so no map has to be threaded through the tree. Shows the
// CURRENT state — a card goes green the moment the teacher fixes it,
// independent of the persisted import-time `validationStatus` snapshot.
const STATUS_CHIP = {
  ok: { label: 'Valid', className: 'bg-emerald-100 text-emerald-800' },
  warning: { label: 'Check', className: 'bg-amber-100 text-amber-800' },
  error: { label: 'Fix', className: 'bg-rose-100 text-rose-800' },
}

function ValidationStatusChip({ question }) {
  // useMemo on the question object: memoised cards re-render only when their
  // question reference changes, so this recomputes exactly then.
  const status = useMemo(() => questionValidationStatus(question), [question])
  const chip = STATUS_CHIP[status] || STATUS_CHIP.ok
  const confidence = question.aiConfidence ?? question.ocrConfidence
  return (
    <span className="flex items-center gap-1.5">
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${chip.className}`}
        title={`Structure check: ${status}`}
      >
        {chip.label}
      </span>
      {Number.isFinite(Number(confidence)) && confidence != null && (
        <span
          className="theme-text-muted text-[10px] font-bold"
          title="Importer confidence for this question"
        >
          AI {Math.round(Number(confidence) * 100)}%
        </span>
      )}
    </span>
  )
}

// Compact provenance strip for a past-paper-AI-imported question: the
// printed question number, the real page it's printed on, and an "Imported"
// tag — so an admin reviewing the editor can tell at a glance which cards
// came from the AI importer and where to find them on the source paper.
// Renders nothing for a manually-authored question (Phase 12: "Do not
// disrupt normal manually created quizzes").
function ImportProvenanceBadge({ question }) {
  if (question?.importSource !== 'past_paper_ai') return null
  const printedNumber = question.sourceQuestionNumber
  // Backward-compatible read: pre-fix imports stored the printed number as a
  // string in `sourcePage` (see functions/teacherTools/pastPaperImport.js
  // toQuestionDoc) — fall back to it only when sourceQuestionNumber is absent.
  const legacyPrinted = printedNumber == null && typeof question.sourcePage === 'string' ?
    Number.parseInt(question.sourcePage, 10) : null
  const shownNumber = Number.isFinite(printedNumber) ? printedNumber : (Number.isFinite(legacyPrinted) ? legacyPrinted : null)
  const pageNumber = Number.isFinite(printedNumber) && Number.isFinite(Number(question.sourcePage)) ?
    Number(question.sourcePage) : null
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span
        className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-700"
        title="Imported by the Past Paper Studio AI importer"
      >
        Past paper
      </span>
      {shownNumber != null && (
        <span className="theme-text-muted text-[10px] font-bold" title="Printed question number">
          №{shownNumber}
        </span>
      )}
      {pageNumber != null && (
        <span className="theme-text-muted text-[10px] font-bold" title="Page this question is printed on">
          p.{pageNumber}
        </span>
      )}
    </span>
  )
}

// "Show on paper": turns the paper panel to the page this question is known
// to be printed on (the importer recorded it, or its picture was cropped from
// it). Nothing for a question with no known page, or with no panel to turn.
function ShowOnPaperLink({ question, onShowOnPaper }) {
  const page = onShowOnPaper ? questionPaperPage(question) : null
  if (!page) return null
  return (
    <button
      type="button"
      onClick={() => onShowOnPaper(page)}
      className="theme-text-muted min-h-0 rounded-full px-2 py-0.5 text-[11px] font-black underline decoration-dotted underline-offset-2 hover:bg-black/5"
      aria-label={`Show page ${page} on the paper`}
      title="Open the paper beside the questions on this page"
    >
      📄 Show on paper · p.{page}
    </button>
  )
}

// CBC curriculum tagging — collapsible footer row shared by the standalone
// and passage question cards. `set(field, value)` is each card's own updater,
// so edits flow through the normal dirty → autosave path.
function CbcMetaFields({ question, theme, set }) {
  const filled = ['subtopic', 'competency', 'specificOutcome', 'curriculum']
    .filter(field => String(question[field] ?? '').trim()).length
  return (
    <details className="theme-border rounded-lg border">
      <summary className="theme-text-muted cursor-pointer px-2.5 py-1.5 text-xs font-bold">
        CBC tags{filled ? ` (${filled})` : ''} — subtopic, competency, outcome
      </summary>
      <div className="grid gap-2 border-t theme-border p-2.5 sm:grid-cols-2">
        <input
          value={question.subtopic || ''}
          onChange={event => set('subtopic', event.target.value)}
          placeholder="Subtopic (e.g. Equivalent fractions)"
          maxLength={200}
          className={smallFieldClass(theme)}
        />
        <input
          value={question.competency || ''}
          onChange={event => set('competency', event.target.value)}
          placeholder="Competency (e.g. Number operations)"
          maxLength={200}
          className={smallFieldClass(theme)}
        />
        <input
          value={question.specificOutcome || ''}
          onChange={event => set('specificOutcome', event.target.value)}
          placeholder="Specific outcome (e.g. 5.1.1 Compare fractions)"
          maxLength={500}
          className={smallFieldClass(theme)}
        />
        <input
          value={question.curriculum || ''}
          onChange={event => set('curriculum', event.target.value)}
          placeholder="Curriculum (e.g. CBC 2023)"
          maxLength={100}
          className={smallFieldClass(theme)}
        />
      </div>
    </details>
  )
}

// PRISCA mock-paper question subtypes. Storage shape stays as 4-option MCQ;
// these labels just drive the editor preset — option input style, badge text.
const SUBTYPE_OPTIONS = [
  { value: '', label: 'Standard MCQ' },
  { value: 'vocab', label: 'Vocabulary / Meaning' },
  { value: 'spelling', label: 'Spelling' },
  { value: 'punctuation', label: 'Punctuation' },
  { value: 'sentence_ordering', label: 'Sentence ordering' },
]
const SUBTYPE_LABEL = Object.fromEntries(SUBTYPE_OPTIONS.map(option => [option.value, option.label]))
const QUESTION_TYPE_OPTIONS = [
  { value: 'mcq', label: 'MCQ (4 options)' },
  { value: 'tf', label: 'True / False' },
  { value: 'short_answer', label: 'Short Answer' },
  { value: 'fill', label: 'Fill in the blank' },
  { value: 'fill_blanks', label: 'Fill in the Blanks (statements)' },
  { value: 'numeric', label: 'Numeric (±tolerance)' },
  { value: 'hotspot', label: 'Hotspot (click on image)' },
  { value: 'diagram_label', label: 'Label the Diagram (type the parts)' },
  { value: 'diagram', label: 'Diagram / Image' },
]
// The types a passage question card can edit. The rest need a picture of their
// own or answer boxes this card does not have, so they are not offered here; a
// question that already has one keeps it.
const PASSAGE_QUESTION_TYPES = ['mcq', 'tf', 'short_answer']

function passageTypeOptions(currentType) {
  const current = currentType === 'truefalse' ? 'tf' : (currentType || 'mcq')
  return QUESTION_TYPE_OPTIONS.filter(option => PASSAGE_QUESTION_TYPES.includes(option.value) || option.value === current)
}

const PART_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']

function partLabel(index) {
  return `Part ${PART_LETTERS[index] ?? index + 1}`
}

function applyQuestionTypeChange(question, nextType, setField) {
  setField('type', nextType)
  if (nextType === 'tf') {
    setField('options', ['True', 'False'])
    // Nobody has said True or False yet.
    setField('correctAnswer', '')
  } else if (nextType === 'short_answer' || nextType === 'diagram' || nextType === 'fill') {
    setField('options', [])
    setField('correctAnswer', typeof question.correctAnswer === 'string' ? question.correctAnswer : '')
    // Subtype only makes sense for MCQ — clear it on type change.
    if (question.subtype) setField('subtype', null)
  } else if (nextType === 'fill_blanks') {
    // Dedicated Fill-in-the-Blanks: no options; answers live on the statements.
    // Seed 4 empty statements so the editor has shape.
    setField('options', [])
    setField('correctAnswer', '')
    if (!Array.isArray(question.statements) || question.statements.length === 0) {
      setField('statements', [
        { text: '', answers: [''] },
        { text: '', answers: [''] },
        { text: '', answers: [''] },
        { text: '', answers: [''] },
      ])
    }
    if (question.subtype) setField('subtype', null)
  } else if (nextType === 'numeric') {
    setField('options', [])
    setField('correctAnswer',
      typeof question.correctAnswer === 'number' && Number.isFinite(question.correctAnswer)
        ? question.correctAnswer : '')
    setField('tolerance', resolveNumericTolerance(question))
    if (question.subtype) setField('subtype', null)
  } else if (nextType === 'hotspot') {
    setField('options', [])
    if (question.subtype) setField('subtype', null)
    if (!question.correctRegion) setField('correctRegion', null)
  } else if (nextType === 'diagram_label') {
    setField('options', [])
    setField('correctAnswer', '')
    setField('diagramMode', 'identify')
    if (!Array.isArray(question.diagramLabels)) setField('diagramLabels', [])
    if (question.subtype) setField('subtype', null)
  } else if (!Array.isArray(question.options) || question.options.length < 4) {
    setField('options', ['', '', '', ''])
    setField('correctAnswer', '')
  }
}

// Said on the card itself: nobody has chosen the right answer yet.
function NoAnswerNote({ question }) {
  if (!isAnswerMissing(question)) return null
  return (
    <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-900">
      No answer chosen
    </p>
  )
}

function parseWordBank(text) {
  return String(text ?? '').split(/[·,]/).map(word => word.trim()).filter(Boolean)
}

// Dedicated Fill-in-the-Blanks editor for the Quiz Studio. The instruction is
// the question text (edited above); here the teacher manages the word bank (or
// open mode), the reuse rule, and the A/B/C/D statements — each with its own
// blank(s) and expected answer(s). `set(field, value)` patches the question.
function FillBlanksFields({ question, theme, set }) {
  const statements = Array.isArray(question.statements) ? question.statements : []
  const wordBank = Array.isArray(question.wordBank) ? question.wordBank : []
  // What is in the box, as typed. The stored list drops blanks and trims each
  // word, so showing it back while typing ate the comma or space just pressed.
  // A list changed from outside the box still wins.
  const [bankText, setBankText] = useState(() => wordBank.join(', '))
  const shownBankText = parseWordBank(bankText).join('|') === wordBank.join('|') ? bankText : wordBank.join(', ')
  // The switch is its own state: an empty box must stay on screen.
  const [bankOpen, setBankOpen] = useState(wordBank.length > 0)
  const useWordBank = bankOpen || wordBank.length > 0
  const totalBlanks = statements.reduce((sum, s) => sum + countBlanks(s?.text ?? ''), 0)
  const inputClass = joinClasses('theme-input w-full rounded-lg border px-3 py-2 text-sm outline-none', theme.focus)

  function commitStatements(next) {
    set('statements', next)
    // One mark per blank, clamped to the schema's [1, 20] range.
    const blanks = next.reduce((sum, s) => sum + countBlanks(s?.text ?? ''), 0)
    set('marks', Math.max(1, Math.min(20, blanks || 1)))
  }

  function updateStatementText(index, text) {
    const next = statements.map((s, i) => {
      if (i !== index) return s
      const blanks = countBlanks(text)
      const prev = Array.isArray(s.answers) ? s.answers : []
      const answers = Array.from({ length: Math.max(blanks, 1) }, (_, k) => prev[k] ?? '')
      return { text, answers }
    })
    commitStatements(next)
  }

  function setAnswer(index, blankIndex, value) {
    const next = statements.map((s, i) => {
      if (i !== index) return s
      const answers = [...(Array.isArray(s.answers) ? s.answers : [])]
      answers[blankIndex] = value
      return { ...s, answers }
    })
    set('statements', next)
  }

  function insertBlank(index) {
    const current = statements[index]?.text ?? ''
    const needsSpace = current && !/\s$/.test(current)
    updateStatementText(index, `${current}${needsSpace ? ' ' : ''}${BLANK_TOKEN} `)
  }

  function setCount(target) {
    const next = statements.slice(0, target)
    while (next.length < target) next.push({ text: '', answers: [''] })
    commitStatements(next)
  }

  return (
    <div className="space-y-3">
      <div className="theme-bg-subtle space-y-2 rounded-xl border-2 theme-border p-3">
        <label className="flex items-center gap-2 text-xs font-bold theme-text">
          <input
            type="checkbox"
            checked={useWordBank}
            onChange={event => {
              setBankOpen(event.target.checked)
              if (!event.target.checked) {
                setBankText('')
                set('wordBank', [])
              }
            }}
            className="accent-[var(--accent)]"
          />
          Provide a word bank (learners pick from supplied words)
        </label>
        {useWordBank && (
          <>
            <input
              value={shownBankText}
              onChange={event => {
                setBankText(event.target.value)
                set('wordBank', parseWordBank(event.target.value))
              }}
              aria-label="Word bank"
              placeholder="e.g. soap, clean, germs, water"
              className={inputClass}
            />
            <label className="theme-text-muted flex items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={Boolean(question.wordBankReuse)}
                onChange={event => set('wordBankReuse', event.target.checked)}
                className="accent-[var(--accent)]"
              />
              Words may be used more than once
            </label>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="theme-text-muted font-bold">Number of blanks:</span>
        {[4, 6, 8, 10].map(n => (
          <button
            key={n}
            type="button"
            onClick={() => setCount(n)}
            className={joinClasses('rounded-lg border px-2.5 py-1 font-bold', theme.button)}
          >
            {n}
          </button>
        ))}
        <span className="theme-text-muted">· {totalBlanks} blank{totalBlanks === 1 ? '' : 's'} total</span>
      </div>

      {statements.map((statement, index) => {
        const blanks = countBlanks(statement?.text ?? '')
        const answers = Array.isArray(statement?.answers) ? statement.answers : []
        return (
          <div key={index} className="space-y-2 rounded-xl border-2 theme-border p-3">
            <div className="flex items-center gap-2">
              <span className="theme-text text-sm font-black">{statementLabel(index)}.</span>
              <button
                type="button"
                onClick={() => insertBlank(index)}
                className={joinClasses('rounded-lg border px-2 py-0.5 text-xs font-bold', theme.button)}
              >
                + Insert blank
              </button>
              <button
                type="button"
                onClick={() => commitStatements(statements.filter((_, i) => i !== index))}
                className="ml-auto rounded-lg bg-transparent px-2 py-0.5 text-xs font-bold text-red-500 shadow-none hover:bg-red-50"
              >
                Remove
              </button>
            </div>
            <input
              value={statement?.text ?? ''}
              onChange={event => updateStatementText(index, event.target.value)}
              placeholder="e.g. We use ____ to wash our hands."
              className={inputClass}
            />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: Math.max(blanks, 1) }).map((_, blankIndex) => (
                <label key={blankIndex} className="theme-text-muted flex flex-col gap-1 text-[11px] font-bold">
                  Answer {blanks > 1 ? `#${blankIndex + 1}` : ''}
                  <input
                    value={answers[blankIndex] ?? ''}
                    onChange={event => setAnswer(index, blankIndex, event.target.value)}
                    placeholder={blanks === 0 ? 'Add a ____ blank first' : 'expected answer'}
                    disabled={blanks === 0}
                    className={joinClasses('theme-input rounded-lg border px-2 py-1 text-sm outline-none', theme.focus)}
                  />
                </label>
              ))}
            </div>
          </div>
        )
      })}

      <button
        type="button"
        onClick={() => commitStatements([...statements, { text: '', answers: [''] }])}
        className={joinClasses('rounded-lg border px-3 py-1.5 text-xs font-bold', theme.button)}
      >
        + Add statement
      </button>
      <p className="theme-text-muted text-xs">
        Type underscores (<code>____</code>) where a blank goes. Use “/” to allow alternatives, e.g. <code>sunlight/sun</code>.
      </p>
    </div>
  )
}
// Tiptap-based rich field (new). Accepts HTML strings or Tiptap JSON on the
// way in (legacy quizzes render fine) and emits Tiptap JSON. Saving passes
// the JSON straight through to Firestore.
import QuizRichField from './QuizRichField'
import QuestionAiAssistant from './QuestionAiAssistant.jsx'
import AiTopicSuggestModal from './AiTopicSuggestModal.jsx'
// RichContent is format-aware — handles both legacy HTML and Tiptap JSON.
// Used wherever we previously showed RichTextContent.
import RichContent from '../../../editor/RichContent'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import DeferredCardPlaceholder from './DeferredCardPlaceholder'

const THEMES = {
  create: {
    focus: 'focus:border-[var(--accent)]',
    accentText: 'theme-accent-text',
    accentSoftText: 'theme-text-muted',
    badge: 'theme-accent-bg theme-accent-text',
    cardBorder: 'theme-border',
    cardSoft: 'theme-bg-subtle',
    button: 'theme-border theme-accent-text hover:border-[var(--accent)] hover:theme-accent-bg',
    primaryButton: 'theme-accent-fill theme-on-accent hover:opacity-90',
    uploadBorder: 'theme-border hover:border-[var(--accent)] hover:theme-accent-bg',
    uploadFrame: 'theme-accent-bg theme-border',
    radioBorder: 'border-[var(--accent)] theme-accent-bg',
    ring: 'ring-[var(--border)]',
  },
  edit: {
    focus: 'focus:border-[var(--accent)]',
    accentText: 'theme-accent-text',
    accentSoftText: 'theme-text-muted',
    badge: 'theme-accent-bg theme-accent-text',
    cardBorder: 'theme-border',
    cardSoft: 'theme-bg-subtle',
    button: 'theme-border theme-accent-text hover:border-[var(--accent)] hover:theme-accent-bg',
    primaryButton: 'theme-accent-fill theme-on-accent hover:opacity-90',
    uploadBorder: 'theme-border hover:border-[var(--accent)] hover:theme-accent-bg',
    uploadFrame: 'theme-accent-bg theme-border',
    radioBorder: 'border-[var(--accent)] theme-accent-bg',
    ring: 'ring-[var(--border)]',
  },
}

const SMALL_FIELD_BASE = 'theme-input w-full rounded-lg border px-2.5 py-2 text-xs placeholder:text-gray-400 outline-none transition-colors'

// Stable empty array used as the `parts` prop for cards when no Parts are
// available. Avoids creating a new `[]` literal on every render, which would
// defeat React.memo's shallow-equality check on card props.
const EMPTY_PARTS = []

// Plain text of a question stem, remembered per value. The collapse buttons
// count finished questions on every render of the editor; an unchanged
// question keeps the same `text` value, so only the card being typed in is
// converted again.
const plainTextByDoc = new WeakMap()
const plainTextByString = new Map()
function cachedPlainText(value) {
  if (value == null) return ''
  if (typeof value === 'object') {
    if (!plainTextByDoc.has(value)) plainTextByDoc.set(value, richTextToPlainText(value))
    return plainTextByDoc.get(value)
  }
  const key = String(value)
  if (!plainTextByString.has(key)) {
    if (plainTextByString.size > 500) plainTextByString.clear()
    plainTextByString.set(key, richTextToPlainText(key))
  }
  return plainTextByString.get(key)
}
const COLLAPSE_OPTIONS = { toPlainText: cachedPlainText }

function joinClasses(...parts) {
  return parts.filter(Boolean).join(' ')
}

function smallFieldClass(theme) {
  return joinClasses(SMALL_FIELD_BASE, theme.focus)
}

function FieldHeader({ title, note, badge }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="theme-text text-xs font-black uppercase tracking-wide">{title}</p>
      {badge && <span className="theme-accent-bg theme-accent-text rounded-full px-2 py-0.5 text-[10px] font-black">{badge}</span>}
      {note && <span className="theme-text-muted text-xs font-bold">{note}</span>}
    </div>
  )
}

function ImageUpload({
  label,
  hint,
  imageUrl,
  diagram,
  uploading,
  uploadStep,
  onFileSelect,
  onRemove,
  onCrop,
  // "Crop from the source paper's page" — renders a third empty-state action
  // (and a "Re-crop from paper" button on an existing image) that opens the crop modal
  // on the page of the uploaded paper this question/passage is printed on.
  // Optional; only wired for quizzes linked to an uploaded past paper.
  onCropFromPage,
  cropFromPageNumber,
  onPickDiagram,
  onRemoveDiagram,
  theme,
}) {
  const inputRef = useRef(null)

  function handleChange(event) {
    const file = event.target.files?.[0]
    if (file) onFileSelect(file)
    event.target.value = ''
  }

  // Replacing a picture that is already there (Replace, or a re-crop from the
  // paper): the current one stays on screen until the new one has uploaded —
  // see lib/imageUploadPatches.js. No buttons while it is in flight.
  if (uploading && imageUrl && !diagram) {
    return (
      <div
        className={joinClasses('theme-bg-subtle relative overflow-hidden rounded-xl border-2', theme.cardBorder)}
        aria-busy="true"
      >
        <img
          src={safeImageSrc(imageUrl)}
          alt={label}
          className="mx-auto max-h-[60vh] w-full object-contain py-2 opacity-50"
        />
        <div className="flex items-center justify-center gap-2 pb-2" role="status">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent text-current" />
          <p className={joinClasses('text-xs font-bold', theme.accentText)}>
            {uploadStep === 'compressing' ? 'Preparing the new picture…' : 'Uploading the new picture…'}
            {' '}This one stays until it is ready.
          </p>
        </div>
      </div>
    )
  }

  if (uploading) {
    const isCompressing = uploadStep === 'compressing'
    return (
      <div className={joinClasses('rounded-xl border-2 p-4 text-center space-y-2', theme.uploadFrame)}>
        <div className="flex items-center justify-center gap-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent text-current" />
          <p className={joinClasses('text-sm font-bold', theme.accentText)}>
            {isCompressing ? 'Compressing image...' : 'Uploading...'}
          </p>
        </div>
        <div className="theme-text-muted flex items-center justify-center gap-2 text-xs">
          <span className={joinClasses('font-bold', isCompressing ? '' : theme.accentText)}>{isCompressing ? 'Compress' : '✓ Compress'}</span>
          <span>→</span>
          <span className={isCompressing ? 'opacity-60' : 'font-bold'}>{isCompressing ? 'Upload' : 'Uploading'}</span>
        </div>
      </div>
    )
  }

  if (diagram) {
    const entry = getDiagram(diagram.libraryKey)
    return (
      <div className={joinClasses('group theme-bg-subtle relative overflow-hidden rounded-xl border-2', theme.cardBorder)}>
        <DiagramSvg
          libraryKey={diagram.libraryKey}
          params={diagram.params}
          alt={entry?.name || 'Diagram'}
          className="mx-auto flex max-h-[60vh] w-full items-center justify-center py-3"
        />
        <div className="absolute right-2 top-2 flex gap-1.5 opacity-90 transition-opacity group-hover:opacity-100">
          {onPickDiagram && (
            <button
              type="button"
              onClick={onPickDiagram}
              className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow"
            >
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={onRemoveDiagram || onRemove}
            className="min-h-0 rounded-lg bg-red-500 px-2.5 py-1.5 text-xs font-bold text-white shadow hover:bg-red-600"
          >
            Remove
          </button>
        </div>
        <p className="theme-text-muted pb-1 text-center text-xs">
          {entry?.name ? `${entry.name} from the diagram library` : 'Library diagram'}
        </p>
      </div>
    )
  }

  if (imageUrl) {
    return (
      <div className={joinClasses('group theme-bg-subtle relative overflow-hidden rounded-xl border-2', theme.cardBorder)}>
        <img
          src={safeImageSrc(imageUrl)}
          alt={label}
          className="mx-auto max-h-[60vh] w-full object-contain py-2"
          onError={event => {
            event.currentTarget.style.display = 'none'
          }}
        />
        <div className="absolute right-2 top-2 flex gap-1.5 opacity-90 transition-opacity group-hover:opacity-100">
          {onCrop && (
            <button
              type="button"
              onClick={onCrop}
              className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow"
            >
              Crop
            </button>
          )}
          {onCropFromPage && (
            <button
              type="button"
              onClick={onCropFromPage}
              title={cropFromPageNumber ? `Re-crop from page ${cropFromPageNumber} of the source paper` : 'Re-crop from the source paper'}
              className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow"
            >
              Re-crop from paper
            </button>
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-0 rounded-lg bg-red-500 px-2.5 py-1.5 text-xs font-bold text-white shadow hover:bg-red-600"
          >
            Remove
          </button>
        </div>
        <p className="theme-text-muted pb-1 text-center text-xs">{hint}</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleChange}
        />
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={joinClasses(
          'group w-full min-h-0 rounded-xl border-2 border-dashed p-5 text-center transition-all bg-transparent shadow-none',
          theme.uploadBorder,
        )}
      >
        <div className="mb-1.5 inline-block text-3xl transition-transform group-hover:scale-110">🖼️</div>
        <p className="theme-text text-sm font-bold">{label}</p>
        <p className="theme-text-muted mt-0.5 text-xs">{hint}</p>
      </button>
      {onCropFromPage && (
        <button
          type="button"
          onClick={onCropFromPage}
          className={joinClasses(
            'w-full min-h-0 rounded-xl border-2 border-dashed px-4 py-2.5 text-sm font-bold transition-all bg-transparent shadow-none',
            theme.uploadBorder,
          )}
        >
          ✂️ Crop from paper{cropFromPageNumber ? ` — page ${cropFromPageNumber}` : ''}
        </button>
      )}
      {onPickDiagram && (
        <button
          type="button"
          onClick={onPickDiagram}
          className={joinClasses(
            'w-full min-h-0 rounded-xl border-2 border-dashed px-4 py-2.5 text-sm font-bold transition-all bg-transparent shadow-none',
            theme.uploadBorder,
          )}
        >
          📐 Pick a diagram from the library
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleChange}
      />
    </div>
  )
}

// Compact per-option image picker. Visually smaller than the question-level
// ImageUpload (an answer choice is narrower than the whole card), but reuses
// the same accept-list and the same compress→upload state machine via props.
function OptionImageUpload({
  imageUrl,
  diagram,
  uploading,
  uploadStep,
  onFileSelect,
  onRemove,
  onPickDiagram,
  onRemoveDiagram,
  // Cut this option's picture out of a page of the source paper. Optional —
  // only wired on a quiz linked to an uploaded past paper.
  onCropFromPage,
  optionLetter = '',
  theme,
}) {
  const inputRef = useRef(null)
  const cropLabel = optionLetter
    ? `Crop option ${optionLetter} picture from the paper`
    : 'Crop this option picture from the paper'

  function handleChange(event) {
    const file = event.target.files?.[0]
    if (file) onFileSelect(file)
    event.target.value = ''
  }

  if (uploading) {
    const isCompressing = uploadStep === 'compressing'
    return (
      <div className={joinClasses('flex items-center gap-2 rounded-lg border-2 px-3 py-2 text-xs font-bold', theme.uploadFrame)}>
        <div className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
        <span className={theme.accentText}>
          {isCompressing ? 'Compressing image…' : 'Uploading…'}
        </span>
      </div>
    )
  }

  if (diagram) {
    const entry = getDiagram(diagram.libraryKey)
    return (
      <div className={joinClasses('group theme-bg-subtle relative overflow-hidden rounded-lg border-2', theme.cardBorder)}>
        <DiagramSvg
          libraryKey={diagram.libraryKey}
          params={diagram.params}
          alt={entry?.name || 'Diagram'}
          className="mx-auto flex max-h-32 w-full items-center justify-center py-1"
        />
        <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-90 transition-opacity group-hover:opacity-100">
          {onPickDiagram && (
            <button
              type="button"
              onClick={onPickDiagram}
              className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-md border px-2 py-0.5 text-[10px] font-bold shadow"
            >
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={onRemoveDiagram || onRemove}
            className="min-h-0 rounded-md bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow hover:bg-red-600"
          >
            Remove
          </button>
        </div>
      </div>
    )
  }

  if (imageUrl) {
    return (
      <div className={joinClasses('group theme-bg-subtle relative overflow-hidden rounded-lg border-2', theme.cardBorder)}>
        <img
          src={safeImageSrc(imageUrl)}
          alt=""
          className="quiz-option-image"
          onError={event => {
            event.currentTarget.style.display = 'none'
          }}
        />
        <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-90 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-md border px-2 py-0.5 text-[10px] font-bold shadow"
          >
            Replace
          </button>
          {onCropFromPage && (
            <button
              type="button"
              onClick={onCropFromPage}
              aria-label={cropLabel}
              title="Replace this picture with one cut from the source paper"
              className="theme-card theme-border theme-text hover:theme-card-hover min-h-0 rounded-md border px-2 py-0.5 text-[10px] font-bold shadow"
            >
              ✂️ From paper
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            className="min-h-0 rounded-md bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow hover:bg-red-600"
          >
            Remove
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleChange}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={joinClasses(
          'group min-h-0 flex-1 rounded-lg border-2 border-dashed px-3 py-2 text-xs font-bold transition-all bg-transparent shadow-none',
          theme.uploadBorder,
        )}
      >
        <span className="mr-1.5">🖼️</span>
        Add image
      </button>
      {onCropFromPage && (
        <button
          type="button"
          onClick={onCropFromPage}
          aria-label={cropLabel}
          title="Cut this option's picture out of the source paper"
          className={joinClasses(
            'group min-h-0 flex-1 rounded-lg border-2 border-dashed px-3 py-2 text-xs font-bold transition-all bg-transparent shadow-none',
            theme.uploadBorder,
          )}
        >
          <span className="mr-1.5">✂️</span>
          Crop from paper
        </button>
      )}
      {onPickDiagram && (
        <button
          type="button"
          onClick={onPickDiagram}
          className={joinClasses(
            'group min-h-0 flex-1 rounded-lg border-2 border-dashed px-3 py-2 text-xs font-bold transition-all bg-transparent shadow-none',
            theme.uploadBorder,
          )}
        >
          <span className="mr-1.5">📐</span>
          Pick diagram
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleChange}
      />
    </div>
  )
}

// Add / remove an answer option on a multiple-choice question. The rules
// (2–6 options, the answer follows its option, the correct option stays) live
// in lib/mcqOptions.js; these two buttons only ask it for a patch and hand
// that to the card.
const REMOVE_OPTION_BLOCKED_TITLE = {
  correct: 'Mark another option as correct before removing this one',
  uploading: 'Wait for the option picture to finish uploading',
}

function RemoveOptionButton({ question, optionIndex, onApply }) {
  const blocker = removeOptionBlocker(question, optionIndex)
  // Not a plain MCQ, or already at the minimum: no button at all.
  if (blocker === 'not-mcq' || blocker === 'min' || blocker === 'range') return null
  const letter = QUESTION_LETTERS[optionIndex]
  return (
    <button
      type="button"
      onClick={() => onApply(removeOptionPatch(question, optionIndex), { removed: true })}
      disabled={Boolean(blocker)}
      aria-label={`Remove option ${letter}`}
      title={blocker ? REMOVE_OPTION_BLOCKED_TITLE[blocker] : `Remove option ${letter}`}
      className="min-h-0 flex-shrink-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
    >
      ✕
    </button>
  )
}

function AddOptionButton({ question, theme, onApply }) {
  if (!canAddOption(question)) return null
  const count = Array.isArray(question.options) ? question.options.length : 0
  return (
    <button
      type="button"
      onClick={() => onApply(addOptionPatch(question))}
      className={joinClasses('min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold', theme.button)}
    >
      + Add option {QUESTION_LETTERS[count]}
      <span className="theme-text-muted ml-1.5 font-bold">({count} of up to {MAX_OPTIONS})</span>
    </button>
  )
}

const IMAGE_POSITION_OPTIONS = [
  { value: 'below', label: 'Image below text (default)' },
  { value: 'above', label: 'Image above text' },
  { value: 'left', label: 'Image left of text' },
  { value: 'right', label: 'Image right of text' },
  { value: 'inline', label: 'Image inline with text' },
]

// The expected-answer box of a short-answer / fill-in question. Shared by the
// standalone and the passage card.
function TextAnswerField({ question, theme, set }) {
  const isFill = question.type === 'fill'
  return (
    <div className="space-y-2">
      <p className="theme-text-muted text-xs font-bold">
        {isFill
          ? 'Fill in the blank — list every accepted answer separated by commas'
          : 'Short answer - expected answer recommended for accurate AI checking'}
      </p>
      <div className="theme-accent-bg flex items-center gap-2 rounded-xl border-2 border-[var(--accent)] p-3">
        <span className={joinClasses('text-lg', theme.accentText)}>✅</span>
        <input
          value={typeof question.correctAnswer === 'string' ? question.correctAnswer : ''}
          onChange={event => set('correctAnswer', event.target.value)}
          placeholder={isFill ? 'e.g. independence, freedom' : 'Expected answer (recommended)'}
          className="theme-text flex-1 border-none bg-transparent text-sm font-semibold outline-none"
        />
      </div>
      <p className="theme-text-muted text-xs">
        {isFill
          ? 'Use commas to accept multiple spellings or synonyms.'
          : 'If left blank, AI will judge from the question, subject, and grade.'}
      </p>
    </div>
  )
}

const StandaloneQuestionCard = memo(function StandaloneQuestionCard({
  question,
  questionNumber,
  totalQuestions,
  sectionIndex,
  canMoveUp,
  canMoveDown,
  sectionId,
  parts,
  isNew,
  isSelected,
  onToggleSelect,
  issueCount = 0,
  onChange,
  onRemove,
  onMove,
  onImageUpload,
  onImageRemove,
  onImageCrop,
  onCropFromPage,
  onOptionImageUpload,
  onOptionImageRemove,
  onOptionCropFromPage,
  onShowOnPaper,
  onAssignToPart,
  // Collapse to one row. Optional — with no onToggleCollapse the card has no
  // Collapse button and always draws in full.
  isCollapsed = false,
  onToggleCollapse,
  quizContext = {},
  theme,
}) {
  // Diagram-picker state. `target` is either { kind: 'question' } or
  // { kind: 'option', optionIndex }. Lives on the card so multiple cards on
  // the same page don't fight over a shared modal.
  const [diagramTarget, setDiagramTarget] = useState(null)
  // Bumped after an AI edit applies new content so the in-place rich-text
  // editors remount and re-read the patched value (see QuizRichField.resetKey).
  const [aiResetKey, setAiResetKey] = useState(0)

  // Set after a pasted question was split into the boxes: what the boxes held
  // before, so the notice under Question Text can put it back.
  const [pasteSplit, setPasteSplit] = useState(null)

  function set(field, value) {
    // Any edit after a split makes "Undo" unsafe (it would wipe that edit).
    if (pasteSplit) setPasteSplit(null)
    onChange(sectionIndex, field, value)
  }

  // A paste into Question Text that is a whole question ("stem, A. …, B. …")
  // fills the stem and the option boxes instead. Only into a question that is
  // still empty — the rules are in lib/pastedQuestion. Returning true tells
  // the editor not to insert the text itself.
  function splitPastedQuestionIntoBoxes(plainText) {
    const split = pastedQuestionPatch(question, plainText)
    if (!split) return false
    Object.entries(split.patch).forEach(([field, value]) => onChange(sectionIndex, field, value))
    setPasteSplit({ undo: split.undo, optionCount: split.optionCount })
    setAiResetKey(k => k + 1)
    return true
  }

  function undoPasteSplit() {
    if (!pasteSplit) return
    Object.entries(pasteSplit.undo).forEach(([field, value]) => onChange(sectionIndex, field, value))
    setPasteSplit(null)
    setAiResetKey(k => k + 1)
  }

  // Apply an editor-ready patch from the AI assistant, then force the rich
  // fields to refresh so the teacher sees the change immediately.
  function applyAiPatch(patch) {
    if (patch.text != null) set('text', patch.text)
    if (Array.isArray(patch.options)) set('options', patch.options)
    if (patch.correctAnswer != null) set('correctAnswer', patch.correctAnswer)
    if (patch.explanation != null) set('explanation', patch.explanation)
    setAiResetKey(k => k + 1)
  }

  function setOption(optionIndex, value) {
    const nextOptions = [...question.options]
    nextOptions[optionIndex] = value
    set('options', nextOptions)
  }

  // Apply an add/remove-option patch from lib/mcqOptions. After a removal the
  // options below it move up a row, and a rich option editor only re-reads its
  // value when remounted — so bump the reset key or row B keeps showing the
  // text of the option that was just removed.
  function applyOptionPatch(patch, { removed = false } = {}) {
    if (!patch) return
    Object.entries(patch).forEach(([field, value]) => set(field, value))
    if (removed) setAiResetKey(k => k + 1)
  }

  // Patch one slot of the parallel optionMedia array. Pads with `null` so the
  // array stays index-aligned with options[]; the normaliser will trim/align
  // again on save. The patch is merged on top of any existing slot so an alt
  // edit doesn't clobber an existing imageUrl / diagram.
  function setOptionMedia(optionIndex, mediaPatch) {
    const existing = Array.isArray(question.optionMedia) ? question.optionMedia : []
    const next = question.options.map((_, i) => existing[i] ?? null)
    if (mediaPatch === null) {
      next[optionIndex] = null
    } else {
      const prev = next[optionIndex] && typeof next[optionIndex] === 'object' ? next[optionIndex] : {}
      next[optionIndex] = {
        ...prev,
        ...mediaPatch,
        alt: mediaPatch.alt ?? prev.alt ?? '',
      }
    }
    set('optionMedia', next)
  }

  // Accept both the canonical 'tf' (what the schema stores + the runner reads)
  // and the legacy 'truefalse' spelling so a reloaded true/false question still
  // shows its True/False editor UI.
  const isTrueFalse = question.type === 'tf' || question.type === 'truefalse'
  const isFill = question.type === 'fill'
  const isFillBlanks = question.type === 'fill_blanks'
  const isNumeric = question.type === 'numeric'
  const isHotspot = question.type === 'hotspot'
  const isDiagramLabel = question.type === 'diagram_label'
  const isTextAnswer = question.type === 'short_answer' || question.type === 'diagram' || isFill
  const subtype = question.subtype ?? null
  const subtypeBadge = subtype ? SUBTYPE_LABEL[subtype] : null
  // Spelling and punctuation options must persist as plain strings — Tiptap
  // would normalize whitespace and obscure the very characters being judged.
  const optionsAsPlainText = subtype === 'spelling' || subtype === 'punctuation' || subtype === 'sentence_ordering'
  const optionsAsTextarea = subtype === 'sentence_ordering'

  // Collapsed: one row, none of the editors mounted. The card keeps its
  // data-question-id so the jump strip and the review list still find it;
  // data-question-collapsed tells a jump to open it first.
  if (isCollapsed && onToggleCollapse) {
    const summary = collapseSummary(question, COLLAPSE_OPTIONS)
    return (
      <div
        data-question-id={question.localId}
        data-question-collapsed="true"
        className="theme-card theme-text theme-border flex flex-wrap items-center gap-2 rounded-2xl border-2 px-4 py-2.5 shadow-sm transition-colors"
      >
        {onToggleSelect && (
          <input
            type="checkbox"
            checked={Boolean(isSelected)}
            onChange={() => onToggleSelect(sectionId)}
            aria-label={`Select question ${questionNumber}`}
            title="Select for bulk actions"
            className="h-4 w-4 cursor-pointer accent-current"
          />
        )}
        <span className={joinClasses('rounded-full px-3 py-1 text-xs font-black', theme.badge)}>
          Q{questionNumber}
        </span>
        <button
          type="button"
          onClick={() => onToggleCollapse(sectionId)}
          title="Expand this question"
          className={joinClasses(
            'min-h-0 min-w-0 flex-1 basis-40 truncate bg-transparent p-0 text-left text-sm font-bold shadow-none',
            summary.text ? 'theme-text' : 'theme-text-muted',
          )}
        >
          {summary.text || (summary.hasPicture ? 'Picture question' : 'No question text yet')}
        </button>
        {summary.hasPicture && (
          <span className="theme-bg-subtle theme-text-muted rounded-full border theme-border px-2 py-0.5 text-[11px] font-black">
            Picture
          </span>
        )}
        {summary.needsAnswer ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-900 ring-1 ring-amber-200">
            No answer yet
          </span>
        ) : summary.answer ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-800 ring-1 ring-emerald-200">
            Answer: {summary.answer}
          </span>
        ) : summary.typeLabel ? (
          <span className="theme-bg-subtle theme-text-muted rounded-full border theme-border px-2 py-0.5 text-[11px] font-black">
            {summary.typeLabel}
          </span>
        ) : null}
        {summary.marks != null && (
          <span className="theme-text-muted text-[11px] font-black">
            {summary.marks} mark{summary.marks === 1 ? '' : 's'}
          </span>
        )}
        {issueCount > 0 && (
          <span
            className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black text-rose-800 ring-1 ring-rose-200"
            title={`${issueCount} validation issue${issueCount === 1 ? '' : 's'} on this question`}
          >
            {issueCount} to fix
          </span>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleCollapse(sectionId)}
            aria-expanded="false"
            aria-label={`Expand question ${questionNumber}`}
            className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm"
          >
            Expand
          </button>
          <button
            type="button"
            onClick={() => onMove(sectionIndex, -1)}
            disabled={!canMoveUp}
            aria-label={`Move question ${questionNumber} up`}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove(sectionIndex, 1)}
            disabled={!canMoveDown}
            aria-label={`Move question ${questionNumber} down`}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onRemove(sectionIndex)}
            className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
          >
            Remove
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      data-question-id={question.localId}
      className={joinClasses(
        'theme-card theme-text space-y-4 rounded-2xl border-2 p-5 shadow-sm transition-colors',
        isNew ? joinClasses(theme.cardBorder, 'ring-2', theme.ring) : 'theme-border',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onToggleSelect && (
            // Bulk-select checkbox. Sits before the Q-number badge so the
            // teacher can scan a column of checkboxes down the page while
            // picking which questions to delete / re-mark in bulk.
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={() => onToggleSelect(sectionId)}
              aria-label={`Select question ${questionNumber}`}
              title="Select for bulk actions"
              className="h-4 w-4 cursor-pointer accent-current"
            />
          )}
          <span className={joinClasses('rounded-full px-3 py-1 text-xs font-black', theme.badge)}>
            Q{questionNumber} of {totalQuestions}
          </span>
          {issueCount > 0 && (
            // Inline publish-blocker count. Shows the same number the
            // checklist modal would surface for this card so teachers can
            // walk down the list and fix each one without re-opening the
            // modal between cards.
            <span
              className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black text-rose-800 ring-1 ring-rose-200"
              title={`${issueCount} validation issue${issueCount === 1 ? '' : 's'} on this question`}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              </svg>
              {issueCount} to fix
            </span>
          )}
          {subtypeBadge && (
            <span className="theme-bg-subtle theme-text rounded-full border theme-border px-2 py-0.5 text-[11px] font-black">
              {subtypeBadge}
            </span>
          )}
          {isNew && <span className="theme-text-muted text-xs font-bold">New question</span>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <QuestionAiAssistant
            question={question}
            subject={quizContext.subject}
            grade={quizContext.grade}
            onApply={applyAiPatch}
          />
          <select
            value={question.type}
            // A tick-on-the-paper question stays multiple choice: another
            // type would leave rings on the page with no options behind them.
            disabled={hasTickPage(question)}
            title={hasTickPage(question) ? 'Answered on the printed page — the type cannot be changed here' : undefined}
            onChange={event => {
              applyQuestionTypeChange(question, event.target.value, (field, value) => onChange(sectionIndex, field, value))
            }}
            className={joinClasses('theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none', theme.focus)}
          >
            {QUESTION_TYPE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {question.type === 'mcq' && (
            <select
              value={question.subtype ?? ''}
              onChange={event => set('subtype', event.target.value || null)}
              className={joinClasses('theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none', theme.focus)}
              title="MCQ subtype — controls option input style"
            >
              {SUBTYPE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          )}
          {Array.isArray(parts) && parts.length > 0 && onAssignToPart && (
            <select
              value={question.partId ?? ''}
              onChange={event => onAssignToPart(sectionId, event.target.value || null)}
              className={joinClasses('theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none', theme.focus)}
              title="Move this question into a Part"
            >
              <option value="">Ungrouped</option>
              {parts.map((part, partIndex) => (
                <option key={part.id} value={part.id}>{partLabel(partIndex)} · {part.title || 'Untitled'}</option>
              ))}
            </select>
          )}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={() => onToggleCollapse(sectionId)}
              aria-expanded="true"
              aria-label={`Collapse question ${questionNumber}`}
              className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm"
            >
              Collapse
            </button>
          )}
          <button
            type="button"
            onClick={() => onMove(sectionIndex, -1)}
            disabled={!canMoveUp}
            aria-label={`Move question ${questionNumber} up`}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove(sectionIndex, 1)}
            disabled={!canMoveDown}
            aria-label={`Move question ${questionNumber} down`}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onRemove(sectionIndex)}
            className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
          >
            Remove
          </button>
        </div>
      </div>

      {question.requiresReview && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-xs font-black text-amber-900">Needs review</p>
          <ul className="mt-1 space-y-0.5">
            {(question.reviewNotes || question.importWarnings || ['Check this question before publishing.']).slice(0, 3).map((note, index) => (
              <li key={`${note}-${index}`} className="text-xs font-bold leading-relaxed text-amber-800">{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Card field order matches the way teachers think about a question:
            1. Instructions (shared prompt — e.g. "Choose the best answer.")
            2. Question text (the actual question)
            3. Image upload + library diagram picker (visual reference)
          Image used to come FIRST, but teachers reported writing the
          question text top-down and finding the image-picker in the way.
          Moving it under the question text means the picker is right
          where the eye lands AFTER the text is written. */}

      <div className="space-y-2">
        <FieldHeader title="Instructions" badge="Optional" />
        <QuizRichField
          value={question.sharedInstruction}
          onChange={nextValue => set('sharedInstruction', nextValue)}
          placeholder="Add shared instructions for this question..."
          minHeight={96}
          compact
        />
      </div>

      <div className="space-y-2">
        <FieldHeader title="Question Text" badge="Required" />
        <QuizRichField
          value={question.text}
          onChange={nextValue => set('text', nextValue)}
          placeholder={question.imageUrl ? 'Describe what is shown in the image below, or ask your question...' : 'Write your question here...'}
          minHeight={144}
          resetKey={aiResetKey}
          onPastePlainText={splitPastedQuestionIntoBoxes}
        />
        {pasteSplit && (
          <p role="status" className="theme-text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold">
            <span>Split into the question and {pasteSplit.optionCount} options.</span>
            <button
              type="button"
              onClick={undoPasteSplit}
              className={joinClasses('min-h-0 rounded-lg bg-transparent px-1 py-0.5 text-xs font-black underline shadow-none', theme.accentText)}
            >
              Undo
            </button>
          </p>
        )}
      </div>

      {/* A "tick on the paper" question: the page with its rings. Its own
          figure is only that page repeated for older apps, so the figure
          control is hidden rather than offering to remove it. */}
      <TickPagePreview
        question={question}
        onPickAnswer={index => set('correctAnswer', index)}
        onEditRings={patch => applyOptionPatch(patch, { removed: Boolean(patch?.options) })}
      />

      {!figureIsTickPageFallback(question) && <ImageUpload
        label="Upload Question Image"
        hint="Optional · JPG, PNG, WEBP · max 5 MB — or pick a diagram from the library"
        imageUrl={question.imageUrl}
        diagram={question.imageDiagram}
        uploading={question.imageUploading}
        uploadStep={question.imageUploadStep}
        onFileSelect={file => {
          // Picking an upload clears any prior library diagram in the same slot.
          if (question.imageDiagram) set('imageDiagram', null)
          onImageUpload(sectionIndex, file)
        }}
        onRemove={() => onImageRemove(sectionIndex)}
        onCrop={onImageCrop && question.imageUrl ? () => onImageCrop(sectionIndex, question.imageUrl, question) : undefined}
        // Offered on EVERY question of a paper-linked quiz, as maps already
        // are. Gating on a known source page hid it from every question an
        // admin added by hand, which is every question of a quiz typed in
        // without the AI importer. With no page recorded, the editor opens the
        // page last cropped from (see resolveCropStartPage).
        onCropFromPage={onCropFromPage ? () => onCropFromPage(sectionIndex, question) : undefined}
        cropFromPageNumber={Number(question.figureMeta?.sourcePage ?? question.sourcePage) || null}
        onPickDiagram={() => setDiagramTarget({ kind: 'question' })}
        onRemoveDiagram={() => set('imageDiagram', null)}
        theme={theme}
      />}

      {(question.imageUrl || question.imageDiagram) && !figureIsTickPageFallback(question) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="theme-text-muted text-xs font-black uppercase tracking-wide">Image position</span>
          <select
            value={question.imagePosition ?? 'above'}
            onChange={event => set('imagePosition', event.target.value === 'above' ? null : event.target.value)}
            className={joinClasses('theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none', theme.focus)}
          >
            {IMAGE_POSITION_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      )}

      {isDiagramLabel ? (
        <div className="space-y-2">
          <p className="theme-text-muted text-xs font-bold">
            Label the Diagram — upload an image above, then click each part to drop a numbered marker and type its name. Learners type the name of every numbered part.
          </p>
          {!question.imageUrl ? (
            <div className="theme-bg-subtle theme-text-muted rounded-xl border-2 border-dashed theme-border p-4 text-center text-xs font-bold">
              Upload an image first to place numbered markers.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Click-to-place picker. Every click drops a NEW numbered marker
                  at the normalised (x, y) of the click; the answer for each is
                  typed in the list below. Capped at 20 (schema limit). */}
              <div
                className={joinClasses('relative cursor-crosshair overflow-hidden rounded-xl border-2', theme.cardBorder)}
                onPointerDown={event => {
                  const labels = Array.isArray(question.diagramLabels) ? question.diagramLabels : []
                  if (labels.length >= 20) return
                  const rect = event.currentTarget.getBoundingClientRect()
                  if (rect.width <= 0 || rect.height <= 0) return
                  const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
                  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
                  set('diagramLabels', [...labels, { x, y, text: '' }])
                }}
              >
                <img
                  src={safeImageSrc(question.imageUrl)}
                  alt=""
                  draggable={false}
                  className="block w-full select-none object-contain"
                />
                {(Array.isArray(question.diagramLabels) ? question.diagramLabels : []).map((label, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className="pointer-events-none absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-[var(--accent)] text-xs font-black text-white shadow"
                    style={{ left: `${(Number(label?.x) || 0) * 100}%`, top: `${(Number(label?.y) || 0) * 100}%` }}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>
              {(Array.isArray(question.diagramLabels) ? question.diagramLabels : []).length === 0 ? (
                <p className="text-xs font-bold text-accent-text">Click on the image to add your first numbered part.</p>
              ) : (
                <div className="space-y-2">
                  {question.diagramLabels.map((label, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-full border-2 border-slate-900 bg-accent-tint text-sm font-black text-slate-900">{i + 1}</span>
                      <input
                        value={String(label?.text ?? '')}
                        onChange={event => {
                          const next = question.diagramLabels.map((l, j) => (j === i ? { ...l, text: event.target.value } : l))
                          set('diagramLabels', next)
                        }}
                        placeholder={`Name of part ${i + 1}`}
                        className={joinClasses('theme-input flex-1 rounded-lg border px-3 py-2 text-sm outline-none', theme.focus)}
                      />
                      <button
                        type="button"
                        onClick={() => set('diagramLabels', question.diagramLabels.filter((_, j) => j !== i))}
                        className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
                        aria-label={`Remove part ${i + 1}`}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="theme-text-muted text-xs">
                Tip: accept alternative spellings by separating them with <span className="font-bold theme-text">/</span> (e.g. <span className="font-bold theme-text">Vegetable/Vegetables</span>). Marking ignores case and extra spaces.
              </p>
            </div>
          )}
        </div>
      ) : isHotspot ? (
        <div className="space-y-2">
          <p className="theme-text-muted text-xs font-bold">
            Hotspot — upload an image above, then click on it to place the target
          </p>
          {!(question.imageUrl) ? (
            <div className="theme-bg-subtle theme-text-muted rounded-xl border-2 border-dashed theme-border p-4 text-center text-xs font-bold">
              Upload an image first to place a hotspot target.
            </div>
          ) : (
            <div className="space-y-2">
              {/* Click-to-place picker.
                  pointerdown handler converts the click offset to normalised
                  (x, y) in [0, 1] using the rendered element rect. Stores
                  with the existing radius (default 0.05). */}
              <div
                className={joinClasses('relative cursor-crosshair overflow-hidden rounded-xl border-2', theme.cardBorder)}
                onPointerDown={event => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  if (rect.width <= 0 || rect.height <= 0) return
                  const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
                  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
                  const r = (question.correctRegion && Number.isFinite(question.correctRegion.radius))
                    ? question.correctRegion.radius
                    : 0.05
                  set('correctRegion', { x, y, radius: r })
                }}
              >
                <img
                  src={safeImageSrc(question.imageUrl)}
                  alt=""
                  draggable={false}
                  className="block w-full select-none object-contain"
                />
                {question.correctRegion && Number.isFinite(question.correctRegion.x) && (
                  <span
                    aria-hidden="true"
                    className="theme-accent-bg pointer-events-none absolute rounded-full border-2 border-[var(--accent)] opacity-60"
                    style={{
                      left:   `${(question.correctRegion.x - question.correctRegion.radius) * 100}%`,
                      top:    `${(question.correctRegion.y - question.correctRegion.radius) * 100}%`,
                      width:  `${question.correctRegion.radius * 2 * 100}%`,
                      // Use width for height so the on-screen circle is a true
                      // circle even on landscape images (radius is normalised
                      // to width, see hotspotGrading.js).
                      paddingTop: `${question.correctRegion.radius * 2 * 100}%`,
                    }}
                  />
                )}
              </div>
              <div className="flex items-center gap-3">
                <label className="theme-text-muted text-xs font-bold">Target radius</label>
                <input
                  type="range"
                  min="0.02"
                  max="0.3"
                  step="0.01"
                  value={question.correctRegion?.radius ?? 0.05}
                  onChange={event => {
                    const radius = Number(event.target.value)
                    if (!Number.isFinite(radius)) return
                    const existing = question.correctRegion ?? { x: 0.5, y: 0.5 }
                    set('correctRegion', { x: existing.x, y: existing.y, radius })
                  }}
                  className="flex-1"
                />
                <span className="theme-text text-xs font-bold">
                  {((question.correctRegion?.radius ?? 0.05) * 100).toFixed(0)}%
                </span>
              </div>
              {!question.correctRegion && (
                <p className="text-xs font-bold text-accent-text">
                  Click on the image to place the target.
                </p>
              )}
            </div>
          )}
        </div>
      ) : isNumeric ? (
        <div className="space-y-2">
          <p className="theme-text-muted text-xs font-bold">
            Numeric answer — accepted within ±tolerance of the correct value
          </p>
          <NoAnswerNote question={question} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="theme-accent-bg flex items-center gap-2 rounded-xl border-2 border-[var(--accent)] p-3">
              <span className={joinClasses('text-lg', theme.accentText)}>=</span>
              <input
                type="number"
                step="any"
                value={isAnswerMissing(question) ? '' : Number(question.correctAnswer) || 0}
                onChange={event => {
                  // An empty box is "no answer yet", never 0.
                  const raw = event.target.value
                  const parsed = Number(raw)
                  set('correctAnswer', raw === '' || !Number.isFinite(parsed) ? '' : parsed)
                }}
                placeholder="Correct answer (e.g. 3.14)"
                className="theme-text flex-1 border-none bg-transparent text-sm font-semibold outline-none"
              />
            </div>
            <div className="theme-bg-subtle flex items-center gap-2 rounded-xl border-2 theme-border p-3">
              <span className="text-lg theme-text-muted">±</span>
              <input
                type="number"
                min="0"
                step="any"
                value={resolveNumericTolerance(question)}
                onChange={event => {
                  const raw = event.target.value
                  const parsed = raw === '' ? 0 : Number(raw)
                  const range = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
                  // One number, stored under two names.
                  set('tolerance', range)
                  set('numericTolerance', range)
                }}
                placeholder="Tolerance (0 = exact match)"
                className="theme-text flex-1 border-none bg-transparent text-sm font-semibold outline-none"
              />
            </div>
          </div>
          <p className="theme-text-muted text-xs">
            Worked example: correct answer <span className="font-bold theme-text">3.14</span>, tolerance <span className="font-bold theme-text">0.01</span> accepts any typed answer between 3.13 and 3.15.
          </p>
        </div>
      ) : isFillBlanks ? (
        <FillBlanksFields question={question} theme={theme} set={set} />
      ) : isTextAnswer ? (
        <TextAnswerField question={question} theme={theme} set={set} />
      ) : (
        <div className="space-y-2">
          <p className="theme-text-muted text-xs font-bold">
            {optionsAsTextarea
              ? 'Sentence-ordering — paste each candidate paragraph variant as one option'
              : 'Answer choices - click the radio to mark the correct one'}
          </p>
          <NoAnswerNote question={question} />
          {question.options.map((option, optionIndex) => {
            const optionMedia = Array.isArray(question.optionMedia) ? question.optionMedia[optionIndex] : null
            const showOptionImage = !isTrueFalse && !optionsAsTextarea
            const optionUploading = question.optionImageUploadingIndex === optionIndex
            const optionUploadStep = optionUploading ? question.optionImageUploadStep : null
            return (
              <div key={`${question.localId}-${optionIndex}`} className="space-y-2">
                {/* Wrapper used to be <label>, but a label auto-focuses its
                    first input on click — which toggled the radio every time
                    a teacher clicked inside the (new) rich option editor. A
                    plain <div> with the radio + letter sat as their own
                    clickable affordances avoids that hijacking. */}
                <div
                  className={joinClasses(
                    'flex gap-3 rounded-xl border-2 p-3 transition-colors',
                    optionsAsTextarea ? 'items-start' : 'items-center',
                    question.correctAnswer === optionIndex ? theme.radioBorder : 'theme-border hover:border-[var(--accent)]',
                  )}
                >
                  <input
                    type="radio"
                    name={`standalone-correct-${question.localId}`}
                    checked={question.correctAnswer === optionIndex}
                    onChange={() => set('correctAnswer', optionIndex)}
                    className={joinClasses('accent-[var(--accent)] flex-shrink-0 cursor-pointer', optionsAsTextarea && 'mt-2')}
                    aria-label={`Mark option ${QUESTION_LETTERS[optionIndex]} as correct`}
                  />
                  {/* Letter badge: click target for sighted users. The
                      adjacent radio already carries the "Mark option X as
                      correct" aria-label, so we omit it here — otherwise
                      screen readers would announce the same instruction
                      twice (once for the radio, once for this button). */}
                  <button
                    type="button"
                    onClick={() => set('correctAnswer', optionIndex)}
                    className={joinClasses(
                      'flex h-6 w-6 flex-shrink-0 cursor-pointer items-center justify-center rounded-full text-xs font-black',
                      optionsAsTextarea && 'mt-1',
                      question.correctAnswer === optionIndex ? 'theme-accent-fill theme-on-accent' : 'theme-bg-subtle theme-text-muted',
                    )}
                  >
                    {isTrueFalse ? (optionIndex === 0 ? 'T' : 'F') : QUESTION_LETTERS[optionIndex]}
                  </button>
                  {optionsAsTextarea ? (
                    <textarea
                      value={plainOptionText(option)}
                      onChange={event => setOption(optionIndex, event.target.value)}
                      placeholder={`Paragraph ordering ${QUESTION_LETTERS[optionIndex]}`}
                      rows={4}
                      className="theme-text flex-1 resize-y border-none bg-transparent text-sm leading-relaxed outline-none"
                    />
                  ) : isTrueFalse ? (
                    // True / False questions hard-code the two option
                    // labels. The field is read-only — disabled inputs
                    // can't fire onChange, so we omit the handler too
                    // (no setter could ever be triggered, and an unused
                    // handler is just dead weight + a lint warning).
                    <input
                      readOnly
                      value={optionIndex === 0 ? 'True' : 'False'}
                      disabled
                      className="theme-text flex-1 border-none bg-transparent text-sm outline-none disabled:opacity-80"
                    />
                  ) : optionsAsPlainText ? (
                    // Spelling / punctuation / sentence-ordering questions
                    // need exact-character matching. Tiptap normalises
                    // whitespace and rewrites characters (smart quotes
                    // etc.) which would obscure the very characters being
                    // tested — so these subtypes keep the plain input.
                    <input
                      value={plainOptionText(option)}
                      onChange={event => setOption(optionIndex, event.target.value)}
                      placeholder={`Option ${QUESTION_LETTERS[optionIndex]}`}
                      className="theme-text flex-1 border-none bg-transparent text-sm outline-none"
                      spellCheck={false}
                    />
                  ) : (
                    // Standard MCQ option: rich math editor with the compact
                    // toolbar (Bold/Italic/Underline + sup/sub + Grade-7 math
                    // tools). Lets teachers write 1/3 as a stacked fraction,
                    // 3² with superscript, 313₅ with number-base, etc.
                    <div className="flex-1 min-w-0 mcq-option-rich">
                      <QuizRichField
                        value={option}
                        onChange={(json) => setOption(optionIndex, json)}
                        placeholder={`Option ${QUESTION_LETTERS[optionIndex]}`}
                        minHeight={36}
                        compact
                        toolbarVariant="compact"
                        resetKey={aiResetKey}
                      />
                    </div>
                  )}
                  {question.correctAnswer === optionIndex && (
                    <span className={joinClasses('flex-shrink-0 text-xs font-black', optionsAsTextarea && 'mt-2', theme.accentText)}>✓ Correct</span>
                  )}
                  <RemoveOptionButton question={question} optionIndex={optionIndex} onApply={applyOptionPatch} />
                </div>
                {showOptionImage && onOptionImageUpload && (
                  <div className="pl-12 space-y-1.5">
                    <OptionImageUpload
                      imageUrl={optionMedia?.imageUrl}
                      diagram={optionMedia?.diagram}
                      uploading={optionUploading}
                      uploadStep={optionUploadStep}
                      onFileSelect={file => {
                        // Picking an upload clears any prior library diagram in the same slot.
                        if (optionMedia?.diagram) setOptionMedia(optionIndex, { diagram: undefined })
                        onOptionImageUpload(sectionIndex, optionIndex, file)
                      }}
                      onRemove={() => {
                        setOptionMedia(optionIndex, null)
                        if (onOptionImageRemove) onOptionImageRemove(sectionIndex, optionIndex)
                      }}
                      onPickDiagram={() => setDiagramTarget({ kind: 'option', optionIndex })}
                      onRemoveDiagram={() => setOptionMedia(optionIndex, null)}
                      onCropFromPage={onOptionCropFromPage
                        ? () => onOptionCropFromPage(sectionIndex, optionIndex, question)
                        : undefined}
                      optionLetter={QUESTION_LETTERS[optionIndex]}
                      theme={theme}
                    />
                    {(optionMedia?.imageUrl || optionMedia?.diagram) && (
                      <input
                        required
                        value={optionMedia.alt ?? ''}
                        onChange={event => setOptionMedia(optionIndex, { alt: event.target.value })}
                        placeholder="Describe this image (required for accessibility)"
                        aria-label={`Alt text for option ${QUESTION_LETTERS[optionIndex]} image`}
                        className={joinClasses(
                          smallFieldClass(theme),
                          !optionMedia.alt?.trim() && 'border-red-300',
                        )}
                      />
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <AddOptionButton question={question} theme={theme} onApply={applyOptionPatch} />
        </div>
      )}

      <DiagramPicker
        open={Boolean(diagramTarget)}
        initial={
          diagramTarget?.kind === 'question'
            ? question.imageDiagram
            : diagramTarget?.kind === 'option'
              ? Array.isArray(question.optionMedia) && question.optionMedia[diagramTarget.optionIndex]?.diagram
              : null
        }
        onClose={() => setDiagramTarget(null)}
        onConfirm={diagram => {
          if (!diagramTarget) return
          if (diagramTarget.kind === 'question') {
            // Library diagrams are mutually exclusive with uploaded images.
            // Pick one clears the other so the renderer never has to choose.
            if (question.imageUrl) set('imageUrl', null)
            set('imageDiagram', diagram)
            // A question's FIRST figure defaults to below the text.
            if (!question.imageUrl && !question.imageDiagram && !question.imagePosition) {
              set('imagePosition', imagePositionForUpload({ currentPosition: question.imagePosition }))
            }
          } else if (diagramTarget.kind === 'option') {
            const i = diagramTarget.optionIndex
            const existing = Array.isArray(question.optionMedia) && question.optionMedia[i]
            // Clear any prior uploaded image on the same slot so a future
            // saved doc has at most one of imageUrl / diagram per option.
            setOptionMedia(i, { diagram, imageUrl: undefined, alt: existing?.alt ?? '' })
          }
          setDiagramTarget(null)
        }}
      />

      <div className="space-y-2">
        <textarea
          value={question.diagramText || ''}
          onChange={event => set('diagramText', event.target.value)}
          placeholder="Diagram description (optional)"
          rows={2}
          className={joinClasses('theme-input w-full resize-none rounded-xl border px-3 py-2 text-xs placeholder:text-gray-400 outline-none', theme.focus)}
        />
        <div className="space-y-2">
          <FieldHeader title="Explanation" badge="Shown after attempt" />
          <QuizRichField
            value={question.explanation}
            onChange={nextValue => set('explanation', nextValue)}
            placeholder="Explain the answer, steps, or reasoning..."
            minHeight={112}
            compact
            resetKey={aiResetKey}
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            value={question.topic}
            onChange={event => set('topic', event.target.value)}
            placeholder="Topic (e.g. Fractions)"
            className={joinClasses('flex-1', smallFieldClass(theme))}
          />
          <div className="theme-border flex items-center gap-1.5 rounded-lg border px-2.5 py-2">
            <span className="theme-text-muted text-xs font-bold">Marks:</span>
            <input
              type="number"
              min={1}
              max={20}
              value={question.marks}
              onChange={event => set('marks', clampInt(event.target.value, 1, 20, 1))}
              className="theme-text w-10 bg-transparent text-center text-xs font-black outline-none"
            />
          </div>
          <ValidationStatusChip question={question} />
          <ImportProvenanceBadge question={question} />
          <ShowOnPaperLink question={question} onShowOnPaper={onShowOnPaper} />
        </div>
        <CbcMetaFields question={question} theme={theme} set={set} />
      </div>
    </div>
  )
})

const PassageQuestionCard = memo(function PassageQuestionCard({
  question,
  questionIndex,
  questionNumber,
  totalPassageQuestions,
  totalQuestions: _totalQuestions,
  sectionIndex,
  onChange,
  onRemove,
  onMove,
  onOptionImageUpload,
  onOptionImageRemove,
  onOptionCropFromPage,
  onShowOnPaper,
  passageOptions = null,
  currentSectionId = null,
  onMoveToPassage,
  passageImageUrl = '',
  groupLabel = 'passage',
  quizContext = {},
  theme,
}) {
  // Diagram-picker state local to this passage question.
  const [diagramTarget, setDiagramTarget] = useState(null)
  // Bumped after an AI edit so the in-place rich-text editors remount and
  // re-read the patched value (see QuizRichField.resetKey).
  const [aiResetKey, setAiResetKey] = useState(0)

  function set(field, value) {
    onChange(sectionIndex, questionIndex, field, value)
  }

  function applyAiPatch(patch) {
    if (patch.text != null) set('text', patch.text)
    if (Array.isArray(patch.options)) set('options', patch.options)
    if (patch.correctAnswer != null) set('correctAnswer', patch.correctAnswer)
    if (patch.explanation != null) set('explanation', patch.explanation)
    setAiResetKey(k => k + 1)
  }

  function setOption(optionIndex, value) {
    const nextOptions = [...question.options]
    nextOptions[optionIndex] = value
    onChange(sectionIndex, questionIndex, 'options', nextOptions)
  }

  // See StandaloneQuestionCard.applyOptionPatch.
  function applyOptionPatch(patch, { removed = false } = {}) {
    if (!patch) return
    Object.entries(patch).forEach(([field, value]) => set(field, value))
    if (removed) setAiResetKey(k => k + 1)
  }

  function setOptionMedia(optionIndex, mediaPatch) {
    const existing = Array.isArray(question.optionMedia) ? question.optionMedia : []
    // Index-align with the real options[] (NOT the fixed A–F letter list) so an
    // image attached to option 4 of a 4-option question lands on the right slot
    // instead of being padded onto a phantom 5th/6th option.
    const next = question.options.map((_, i) => existing[i] ?? null)
    if (mediaPatch === null) {
      next[optionIndex] = null
    } else {
      const prev = next[optionIndex] && typeof next[optionIndex] === 'object' ? next[optionIndex] : {}
      next[optionIndex] = {
        ...prev,
        ...mediaPatch,
        alt: mediaPatch.alt ?? prev.alt ?? '',
      }
    }
    onChange(sectionIndex, questionIndex, 'optionMedia', next)
  }

  const subtype = question.subtype ?? null
  const subtypeBadge = subtype ? SUBTYPE_LABEL[subtype] : null
  const optionsAsPlainText = subtype === 'spelling' || subtype === 'punctuation' || subtype === 'sentence_ordering'
  const optionsAsTextarea = subtype === 'sentence_ordering'
  const isTrueFalse = question.type === 'tf' || question.type === 'truefalse'
  const isTextAnswer = question.type === 'short_answer' || question.type === 'fill' || question.type === 'essay'
  const hasOptionRows = isTrueFalse || (question.type ?? 'mcq') === 'mcq'

  return (
    <div data-question-id={question.localId} className="theme-card theme-border theme-text space-y-4 rounded-2xl border p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="theme-accent-bg theme-accent-text rounded-full px-3 py-1 text-xs font-black">
            Q{questionNumber} · {questionIndex + 1} of {totalPassageQuestions} in this {groupLabel}
          </span>
          {subtypeBadge && (
            <span className="theme-bg-subtle theme-text rounded-full border theme-border px-2 py-0.5 text-[11px] font-black">
              {subtypeBadge}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <QuestionAiAssistant
            question={question}
            subject={quizContext.subject}
            grade={quizContext.grade}
            passageImageUrl={passageImageUrl}
            onApply={applyAiPatch}
          />
          <select
            value={question.type === 'truefalse' ? 'tf' : question.type}
            // A tick-on-the-paper question stays multiple choice: another
            // type would leave rings on the page with no options behind them.
            disabled={hasTickPage(question)}
            title={hasTickPage(question) ? 'Answered on the printed page — the type cannot be changed here' : undefined}
            onChange={event => {
              applyQuestionTypeChange(question, event.target.value, set)
              // The option boxes below read their text once, when they mount.
              setAiResetKey(k => k + 1)
            }}
            className="theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
          >
            {passageTypeOptions(question.type).map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {question.type === 'mcq' && (
            <select
              value={question.subtype ?? ''}
              onChange={event => set('subtype', event.target.value || null)}
              className="theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              title="MCQ subtype"
            >
              {SUBTYPE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          )}
          {Array.isArray(passageOptions) && passageOptions.length > 1 && onMoveToPassage && currentSectionId && (
            <select
              value={currentSectionId}
              onChange={event => {
                const target = event.target.value
                if (target && target !== currentSectionId) {
                  onMoveToPassage(currentSectionId, question.localId || question._id, target)
                }
              }}
              className="theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              title="Link this question to another passage"
            >
              {passageOptions.map(option => (
                <option key={option.id} value={option.id}>Linked: {option.label}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onMove(sectionIndex, questionIndex, -1)}
            disabled={questionIndex === 0}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove(sectionIndex, questionIndex, 1)}
            disabled={questionIndex === totalPassageQuestions - 1}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onRemove(sectionIndex, questionIndex)}
            className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
          >
            Remove
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <FieldHeader title="Question Text" badge="Required" />
        <QuizRichField
          value={question.text}
          onChange={nextValue => set('text', nextValue)}
          placeholder="Write the question for this passage..."
          minHeight={128}
          compact
          resetKey={aiResetKey}
        />
      </div>

      <TickPagePreview
        question={question}
        onPickAnswer={index => set('correctAnswer', index)}
        onEditRings={patch => applyOptionPatch(patch, { removed: Boolean(patch?.options) })}
      />

      {isTextAnswer ? (
        <TextAnswerField question={question} theme={theme || THEMES.create} set={set} />
      ) : !hasOptionRows ? (
        <p className="theme-text-muted text-xs font-bold">
          This question type cannot be edited under a {groupLabel}. Choose another type above, or add it as a question on its own.
        </p>
      ) : (
      <div className="space-y-2">
        <p className="theme-text-muted text-xs font-bold">
          {optionsAsTextarea
            ? 'Sentence-ordering — paste each candidate paragraph variant as one option'
            : 'Answer choices'}
        </p>
        <NoAnswerNote question={question} />
        {question.options.map((_, optionIndex) => {
          // Render one row per real option — NOT a fixed A–F list. A passage
          // MCQ with 4 options must show 4 slots; iterating QUESTION_LETTERS
          // painted 6 rows, where the extra two wrote `undefined` into options[]
          // and corrupted the option count on edit.
          const letter = QUESTION_LETTERS[optionIndex]
          const optionMedia = Array.isArray(question.optionMedia) ? question.optionMedia[optionIndex] : null
          const optionUploading = question.optionImageUploadingIndex === optionIndex
          const optionUploadStep = optionUploading ? question.optionImageUploadStep : null
          const showOptionImage = !isTrueFalse && !optionsAsTextarea
          // Passage cards use a default theme; we fall back to THEMES.create when none provided.
          const cardTheme = theme || THEMES.create
          return (
            <div key={`${question.localId}-${optionIndex}`} className="space-y-2">
              {/* Wrapper is a <div>, not <label> — clicking inside the
                  rich option editor must NOT auto-toggle the radio
                  (which is what a label would do with its first input
                  descendant). */}
              <div
                className={joinClasses(
                  'flex gap-3 rounded-xl border-2 p-3 transition-colors',
                  optionsAsTextarea ? 'items-start' : 'items-center',
                  question.correctAnswer === optionIndex ? 'border-[var(--accent)] theme-accent-bg' : 'theme-border hover:border-[var(--accent)]',
                )}
              >
                <input
                  type="radio"
                  name={`passage-correct-${question.localId}`}
                  checked={question.correctAnswer === optionIndex}
                  onChange={() => set('correctAnswer', optionIndex)}
                  className={joinClasses('accent-[var(--accent)] flex-shrink-0 cursor-pointer', optionsAsTextarea && 'mt-2')}
                  aria-label={`Mark option ${letter} as correct`}
                />
                {/* Letter badge — see equivalent block in StandaloneQuestionCard
                    for why this button has no aria-label (would duplicate
                    the adjacent radio's announcement). */}
                <button
                  type="button"
                  onClick={() => set('correctAnswer', optionIndex)}
                  className={joinClasses(
                    'flex h-6 w-6 flex-shrink-0 cursor-pointer items-center justify-center rounded-full text-xs font-black',
                    optionsAsTextarea && 'mt-1',
                    question.correctAnswer === optionIndex ? 'theme-accent-fill theme-on-accent' : 'theme-bg-subtle theme-text-muted',
                  )}
                >
                  {isTrueFalse ? (optionIndex === 0 ? 'T' : 'F') : letter}
                </button>
                {isTrueFalse ? (
                  // The two labels are fixed, as on a standalone card.
                  <input
                    readOnly
                    value={optionIndex === 0 ? 'True' : 'False'}
                    disabled
                    className="theme-text flex-1 border-none bg-transparent text-sm outline-none disabled:opacity-80"
                  />
                ) : optionsAsTextarea ? (
                  <textarea
                    value={plainOptionText(question.options[optionIndex])}
                    onChange={event => setOption(optionIndex, event.target.value)}
                    placeholder={`Paragraph ordering ${letter}`}
                    rows={4}
                    className="theme-text flex-1 resize-y border-none bg-transparent text-sm leading-relaxed outline-none"
                  />
                ) : optionsAsPlainText ? (
                  // Spelling / punctuation subtypes need exact-character
                  // matching — keep the plain input. See standalone block
                  // above for the rationale.
                  <input
                    value={plainOptionText(question.options[optionIndex])}
                    onChange={event => setOption(optionIndex, event.target.value)}
                    placeholder={`Option ${letter}`}
                    className="theme-text flex-1 border-none bg-transparent text-sm outline-none"
                    spellCheck={false}
                  />
                ) : (
                  <div className="flex-1 min-w-0 mcq-option-rich">
                    <QuizRichField
                      value={question.options[optionIndex]}
                      onChange={(json) => setOption(optionIndex, json)}
                      placeholder={`Option ${letter}`}
                      minHeight={36}
                      compact
                      toolbarVariant="compact"
                      resetKey={aiResetKey}
                    />
                  </div>
                )}
                <RemoveOptionButton question={question} optionIndex={optionIndex} onApply={applyOptionPatch} />
              </div>
              {showOptionImage && onOptionImageUpload && (
                <div className="pl-12 space-y-1.5">
                  <OptionImageUpload
                    imageUrl={optionMedia?.imageUrl}
                    diagram={optionMedia?.diagram}
                    uploading={optionUploading}
                    uploadStep={optionUploadStep}
                    onFileSelect={file => {
                      if (optionMedia?.diagram) setOptionMedia(optionIndex, { diagram: undefined })
                      onOptionImageUpload(sectionIndex, questionIndex, optionIndex, file)
                    }}
                    onRemove={() => {
                      setOptionMedia(optionIndex, null)
                      if (onOptionImageRemove) onOptionImageRemove(sectionIndex, questionIndex, optionIndex)
                    }}
                    onPickDiagram={() => setDiagramTarget({ kind: 'option', optionIndex })}
                    onRemoveDiagram={() => setOptionMedia(optionIndex, null)}
                    onCropFromPage={onOptionCropFromPage
                      ? () => onOptionCropFromPage(sectionIndex, questionIndex, optionIndex, question)
                      : undefined}
                    optionLetter={letter}
                    theme={cardTheme}
                  />
                  {(optionMedia?.imageUrl || optionMedia?.diagram) && (
                    <input
                      required
                      value={optionMedia.alt ?? ''}
                      onChange={event => setOptionMedia(optionIndex, { alt: event.target.value })}
                      placeholder="Describe this image (required for accessibility)"
                      aria-label={`Alt text for option ${letter} image`}
                      className={joinClasses(
                        smallFieldClass(cardTheme),
                        !optionMedia.alt?.trim() && 'border-red-300',
                      )}
                    />
                  )}
                </div>
              )}
            </div>
          )
        })}
        <AddOptionButton question={question} theme={theme || THEMES.create} onApply={applyOptionPatch} />
      </div>
      )}

      <DiagramPicker
        open={Boolean(diagramTarget)}
        initial={
          diagramTarget?.kind === 'option' && Array.isArray(question.optionMedia)
            ? question.optionMedia[diagramTarget.optionIndex]?.diagram
            : null
        }
        onClose={() => setDiagramTarget(null)}
        onConfirm={diagram => {
          if (diagramTarget?.kind === 'option') {
            const i = diagramTarget.optionIndex
            const existing = Array.isArray(question.optionMedia) && question.optionMedia[i]
            setOptionMedia(i, { diagram, imageUrl: undefined, alt: existing?.alt ?? '' })
          }
          setDiagramTarget(null)
        }}
      />

      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto]">
        <input
          value={question.topic}
          onChange={event => set('topic', event.target.value)}
          placeholder="Topic (optional)"
          className="theme-input rounded-lg border px-2.5 py-2 text-xs placeholder:text-gray-400 outline-none focus:border-[var(--accent)]"
        />
        <div className="theme-border flex items-center gap-1.5 rounded-lg border px-2.5 py-2">
          <span className="theme-text-muted text-xs font-bold">Marks:</span>
          <input
            type="number"
            min={1}
            max={20}
            value={question.marks}
            onChange={event => set('marks', clampInt(event.target.value, 1, 20, 1))}
            className="theme-text w-10 bg-transparent text-center text-xs font-black outline-none"
          />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ValidationStatusChip question={question} />
          <ImportProvenanceBadge question={question} />
          <ShowOnPaperLink question={question} onShowOnPaper={onShowOnPaper} />
        </div>
      </div>
      <CbcMetaFields question={question} theme={theme || THEMES.create} set={set} />

      <div className="space-y-2">
        <FieldHeader title="Explanation" badge="Shown after attempt" />
        <QuizRichField
          value={question.explanation}
          onChange={nextValue => set('explanation', nextValue)}
          placeholder="Add the explanation for this passage question..."
          minHeight={96}
          compact
          resetKey={aiResetKey}
        />
      </div>
    </div>
  )
})

const PassageSectionCard = memo(function PassageSectionCard({
  section,
  sectionIndex,
  canMoveUp,
  canMoveDown,
  totalQuestions,
  questionNumbers,
  storyNumber,
  parts,
  theme,
  onPassageChange,
  onPassageToggle,
  onPassageRemove,
  onPassageMove,
  onPassageImageUpload,
  onPassageImageRemove,
  onPassageImageCrop,
  onPassageCropFromPage,
  onPassageQuestionChange,
  onPassageQuestionRemove,
  onPassageQuestionMove,
  onPassageQuestionOptionImageUpload,
  onPassageQuestionOptionImageRemove,
  onPassageQuestionOptionCropFromPage,
  onShowOnPaper,
  onPassageAddQuestion,
  onAssignToPart,
  comprehensionPassages = null,
  onMoveQuestionToPassage,
  quizContext = {},
}) {
  const passage = section.passage
  const isMap = passage.passageKind === 'map'
  const labels = isMap
    ? {
      kindBadge: 'Map Questions',
      storyPrefix: 'Map',
      tagline: 'Upload the map once, then attach all related questions below it.',
      collapsedFallback: 'Untitled map',
      cardHeading: 'Map',
      titlePlaceholder: 'Map title (optional)',
      passageFieldTitle: 'Map description',
      passageFieldBadge: 'Optional',
      passageFieldPlaceholder: 'Add optional notes describing this map (locations, scale, key features)...',
      imageLabel: 'Upload Map Image',
      imageHint: 'Required for maps · JPG, PNG, WEBP · max 5 MB',
      addQuestionButton: '+ Add Question to Map',
      noQuestionsText: 'Add at least one question before saving this quiz.',
    }
    : {
      kindBadge: 'Comprehension Passage',
      storyPrefix: 'Story',
      tagline: 'Add the passage once, then attach all related questions below it.',
      collapsedFallback: 'Untitled passage',
      cardHeading: 'Passage',
      titlePlaceholder: 'Title (optional)',
      passageFieldTitle: 'Passage / Story',
      passageFieldBadge: 'Required',
      passageFieldPlaceholder: 'Paste or type the passage / story here...',
      imageLabel: 'Upload Passage Image',
      imageHint: 'Optional · JPG, PNG, WEBP · max 5 MB',
      addQuestionButton: '+ Add Question to Passage',
      noQuestionsText: 'Add at least one question before saving this quiz.',
    }
  const isCollapsed = Boolean(passage.collapsed)
  const childNumbers = (passage.questions || [])
    .map(question => questionNumbers[question.localId])
    .filter(Boolean)
  const firstQ = childNumbers[0]
  const lastQ = childNumbers[childNumbers.length - 1]
  const questionRangeLabel = firstQ
    ? (firstQ === lastQ ? `QUESTION ${firstQ}` : `QUESTIONS ${firstQ}-${lastQ}`)
    : null

  return (
    <div className="theme-accent-bg theme-text theme-border space-y-4 rounded-2xl border-2 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {storyNumber ? (
              <span className="theme-card theme-border theme-accent-text rounded-full border px-3 py-1 text-xs font-black uppercase tracking-wide">
                {labels.storyPrefix} {storyNumber}
              </span>
            ) : (
              <span className="theme-card theme-border theme-accent-text rounded-full border px-3 py-1 text-xs font-black">
                {labels.kindBadge}
              </span>
            )}
            {questionRangeLabel && (
              <span className="theme-accent-text theme-card rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide">
                {questionRangeLabel}
              </span>
            )}
            <span className="theme-accent-text text-xs font-bold">
              {passage.questions.length} question{passage.questions.length === 1 ? '' : 's'}
            </span>
          </div>
          {!isCollapsed && (
            <p className="theme-text mt-2 text-sm font-bold leading-relaxed">
              {labels.tagline}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {Array.isArray(parts) && parts.length > 0 && onAssignToPart && (
            <select
              value={section.partId ?? ''}
              onChange={event => onAssignToPart(section.id, event.target.value || null)}
              className="theme-input max-w-full rounded-lg border px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              title="Move this passage into a Part"
            >
              <option value="">Ungrouped</option>
              {parts.map((part, partIndex) => (
                <option key={part.id} value={part.id}>{partLabel(partIndex)} · {part.title || 'Untitled'}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onPassageToggle(sectionIndex)}
            className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm"
          >
            {isCollapsed ? 'Expand' : 'Collapse'}
          </button>
          <button
            type="button"
            onClick={() => onPassageMove(sectionIndex, -1)}
            disabled={!canMoveUp}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onPassageMove(sectionIndex, 1)}
            disabled={!canMoveDown}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onPassageRemove(sectionIndex)}
            className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
          >
            Remove
          </button>
        </div>
      </div>

      {isCollapsed ? (
        <div className="theme-card theme-border rounded-xl border px-4 py-3">
          <p className="theme-text text-sm font-black">{passage.title || labels.collapsedFallback}</p>
          {passage.passageText ? (
            <RichContent value={passage.passageText} className="theme-text-muted mt-2 line-clamp-3 text-sm leading-relaxed" />
          ) : (
            <p className="theme-text-muted mt-1 text-sm leading-relaxed">
              {isMap ? 'No map description yet.' : 'No passage text yet.'}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="theme-card theme-border space-y-3 rounded-2xl border p-4">
              <h3 className="theme-text text-sm font-black">{labels.cardHeading}</h3>
              <input
                value={passage.title}
                onChange={event => onPassageChange(sectionIndex, 'title', event.target.value)}
                placeholder={labels.titlePlaceholder}
                className="theme-input w-full rounded-xl border-2 px-3 py-2.5 text-sm placeholder:text-gray-400 outline-none focus:border-[var(--accent)]"
              />
              <div className="space-y-2">
                <FieldHeader title="Instructions" badge="Optional" />
                <QuizRichField
                  value={passage.instructions}
                  onChange={nextValue => onPassageChange(sectionIndex, 'instructions', nextValue)}
                  placeholder={isMap
                    ? 'Add optional instructions for this map...'
                    : 'Add optional instructions for this passage...'}
                  minHeight={96}
                  compact
                />
              </div>
              <div className="space-y-2">
                <FieldHeader title={labels.passageFieldTitle} badge={labels.passageFieldBadge} />
                <QuizRichField
                  value={passage.passageText}
                  onChange={nextValue => onPassageChange(sectionIndex, 'passageText', nextValue)}
                  placeholder={labels.passageFieldPlaceholder}
                  minHeight={isMap ? 160 : 256}
                />
              </div>
              <ImageUpload
                label={labels.imageLabel}
                hint={labels.imageHint}
                imageUrl={passage.imageUrl}
                uploading={passage.imageUploading}
                uploadStep={passage.imageUploadStep}
                onFileSelect={file => onPassageImageUpload(sectionIndex, file)}
                onRemove={() => onPassageImageRemove(sectionIndex)}
                onCrop={onPassageImageCrop && passage.imageUrl ? () => onPassageImageCrop(sectionIndex, passage.imageUrl, passage) : undefined}
                // Offered on EVERY map/passage of a paper-linked quiz, not only
                // ones the importer located: a map added by hand has no
                // figureMeta.sourcePage, and gating on it hid the only way to
                // crop it from the paper. With no known page the modal opens
                // on page 1 and its Prev/Next buttons find the right one.
                onCropFromPage={onPassageCropFromPage
                  ? () => onPassageCropFromPage(sectionIndex, passage)
                  : undefined}
                cropFromPageNumber={Number(passage.figureMeta?.sourcePage) || null}
                theme={theme}
              />
            </div>

            <div className="space-y-3">
              <div className="theme-card theme-border rounded-2xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="theme-text text-sm font-black">
                      {isMap ? 'Questions About This Map' : 'Questions Under Passage'}
                    </h3>
                    <p className="theme-text-muted mt-1 text-xs font-bold">
                      {isMap
                        ? 'Each question stays linked to this map.'
                        : 'Each question stays linked to this passage.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPassageAddQuestion(sectionIndex)}
                    className="theme-accent-fill theme-on-accent min-h-0 rounded-xl px-4 py-2 text-sm font-black hover:opacity-90"
                  >
                    {labels.addQuestionButton}
                  </button>
                </div>
              </div>

              {passage.questions.length === 0 ? (
                <div className="theme-card theme-border rounded-2xl border-2 border-dashed px-4 py-8 text-center">
                  <p className="theme-text font-bold">No linked questions yet</p>
                  <p className="theme-text-muted mt-1 text-sm">Add at least one question before saving this quiz.</p>
                </div>
              ) : (
                passage.questions.map((question, questionIndex) => (
                  <PassageQuestionCard
                    key={question.localId}
                    question={question}
                    questionIndex={questionIndex}
                    questionNumber={questionNumbers[question.localId] || questionIndex + 1}
                    totalPassageQuestions={passage.questions.length}
                    totalQuestions={totalQuestions}
                    sectionIndex={sectionIndex}
                    onChange={onPassageQuestionChange}
                    onRemove={onPassageQuestionRemove}
                    onMove={onPassageQuestionMove}
                    onOptionImageUpload={onPassageQuestionOptionImageUpload}
                    onOptionImageRemove={onPassageQuestionOptionImageRemove}
                    onOptionCropFromPage={onPassageQuestionOptionCropFromPage}
                    onShowOnPaper={onShowOnPaper}
                    passageOptions={isMap ? null : comprehensionPassages}
                    currentSectionId={section.id}
                    onMoveToPassage={isMap ? null : onMoveQuestionToPassage}
                    passageImageUrl={passage.imageUrl || ''}
                    groupLabel={isMap ? 'map' : 'passage'}
                    quizContext={quizContext}
                    theme={theme}
                  />
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
})

// Sticky bulk-action toolbar surfaced when ≥1 standalone question is
// selected. Sits above the question list and exposes the two bulk actions
// that actually save time when cleaning up an imported 60-question past
// paper: delete N and re-mark N to a uniform value. Type changes intentionally
// stay per-card — switching mcq ↔ short_answer ↔ truefalse rewrites options
// and correctAnswer in ways a teacher needs to see one question at a time.
const BULK_INPUT_CLASS = 'rounded-lg border-2 border-amber-300 bg-white px-2 py-1 text-sm font-bold text-amber-900 placeholder:text-amber-400 outline-none focus:border-amber-600'

function BulkActionBar({ count, theme, onClear, onDelete, onSetMarks, onApplyPatch, onMerge, onSuggestTopics }) {
  const [marksInput, setMarksInput] = useState('')
  // "Tag all" form state — applied together via one sanitized patch so a
  // half-filled form only touches the fields the teacher actually set.
  const [showTags, setShowTags] = useState(false)
  // Pinned below the page header and the row of question numbers, both of
  // which used to cover it on a phone.
  const barRef = useRef(null)
  const [topOffset, setTopOffset] = useState(8)
  useLayoutEffect(() => {
    if (count <= 0) return undefined
    const update = () => {
      const strip = document.querySelector('.quiz-jump-strip')
      setTopOffset(measureTopChrome(barRef.current) + 6 + (strip ? strip.offsetHeight + 6 : 0))
    }
    update()
    window.addEventListener('resize', update, { passive: true })
    return () => window.removeEventListener('resize', update)
  }, [count])
  const [tagForm, setTagForm] = useState({
    topic: '', subtopic: '', competency: '', specificOutcome: '', curriculum: '', difficulty: '', bloom: '',
  })
  if (count <= 0) return null

  const setTag = (field) => (event) => {
    const value = event.target.value
    setTagForm(current => ({ ...current, [field]: value }))
  }
  const tagFormHasInput = Object.values(tagForm).some(value => String(value).trim())

  function applyTags() {
    if (!onApplyPatch || !tagFormHasInput) return
    onApplyPatch(tagForm)
    setTagForm({ topic: '', subtopic: '', competency: '', specificOutcome: '', curriculum: '', difficulty: '', bloom: '' })
    setShowTags(false)
  }

  return (
    <div
      role="region"
      aria-label={`${count} questions selected`}
      ref={barRef}
      style={{ top: topOffset }}
      className="sticky z-[19] theme-card theme-border space-y-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 shadow-md"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-black text-amber-900">
          {count} selected
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <label className="text-xs font-black text-amber-900">Marks:</label>
          <input
            type="number"
            min={1}
            max={20}
            value={marksInput}
            onChange={event => setMarksInput(event.target.value)}
            placeholder="1-20"
            className={joinClasses('w-16', BULK_INPUT_CLASS)}
          />
          <button
            type="button"
            onClick={() => {
              const value = clampInt(marksInput, 1, 20, NaN)
              if (Number.isFinite(value)) {
                onSetMarks(value)
                setMarksInput('')
              }
            }}
            disabled={!marksInput.trim()}
            className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-black text-white shadow-sm transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply
          </button>
        </div>
        {onApplyPatch && (
          <button
            type="button"
            onClick={() => setShowTags(current => !current)}
            className="rounded-lg border-2 border-amber-400 px-3 py-1 text-xs font-black text-amber-900 transition-colors hover:bg-amber-100"
            aria-expanded={showTags}
          >
            🏷 Tag all{showTags ? ' ▲' : ' ▼'}
          </button>
        )}
        {onSuggestTopics && (
          <button
            type="button"
            onClick={onSuggestTopics}
            title="AI suggests a topic for each selected question. You tick the ones to keep."
            className="rounded-lg border-2 border-amber-400 px-3 py-1 text-xs font-black text-amber-900 transition-colors hover:bg-amber-100"
          >
            ✨ Suggest topics
          </button>
        )}
        {onMerge && count >= 2 && (
          <button
            type="button"
            onClick={onMerge}
            title="Combine the selected questions into the first one (fixes an import that split one question)"
            className="rounded-lg border-2 border-amber-400 px-3 py-1 text-xs font-black text-amber-900 transition-colors hover:bg-amber-100"
          >
            ⇤ Merge {count}
          </button>
        )}
        <button
          type="button"
          onClick={onDelete}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-black text-white shadow-sm transition-colors hover:bg-red-700"
        >
          Delete {count}
        </button>
        <button
          type="button"
          onClick={onClear}
          className={joinClasses(
            'ml-auto rounded-lg border-2 px-3 py-1.5 text-xs font-black transition-colors',
            theme?.button || 'border-amber-700 text-amber-900 hover:bg-amber-100',
          )}
        >
          Clear
        </button>
      </div>

      {showTags && onApplyPatch && (
        <div className="grid gap-2 border-t-2 border-amber-200 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <input value={tagForm.topic} onChange={setTag('topic')} placeholder="Topic" maxLength={200} className={BULK_INPUT_CLASS} />
          <input value={tagForm.subtopic} onChange={setTag('subtopic')} placeholder="Subtopic" maxLength={200} className={BULK_INPUT_CLASS} />
          <input value={tagForm.competency} onChange={setTag('competency')} placeholder="Competency" maxLength={200} className={BULK_INPUT_CLASS} />
          <input value={tagForm.curriculum} onChange={setTag('curriculum')} placeholder="Curriculum (e.g. CBC 2023)" maxLength={100} className={BULK_INPUT_CLASS} />
          <input value={tagForm.specificOutcome} onChange={setTag('specificOutcome')} placeholder="Specific outcome" maxLength={500} className={joinClasses('sm:col-span-2', BULK_INPUT_CLASS)} />
          <select value={tagForm.difficulty} onChange={setTag('difficulty')} className={BULK_INPUT_CLASS} aria-label="Difficulty for all selected">
            <option value="">Difficulty — keep</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <select value={tagForm.bloom} onChange={setTag('bloom')} className={BULK_INPUT_CLASS} aria-label="Bloom's level for all selected">
            <option value="">Bloom&apos;s — keep</option>
            <option value="remember">Remember</option>
            <option value="understand">Understand</option>
            <option value="apply">Apply</option>
            <option value="analyze">Analyze</option>
            <option value="evaluate">Evaluate</option>
            <option value="create">Create</option>
          </select>
          <button
            type="button"
            onClick={applyTags}
            disabled={!tagFormHasInput}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-black text-white shadow-sm transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2 lg:col-span-4"
          >
            Apply to {count} selected (only filled fields)
          </button>
        </div>
      )}
    </div>
  )
}

// A slim "insert a question here" affordance that sits BETWEEN question cards
// (and at the top of each group). Subtle by default so a 60-question paper
// isn't cluttered, and emphasised on hover/focus. Tapping it asks the parent to
// splice a fresh blank question into that exact slot — the new card takes the
// next printed number and everything below shifts up, so a teacher can fill an
// importer gap (e.g. a question skipped between 31 and 32) in place instead of
// adding at the bottom and walking it up by hand.
function InsertQuestionDivider({ onInsert }) {
  return (
    <div className="group/ins relative my-0.5 flex items-center justify-center">
      <div
        aria-hidden="true"
        className="theme-border pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 border-t border-dashed opacity-0 transition-opacity group-hover/ins:opacity-100"
      />
      <button
        type="button"
        onClick={onInsert}
        aria-label="Insert a new question here"
        title="Insert a new question here"
        className="theme-border theme-card theme-text-muted hover:theme-text relative z-10 inline-flex min-h-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-black opacity-40 transition-all hover:opacity-100 hover:shadow-sm focus-visible:opacity-100"
      >
        <span aria-hidden="true">＋</span>
        <span className="hidden sm:inline">Insert question</span>
      </button>
    </div>
  )
}

// "Add N multiple-choice questions" — the row under the Add Question choices.
// Typing up a 50-question paper by hand used to mean fifty trips through the
// menu; this hands the parent ONE call with the count (and the Part to put
// them in, when the quiz has Parts) so they land in one state update.
function AddManyQuestionsRow({ parts, theme, onAddMany }) {
  const [countInput, setCountInput] = useState('10')
  const [partId, setPartId] = useState('')
  const count = clampInt(countInput, 1, MAX_BULK_ADD_QUESTIONS, NaN)
  const valid = Number.isFinite(count) && countInput.trim() !== ''
  // A Part removed while the menu is open must not receive questions.
  const livePartId = parts.some(part => part.id === partId) ? partId : ''

  function submit(event) {
    event.preventDefault()
    if (!valid) return
    onAddMany({ count, partId: livePartId || null })
  }

  return (
    <form
      onSubmit={submit}
      // Our own clamp decides, and the button states the number it will add;
      // the browser's min/max check would block "750" with a tooltip instead.
      noValidate
      className="theme-bg-subtle theme-border flex flex-wrap items-center gap-2 rounded-2xl border-2 p-4 md:col-span-3"
    >
      <label htmlFor="add-many-count" className="theme-text text-sm font-black">
        Add many at once
      </label>
      <input
        id="add-many-count"
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_BULK_ADD_QUESTIONS}
        step={1}
        value={countInput}
        onChange={event => setCountInput(event.target.value)}
        onBlur={() => { if (valid) setCountInput(String(count)) }}
        aria-describedby="add-many-hint"
        className={joinClasses('theme-input w-20 rounded-xl border-2 px-3 py-2 text-sm font-black outline-none transition-colors', theme.focus)}
      />
      <span className="theme-text-muted text-xs font-bold">blank multiple-choice questions</span>
      {parts.length > 0 && (
        <select
          value={livePartId}
          onChange={event => setPartId(event.target.value)}
          aria-label="Where to add the questions"
          className={joinClasses('theme-input min-w-0 max-w-full rounded-xl border-2 px-3 py-2 text-xs font-bold outline-none transition-colors', theme.focus)}
        >
          <option value="">Not in a Part</option>
          {parts.map((part, index) => (
            <option key={part.id} value={part.id}>
              {partLabel(index)}{part.title ? ` — ${part.title}` : ''}
            </option>
          ))}
        </select>
      )}
      <button
        type="submit"
        disabled={!valid}
        className={joinClasses(
          'min-h-0 rounded-xl border-2 px-4 py-2 text-sm font-black transition-all disabled:cursor-not-allowed disabled:opacity-50',
          theme.button,
        )}
      >
        {valid ? `+ Add ${count} question${count === 1 ? '' : 's'}` : '+ Add questions'}
      </button>
      <p id="add-many-hint" className="theme-text-muted w-full text-xs font-bold">
        1 to {MAX_BULK_ADD_QUESTIONS}. They are added at the end{parts.length > 0 ? ' of the place you choose' : ''}, numbered on from the last question.
      </p>
    </form>
  )
}

function AddQuestionMenu({ onAddStandalone, onAddPassage, onAddMap, onAddManyStandalone, parts = EMPTY_PARTS, variant }) {
  const [open, setOpen] = useState(false)
  const theme = THEMES[variant] || THEMES.create

  function choose(action) {
    action()
    setOpen(false)
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        className={joinClasses(
          'w-full min-h-0 rounded-2xl border-2 border-dashed py-4 font-black transition-all',
          theme.button,
        )}
      >
        + Add Question
      </button>
      {open && (
        <div className="theme-card theme-border grid gap-3 rounded-2xl border p-4 shadow-sm md:grid-cols-3">
          <button
            type="button"
            onClick={() => choose(onAddStandalone)}
            className="theme-bg-subtle theme-border hover:theme-card min-h-0 rounded-2xl border-2 p-4 text-left transition-colors"
          >
            <p className="theme-text text-sm font-black">Multiple Choice</p>
            <p className="theme-text-muted mt-1 text-xs font-bold leading-relaxed">
              Add a normal standalone question. You can still switch it to true/false, short answer, or diagram later.
            </p>
          </button>
          <button
            type="button"
            onClick={() => choose(onAddPassage)}
            className="theme-accent-bg theme-border hover:theme-card min-h-0 rounded-2xl border-2 p-4 text-left transition-colors"
          >
            <p className="theme-accent-text text-sm font-black">Comprehension Passage</p>
            <p className="theme-text-muted mt-1 text-xs font-bold leading-relaxed">
              Add one passage or story, then attach multiple linked questions under it.
            </p>
          </button>
          {onAddMap && (
            <button
              type="button"
              onClick={() => choose(onAddMap)}
              className="theme-accent-bg theme-border hover:theme-card min-h-0 rounded-2xl border-2 p-4 text-left transition-colors"
            >
              <p className="theme-accent-text text-sm font-black">Map Questions</p>
              <p className="theme-text-muted mt-1 text-xs font-bold leading-relaxed">
                Upload one map image, then attach multiple questions that refer to it. Same layout as a passage.
              </p>
            </button>
          )}
          {onAddManyStandalone && (
            <AddManyQuestionsRow
              parts={parts}
              theme={theme}
              onAddMany={request => choose(() => onAddManyStandalone(request))}
            />
          )}
        </div>
      )}
    </div>
  )
}

function PartCard({
  part,
  partIndex,
  totalParts,
  theme,
  children,
  memberCount,
  onChange,
  onMove,
  onRemove,
}) {
  const [exampleOpen, setExampleOpen] = useState(false)
  return (
    <div className="theme-card theme-border space-y-4 rounded-2xl border p-5 shadow-elev-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-1 min-w-0 items-center gap-2">
          <span className={joinClasses('rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide', theme.badge)}>
            {partLabel(partIndex)}
          </span>
          <input
            value={part.title}
            onChange={event => onChange(part.id, 'title', event.target.value)}
            placeholder='Part title (e.g. "QUESTIONS 1-15")'
            className={joinClasses('flex-1 min-w-0 rounded-xl border-2 px-3 py-2 text-sm font-black outline-none transition-colors theme-input', theme.focus)}
          />
          <span className="theme-text-muted whitespace-nowrap text-xs font-bold">
            {memberCount} {memberCount === 1 ? 'item' : 'items'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onMove(part.id, -1)}
            disabled={partIndex === 0}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove(part.id, 1)}
            disabled={partIndex === totalParts - 1}
            className="theme-text-muted min-h-0 bg-transparent p-1 text-sm shadow-none hover:theme-text disabled:opacity-30"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onRemove(part.id)}
            className="min-h-0 rounded-lg bg-transparent px-2 py-1 text-xs font-bold text-red-500 shadow-none hover:bg-red-50 hover:text-red-600"
          >
            Remove Part
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <FieldHeader title="Part instructions" badge="Optional" />
        <QuizRichField
          value={part.instructions}
          onChange={nextValue => onChange(part.id, 'instructions', nextValue)}
          placeholder="Add the shared instructions for this Part (e.g. 'Each question contains a sentence from which a word is missing...')"
          minHeight={96}
          compact
        />
      </div>

      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setExampleOpen(open => !open)}
          className="theme-text-muted hover:theme-text min-h-0 bg-transparent px-0 py-0 text-xs font-black uppercase tracking-wide shadow-none"
        >
          {exampleOpen ? '▾' : '▸'} Worked Example {exampleOpen ? '' : '(optional)'}
        </button>
        {exampleOpen && (
          <QuizRichField
            value={part.example}
            onChange={nextValue => onChange(part.id, 'example', nextValue)}
            placeholder="Add a worked example (shown to learners before the Part's questions)..."
            minHeight={96}
            compact
          />
        )}
      </div>

      {memberCount === 0 ? (
        <div className="theme-bg-subtle theme-border rounded-xl border-2 border-dashed px-4 py-6 text-center">
          <p className="theme-text-muted text-xs font-bold">No questions in this Part yet — use a question's "Move to Part" dropdown below to add one.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {children}
        </div>
      )}
    </div>
  )
}

export default function QuizSectionsEditor({
  variant = 'create',
  sections,
  parts = [],
  // { subject, grade } — passed to each question card so the per-question
  // "✨ AI" assistant can make grade/subject-appropriate edits.
  quizContext = {},
  questionNumbers,
  // Map<question.localId, errorCount> — populated when the parent
  // editor wires `collectQuizIssues` into a per-question map. Each card
  // shows a small red badge when its count > 0 so teachers can spot
  // questions that need fixes without opening the checklist modal.
  issueCountsByLocalId = null,
  totalQuestions,
  onStandaloneChange,
  onStandaloneRemove,
  onStandaloneMove,
  onStandaloneImageUpload,
  onStandaloneImageRemove,
  onStandaloneImageCrop,
  // "Crop from page N of the source paper" — called with (sectionIndex,
  // question). Optional; only wired when the quiz is linked to an uploaded
  // past paper, so the button never renders for hand-authored quizzes.
  onStandaloneCropFromPage,
  onStandaloneOptionImageUpload,
  onStandaloneOptionImageRemove,
  // Crop an option's picture from the source paper — (sectionIndex,
  // optionIndex, question). Optional, like onStandaloneCropFromPage.
  onStandaloneOptionCropFromPage,
  onPassageChange,
  onPassageToggle,
  onPassageRemove,
  onPassageMove,
  onPassageImageUpload,
  onPassageImageRemove,
  onPassageImageCrop,
  // Passage twin of onStandaloneCropFromPage — (sectionIndex, passage).
  onPassageCropFromPage,
  onPassageQuestionChange,
  onPassageQuestionRemove,
  onPassageQuestionMove,
  onPassageQuestionOptionImageUpload,
  onPassageQuestionOptionImageRemove,
  // Passage twin — (sectionIndex, questionIndex, optionIndex, question).
  onPassageQuestionOptionCropFromPage,
  onPassageAddQuestion,
  // Insert a blank standalone question at a chosen slot (between two cards or
  // at the top of a group). Called with { anchorId, mode: 'after'|'before',
  // partId }. Optional — the between-card insert affordances only render when
  // the parent wires this in.
  onInsertStandalone,
  // Add several blank multiple-choice questions in one go. Called with
  // { count, partId } (partId null = not in a Part). Optional — the "Add many
  // at once" row only renders when the parent wires this in.
  onAddManyStandalone,
  onAddStandalone,
  onAddPassage,
  onAddMap,
  onAddPart,
  onPartChange,
  onPartMove,
  onPartRemove,
  onAssignSectionToPart,
  onShuffleSections,
  // Manual comprehension-grouping controls. Optional — the dropdown + bulk
  // button only render when the parent wires these in.
  //   onMoveQuestionToPassage(fromSectionId, questionLocalId, toSectionId)
  //   onAutoGroupComprehension()  — keyword-regroup every comprehension run
  onMoveQuestionToPassage,
  onAutoGroupComprehension,
  // Merge the selected standalone sections into the first (document order).
  // Optional — the Merge button only renders when the parent wires this in.
  //   onMergeSections(sectionIds: string[])
  onMergeSections,
  // (page) => void — turn the paper panel to a page. Optional: with none, no
  // card offers "Show on paper".
  onShowOnPaper,
  // A jump asking for one question's card to be opened: { localId }. The
  // parent passes a NEW object per jump; the same object is acted on once.
  revealQuestion = null,
  emptyStateTitle = 'No questions yet',
  emptyStateDescription = 'Click "Add Question" below to start building this quiz.',
}) {
  const theme = THEMES[variant] || THEMES.create
  const sortedParts = useMemo(
    () => [...(parts || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [parts],
  )
  const partsAvailable = sortedParts.length > 0 && Boolean(onAssignSectionToPart)

  // Bulk-select state. Only standalone questions participate — passage
  // sub-questions are typically ≤5 per passage and don't have the same
  // cleanup pain. The Set is keyed by section.id so it survives reorder.
  // Stale ids (after a single-card delete) are filtered out at the
  // render/action sites rather than fighting React effects.
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  // Editor-level action awaiting ConfirmDialog approval —
  // 'bulk-delete' | 'shuffle' | 'autogroup' | null.
  const [pendingAction, setPendingAction] = useState(null)
  const toggleSelect = useCallback(function toggleSelect(sectionId) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(sectionId)) next.delete(sectionId)
      else next.add(sectionId)
      return next
    })
  }, [])
  const clearSelection = useCallback(function clearSelection() {
    setSelectedIds(new Set())
  }, [])

  // Collapsed question cards. View state only — keyed by section.id so it
  // survives a reorder, never written to the quiz, and gone on reload. A new
  // card is not in the set, so it starts open. Rules: lib/questionCollapse.
  const [collapsedIds, setCollapsedIds] = useState(() => new Set())
  // Cards drawn so far (lib/deferredCards). Opening a long quiz used to build
  // every card's rich-text editors at once — ~7 per question — which froze
  // the page. Now the first few cards are drawn straight away and the rest
  // when they scroll near the screen. Monotonic: a drawn card stays drawn.
  const [canDefer] = useState(() => canDeferCards())
  const [drawnIds, setDrawnIds] = useState(() => new Set())
  const markDrawn = useCallback(function markDrawn(sectionId) {
    setDrawnIds(prev => withDrawn(prev, [sectionId]))
  }, [])
  const toggleCollapse = useCallback(function toggleCollapse(sectionId) {
    setCollapsedIds(prev => toggleCollapsed(prev, sectionId))
  }, [])
  // A jump to a collapsed card opens it. Adjusted during render (not in an
  // effect) so the card is open in the same paint the request arrives in.
  const [handledReveal, setHandledReveal] = useState(null)
  if (revealQuestion && revealQuestion !== handledReveal) {
    setHandledReveal(revealQuestion)
    const sectionId = collapsedSectionForQuestion(sections, collapsedIds, revealQuestion.localId)
    if (sectionId) setCollapsedIds(prev => toggleCollapsed(prev, sectionId))
    // A jump to a card that is not drawn yet draws it, so the jump's second
    // pass (scrollToCard) lands on the real card.
    const holderId = sectionIdForQuestion(sections, revealQuestion.localId)
    if (holderId) setDrawnIds(prev => withDrawn(prev, [holderId]))
  }
  const collapseTotals = collapseCounts(sections, collapsedIds, issueCountsByLocalId, COLLAPSE_OPTIONS)
  function collapseFinished() {
    setCollapsedIds(prev => addCollapsed(prev, finishedSectionIds(sections, issueCountsByLocalId, COLLAPSE_OPTIONS)))
  }
  function collapseAll() {
    setCollapsedIds(new Set(collapsibleSectionIds(sections)))
  }
  function expandAll() {
    setCollapsedIds(new Set())
  }

  // Build a stable iteration order: ungrouped sections first (preserving the
  // sections[] order), then each Part with its members in sections[] order.
  // Story numbering follows the same iteration so STORY 1 / STORY 2 etc match
  // what the learner will see when the runner is later upgraded.
  const sectionPartOf = section => {
    if (section.kind === 'passage') return section.partId ?? null
    return section.question?.partId ?? null
  }
  const sectionIndexById = new Map(sections.map((section, index) => [section.id, index]))
  const groupedByPart = new Map(sortedParts.map(part => [part.id, []]))
  // A card whose Part no longer exists (the Part was deleted, then the card
  // brought back with Undo) belongs to no Part; it must not vanish.
  const ungrouped = sections.filter(section => !groupedByPart.has(sectionPartOf(section)))
  sections.forEach(section => {
    const partId = sectionPartOf(section)
    if (partId && groupedByPart.has(partId)) {
      groupedByPart.get(partId).push(section)
    }
  })

  // Compute story numbers across all passage sections in iteration order.
  let storyCounter = 0
  const storyNumberById = new Map()
  const allInOrder = [
    ...ungrouped,
    ...sortedParts.flatMap(part => groupedByPart.get(part.id) || []),
  ]
  allInOrder.forEach(section => {
    if (section.kind === 'passage') {
      storyCounter += 1
      storyNumberById.set(section.id, storyCounter)
    }
  })

  // Passage options for the per-question "Linked passage" dropdown. Only
  // comprehension passages (not maps) participate, labelled by their title or a
  // "Passage N" fallback so a teacher can move a question to the right text.
  // Built from a content signature (id + title + story number per passage) so
  // PassageSectionCard receives a STABLE array identity while typing question
  // text — it only changes when a passage is added/removed/retitled/reordered.
  // Keying on `sections` directly would hand a new array every keystroke and
  // defeat the passage cards' React.memo.
  const comprehensionSource = allInOrder.filter(
    section => section.kind === 'passage' && (section.passage?.passageKind ?? 'comprehension') !== 'map',
  )
  const comprehensionSignature = comprehensionSource
    .map(section => `${section.id}:${storyNumberById.get(section.id)}:${String(section.passage?.title ?? '').trim()}`)
    .join('|')
  const comprehensionPassages = useMemo(
    () => comprehensionSource.map(section => ({
      id: section.id,
      label: String(section.passage?.title ?? '').trim() || `Passage ${storyNumberById.get(section.id)}`,
    })),
    // comprehensionSignature captures every input that affects the output.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comprehensionSignature],
  )
  const canAutoGroup = Boolean(onAutoGroupComprehension) && comprehensionPassages.length >= 2

  // Which cards are drawn now. The first few in display order always are;
  // a handful of newly added cards are drawn at once (a teacher who adds a
  // question expects to see it), but a whole imported paper stays deferred.
  const displayIdsKey = allInOrder.map(section => section.id).join('|')
  const eagerIds = useMemo(
    () => eagerSectionIds(allInOrder),
    // displayIdsKey captures every input that affects the output.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayIdsKey],
  )
  const previousDisplayIdsRef = useRef(null)
  useEffect(() => {
    if (!canDefer) return
    const ids = displayIdsKey ? displayIdsKey.split('|') : []
    const added = idsToDrawOnAdd(previousDisplayIdsRef.current, ids)
    previousDisplayIdsRef.current = ids
    // Eager cards join the drawn set so they stay drawn if they move down.
    setDrawnIds(prev => withDrawn(prev, [...eagerIds, ...added]))
  }, [canDefer, displayIdsKey, eagerIds])

  function renderSection(section) {
    const sectionIndex = sectionIndexById.get(section.id) ?? 0
    // ↑/↓ move a card within its own group (lib/sectionMove), so they stop at
    // the group's ends rather than the ends of the whole list.
    const canMoveUp = moveTargetIndex(sections, sectionIndex, -1) >= 0
    const canMoveDown = moveTargetIndex(sections, sectionIndex, 1) >= 0
    if (!isCardDrawn({ sectionId: section.id, canDefer, eagerIds, drawn: drawnIds })) {
      const number = section.kind === 'passage'
        ? null
        : (questionNumbers?.[section.question?.localId] || sectionIndex + 1)
      return (
        <DeferredCardPlaceholder
          key={section.id}
          section={section}
          label={number ? `Question ${number}…` : 'Passage…'}
          onNear={markDrawn}
        />
      )
    }
    if (section.kind === 'passage') {
      return (
        <PassageSectionCard
          key={sectionCardKey(section)}
          section={section}
          sectionIndex={sectionIndex}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          totalQuestions={totalQuestions}
          questionNumbers={questionNumbers}
          storyNumber={storyNumberById.get(section.id)}
          parts={partsAvailable ? sortedParts : EMPTY_PARTS}
          theme={theme}
          onPassageChange={onPassageChange}
          onPassageToggle={onPassageToggle}
          onPassageRemove={onPassageRemove}
          onPassageMove={onPassageMove}
          onPassageImageUpload={onPassageImageUpload}
          onPassageImageRemove={onPassageImageRemove}
          onPassageImageCrop={onPassageImageCrop}
          onPassageCropFromPage={onPassageCropFromPage}
          onPassageQuestionChange={onPassageQuestionChange}
          onPassageQuestionRemove={onPassageQuestionRemove}
          onPassageQuestionMove={onPassageQuestionMove}
          onPassageQuestionOptionImageUpload={onPassageQuestionOptionImageUpload}
          onPassageQuestionOptionImageRemove={onPassageQuestionOptionImageRemove}
          onPassageQuestionOptionCropFromPage={onPassageQuestionOptionCropFromPage}
          onShowOnPaper={onShowOnPaper}
          onPassageAddQuestion={onPassageAddQuestion}
          onAssignToPart={onAssignSectionToPart}
          comprehensionPassages={comprehensionPassages}
          onMoveQuestionToPassage={onMoveQuestionToPassage}
          quizContext={quizContext}
        />
      )
    }
    return (
      <StandaloneQuestionCard
        key={sectionCardKey(section)}
        question={section.question}
        questionNumber={questionNumbers[section.question.localId] || sectionIndex + 1}
        totalQuestions={totalQuestions}
        sectionIndex={sectionIndex}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        sectionId={section.id}
        parts={partsAvailable ? sortedParts : EMPTY_PARTS}
        isNew={!section.question._id}
        isSelected={selectedIds.has(section.id)}
        onToggleSelect={toggleSelect}
        issueCount={issueCountsByLocalId?.get(section.question.localId) || 0}
        onChange={onStandaloneChange}
        onRemove={onStandaloneRemove}
        onMove={onStandaloneMove}
        onImageUpload={onStandaloneImageUpload}
        onImageRemove={onStandaloneImageRemove}
        onImageCrop={onStandaloneImageCrop}
        onCropFromPage={onStandaloneCropFromPage}
        onOptionImageUpload={onStandaloneOptionImageUpload}
        onOptionImageRemove={onStandaloneOptionImageRemove}
        onOptionCropFromPage={onStandaloneOptionCropFromPage}
        onShowOnPaper={onShowOnPaper}
        onAssignToPart={onAssignSectionToPart}
        isCollapsed={collapsedIds.has(section.id)}
        onToggleCollapse={toggleCollapse}
        quizContext={quizContext}
        theme={theme}
      />
    )
  }

  // Build the list of (sectionIndex, sectionId) for currently-selected
  // standalone cards. Stale ids (already-deleted sections) are skipped.
  // The list is rebuilt on every render so it's always consistent with
  // the sections[] prop.
  function selectedStandaloneIndexes() {
    const result = []
    sections.forEach((section, index) => {
      if (section.kind === 'passage') return
      if (selectedIds.has(section.id)) result.push(index)
    })
    return result
  }
  const liveSelectedCount = selectedStandaloneIndexes().length

  const bulkDelete = useCallback(function bulkDelete() {
    const indexes = selectedStandaloneIndexes()
    if (!indexes.length || !onStandaloneRemove) return
    setPendingAction('bulk-delete')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, selectedIds, onStandaloneRemove])

  // Selection can't change while the dialog is open (it's modal), so
  // recomputing the indexes at confirm time matches what was requested.
  function performBulkDelete() {
    setPendingAction(null)
    const indexes = selectedStandaloneIndexes()
    if (!indexes.length || !onStandaloneRemove) return
    // Delete in DESCENDING index order so earlier deletions don't shift
    // the indices of later targets. React's functional setState (in the
    // parent's removeStandaloneSection) sees the latest sections[] on
    // each call, so a desc sort gives a correct cumulative result.
    indexes.sort((a, b) => b - a).forEach(idx => onStandaloneRemove(idx))
    clearSelection()
  }

  const bulkSetMarks = useCallback(function bulkSetMarks(value) {
    const indexes = selectedStandaloneIndexes()
    if (!indexes.length || !onStandaloneChange) return
    indexes.forEach(idx => onStandaloneChange(idx, 'marks', value))
    clearSelection()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, selectedIds, onStandaloneChange, clearSelection])

  // "Tag all" — apply one sanitized field patch (topic / CBC tags /
  // difficulty / Bloom's / marks) to every selected card. Routes through the
  // same per-field onStandaloneChange as single-card edits, so the normal
  // dirty → autosave path applies. Junk/empty fields are dropped by
  // sanitizeBulkPatch before anything touches a card.
  const bulkApplyPatch = useCallback(function bulkApplyPatch(rawPatch) {
    const patch = sanitizeBulkPatch(rawPatch)
    const fields = Object.entries(patch)
    const indexes = selectedStandaloneIndexes()
    if (!indexes.length || !fields.length || !onStandaloneChange) return
    indexes.forEach(idx => {
      fields.forEach(([field, value]) => onStandaloneChange(idx, field, value))
    })
    clearSelection()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, selectedIds, onStandaloneChange, clearSelection])

  // "✨ Suggest topics": the AI suggests, staff tick. Opening snapshots the
  // selection; applying routes each ticked topic through the same per-field
  // onStandaloneChange as typing in the Topic box.
  const [topicSuggestItems, setTopicSuggestItems] = useState(null)
  function openTopicSuggest() {
    const items = selectedStandaloneIndexes()
      .map(idx => sections[idx])
      .filter(section => section?.question)
      .map((section, i) => ({
        id: section.id,
        number: questionNumbers?.[section.question.localId] || i + 1,
        question: section.question,
      }))
    if (items.length) setTopicSuggestItems(items)
  }
  function applySuggestedTopics(changes) {
    if (onStandaloneChange) {
      changes.forEach(({ id, topic }) => {
        const idx = sections.findIndex(section => section.id === id)
        if (idx >= 0) onStandaloneChange(idx, 'topic', topic)
      })
    }
    setTopicSuggestItems(null)
    clearSelection()
  }
  const allEditorQuestions = useMemo(
    () => sections.filter(section => section?.question).map(section => section.question),
    [sections],
  )

  const bulkMerge = useCallback(function bulkMerge() {
    if (!onMergeSections) return
    if (selectedStandaloneIndexes().length < 2) return
    setPendingAction('bulk-merge')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, selectedIds, onMergeSections])

  // Selection can't change while the dialog is open (modal), so recomputing
  // the id list at confirm time matches what was requested. Ids go over in
  // DOCUMENT order — the first one is the survivor the rest merge into.
  function performBulkMerge() {
    setPendingAction(null)
    if (!onMergeSections) return
    const ids = sections
      .filter(section => section.kind !== 'passage' && section.kind !== 'pagebreak' && selectedIds.has(section.id))
      .map(section => section.id)
    if (ids.length < 2) return
    onMergeSections(ids)
    clearSelection()
  }

  const handleShuffleClick = useCallback(function handleShuffleClick() {
    if (!onShuffleSections) return
    if (totalQuestions < 2) return
    setPendingAction('shuffle')
  }, [onShuffleSections, totalQuestions])

  const canShuffle = Boolean(onShuffleSections) && totalQuestions >= 2

  const handleAutoGroupClick = useCallback(function handleAutoGroupClick() {
    if (!onAutoGroupComprehension) return
    setPendingAction('autogroup')
  }, [onAutoGroupComprehension])

  // Render a group's cards with "insert question here" dividers woven between
  // them (and one at the very top of the group). `partId` keeps an inserted
  // question in the same Part / Section as its neighbours (null = ungrouped).
  // No-op wrapper when the parent didn't wire onInsertStandalone.
  function renderGroupWithInserts(members, partId) {
    if (!onInsertStandalone || members.length === 0) return members.map(renderSection)
    const nodes = []
    nodes.push(
      <InsertQuestionDivider
        key={`ins-top-${partId ?? 'ungrouped'}`}
        onInsert={() => onInsertStandalone({ anchorId: members[0].id, mode: 'before', partId: partId ?? null })}
      />,
    )
    members.forEach(section => {
      nodes.push(renderSection(section))
      nodes.push(
        <InsertQuestionDivider
          key={`ins-after-${section.id}`}
          onInsert={() => onInsertStandalone({ anchorId: section.id, mode: 'after', partId: partId ?? null })}
        />,
      )
    })
    return nodes
  }

  return (
    <div className="space-y-4">
      <BulkActionBar
        count={liveSelectedCount}
        theme={theme}
        onClear={clearSelection}
        onDelete={bulkDelete}
        onSetMarks={bulkSetMarks}
        onApplyPatch={onStandaloneChange ? bulkApplyPatch : undefined}
        onSuggestTopics={onStandaloneChange ? openTopicSuggest : undefined}
        onMerge={onMergeSections ? bulkMerge : undefined}
      />
      {topicSuggestItems && (
        <AiTopicSuggestModal
          items={topicSuggestItems}
          allQuestions={allEditorQuestions}
          subject={quizContext.subject || ''}
          grade={quizContext.grade || ''}
          onApply={applySuggestedTopics}
          onClose={() => setTopicSuggestItems(null)}
        />
      )}
      {(sections.length > 0 || sortedParts.length > 0) && (canShuffle || canAutoGroup) && (
        <div className="theme-card theme-border flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 shadow-sm">
          <div>
            <p className="theme-text text-sm font-black">Question order</p>
            <p className="theme-text-muted mt-0.5 text-xs font-bold">
              {totalQuestions} question{totalQuestions === 1 ? '' : 's'}
              {canAutoGroup
                ? ' · auto-group attaches each comprehension question to the right passage.'
                : ' · use Shuffle to randomise the order for fairness.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canAutoGroup && (
              <button
                type="button"
                onClick={handleAutoGroupClick}
                className={joinClasses(
                  'min-h-0 rounded-xl border-2 px-4 py-2 text-sm font-black transition-all hover:-translate-y-px',
                  theme.button,
                )}
                title="Match each comprehension question to the passage it refers to"
              >
                🧩 Auto-group comprehension questions
              </button>
            )}
            {canShuffle && (
              <button
                type="button"
                onClick={handleShuffleClick}
                className={joinClasses(
                  'min-h-0 rounded-xl border-2 px-4 py-2 text-sm font-black transition-all hover:-translate-y-px',
                  theme.button,
                )}
                title="Randomise the order of questions (and within each Part / passage)"
              >
                🔀 Shuffle questions
              </button>
            )}
          </div>
        </div>
      )}
      {collapseTotals.total >= 2 && (
        <div className="theme-card theme-border flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 shadow-sm">
          <p className="theme-text-muted text-xs font-bold" role="status">
            {collapseTotals.collapsed === 0
              ? 'Collapse a question to one row once it is done.'
              : `${collapseTotals.collapsed} of ${collapseTotals.total} question cards collapsed.`}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={collapseFinished}
              disabled={collapseTotals.finishedOpen === 0}
              title="Collapse every question that has an answer and nothing to fix"
              className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm disabled:opacity-40"
            >
              Collapse finished{collapseTotals.finishedOpen > 0 ? ` (${collapseTotals.finishedOpen})` : ''}
            </button>
            <button
              type="button"
              onClick={collapseAll}
              disabled={collapseTotals.collapsed === collapseTotals.total}
              className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm disabled:opacity-40"
            >
              Collapse all
            </button>
            <button
              type="button"
              onClick={expandAll}
              disabled={collapseTotals.collapsed === 0}
              className="theme-card theme-border theme-accent-text hover:theme-card-hover min-h-0 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm disabled:opacity-40"
            >
              Expand all
            </button>
          </div>
        </div>
      )}
      {sections.length === 0 && sortedParts.length === 0 ? (
        <div className="theme-card theme-border rounded-2xl border-2 border-dashed py-12 text-center">
          <div className="mb-2 text-4xl">📭</div>
          <p className="theme-text font-bold">{emptyStateTitle}</p>
          <p className="theme-text-muted mt-1 text-sm">{emptyStateDescription}</p>
        </div>
      ) : (
        <>
          {renderGroupWithInserts(ungrouped, null)}

          {sortedParts.map((part, partIndex) => {
            const members = groupedByPart.get(part.id) || []
            return (
              <PartCard
                key={part.id}
                part={part}
                partIndex={partIndex}
                totalParts={sortedParts.length}
                theme={theme}
                memberCount={members.length}
                onChange={onPartChange}
                onMove={onPartMove}
                onRemove={onPartRemove}
              >
                {renderGroupWithInserts(members, part.id)}
              </PartCard>
            )
          })}
        </>
      )}

      <AddQuestionMenu
        onAddStandalone={onAddStandalone}
        onAddPassage={onAddPassage}
        onAddMap={onAddMap}
        onAddManyStandalone={onAddManyStandalone}
        parts={sortedParts}
        variant={variant}
      />

      {onAddPart && (
        <button
          type="button"
          onClick={onAddPart}
          className={joinClasses(
            'w-full min-h-0 rounded-2xl border-2 border-dashed py-3 text-sm font-black transition-all',
            theme.button,
          )}
        >
          + Add Part / Section group
        </button>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction === 'bulk-delete'
            ? `Delete ${liveSelectedCount} selected question${liveSelectedCount === 1 ? '' : 's'}?`
            : pendingAction === 'bulk-merge'
              ? `Merge ${liveSelectedCount} selected questions into one?`
              : pendingAction === 'shuffle'
                ? 'Shuffle the order of all questions?'
                : 'Auto-group comprehension questions?'
        }
        message={
          pendingAction === 'bulk-delete' ? (
            "This can't be undone."
          ) : pendingAction === 'bulk-merge' ? (
            <ul className="list-disc pl-4 space-y-1">
              <li>The FIRST selected question (in paper order) is kept; the others' text is appended to it.</li>
              <li>Marks add up (capped at 20) and every figure is kept.</li>
              <li>The kept question's options and answer stay as they are.</li>
              <li>The merged question is flagged for review so you can check the combined wording.</li>
            </ul>
          ) : pendingAction === 'shuffle' ? (
            <ul className="list-disc pl-4 space-y-1">
              <li>Ungrouped questions and passages will be randomised.</li>
              <li>Questions inside each Part will be randomised within that Part.</li>
              <li>Questions inside each comprehension passage will be randomised.</li>
              <li>You can still drag or use the ↑/↓ buttons to fine-tune.</li>
            </ul>
          ) : (
            <ul className="list-disc pl-4 space-y-1">
              <li>Each question in a set of passages is matched to the passage it refers to (by keywords in the question, options, and answer).</li>
              <li>Original question numbers and order are preserved.</li>
              <li>You can still fine-tune with each question's "Linked passage" dropdown.</li>
            </ul>
          )
        }
        confirmLabel={
          pendingAction === 'bulk-delete' ? 'Delete'
            : pendingAction === 'bulk-merge' ? 'Merge'
              : pendingAction === 'shuffle' ? 'Shuffle'
                : 'Auto-group'
        }
        variant={pendingAction === 'bulk-delete' ? 'danger' : 'primary'}
        onConfirm={() => {
          if (pendingAction === 'bulk-delete') performBulkDelete()
          else if (pendingAction === 'bulk-merge') performBulkMerge()
          else if (pendingAction === 'shuffle') { setPendingAction(null); onShuffleSections?.() }
          else if (pendingAction === 'autogroup') { setPendingAction(null); onAutoGroupComprehension?.() }
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  )
}
