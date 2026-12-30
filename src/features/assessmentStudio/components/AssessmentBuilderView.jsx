import { useRef, useMemo } from 'react'
import { hasOnlyEmptyStarterSection, orderPaperGroups } from '../../../utils/quizSections.js'
import { endOfPaper, sectionPartId } from '../lib/sectionPart.js'
import { toEditableText } from './AssessmentQuestionEditors'
import { MathsEditingProvider } from './MathsRichField.jsx'
import { QUIZ_DOCUMENT_ACCEPT } from '../../../services/quizImport/documentQuizImporter'
import { SECTION_LETTERS } from '../lib/assessmentStudioMeta'
import { normalizeMarksMode, resolveQuestionMarks, marksLabel } from '../../../utils/paperMarksModel'
import { CHOICE_COUNT_OPTIONS, normalizeChoiceCount } from '../../../utils/mcqChoices'
import { MoreHorizontal } from 'lucide-react'
import ActionMenu from '../../../shared/components/ActionMenu'
import Icon from './studioIcons'
import { describePaperProgress } from '../lib/paperProgress'
import {
  HeaderBlock,
  InstructionsBlock,
  SectionBlock,
  FooterBlock,
} from './AssessmentBlocks'

/* The section title and instructions sit in boxes that grow with their words,
   but each still prints as one line, so Enter and pasted breaks become spaces. */
const oneLine = text => String(text ?? '').replace(/\s*[\r\n]+\s*/g, ' ')

/* ==================================================================
 * BUILDER VIEW
 * ================================================================== */
export function BuilderView(props) {
  const {
    form, setF, sections, parts, questionNumbers, questionIssues, questionCount, totalMarks,
    pagination, estimatedMinutes, footerCode, warnings = [],
    onAddBlock, onAddQuestion, onOpenBank, onEditQuestion, onMoveSection, onReorderSection, onMoveGroup, onRemoveSection, onDuplicateSection, onSaveToBank,
    onToggleLock, onRewriteQuestion, rewritingKey,
    onUpdateStandaloneQuestion, onUploadStandaloneImage, onRemoveStandaloneImage,
    onUploadStandaloneOptionImage, onRemoveStandaloneOptionImage,
    onUpdateSection, onUploadPassageImage, onRemovePassageImage, onUpdatePassageQuestion, onAddPassageQuestion, onRemovePassageQuestion,
    onUpdatePart, onRemovePart, onAssignSectionToPart,
    onImportDocument, onScan, importing, importSummary, onDismissImportSummary,
    onCreatePaper, onVerifyPaper, onClearAll, onOpenDiagramFix, diagramsNeeded = 0, onOpenAi,
    health, progress, onShowHealth, onShowTemplates,
    canUndo = false, canRedo = false, onUndo, onRedo,
    headerMode = 'form', onOpenHeader, onCloseHeader, onOpenHeaderDesign,
    assessmentTypes = ['topic', 'weekly', 'mid_term', 'end_of_term'],
    assessmentTypeLabel = 'Assessment',
  } = props

  const emptyPaper = hasOnlyEmptyStarterSection(sections)
  const importInputRef = useRef(null)

  // What the status chip says. Questions nobody has started are "to write";
  // only problems on started questions (and on the paper itself) are "to fix".
  // An untouched starter paper says "1 to write" and nothing else: its missing
  // title and subject are not mistakes before the teacher has typed a word.
  // Wording only — Save and the downloads still key off `health`.
  const healthChip = useMemo(() => {
    if (!health) return null
    const described = progress ? describePaperProgress(progress) : null
    if (emptyPaper) {
      return described && progress.toWrite > 0
        ? { cls: 'write', icon: 'edit', label: `${progress.toWrite} to write` }
        : null
    }
    if (health.status === 'blocked') {
      if (described && described.tone !== 'done') {
        return { cls: described.tone === 'write' ? 'write' : 'blocked', icon: described.tone === 'write' ? 'edit' : 'warn', label: described.label }
      }
      return { cls: 'blocked', icon: 'warn', label: `${health.blockerCount} to fix` }
    }
    if (health.status === 'attention') return { cls: 'attention', icon: 'warn', label: `${health.advisoryCount} to review` }
    return { cls: health.status, icon: health.status === 'ready' ? 'checkCircle' : 'warn', label: 'Paper health' }
  }, [health, progress, emptyPaper])

  // The timing note ("Estimated ~1 min — well under the 60 min allowed") is a
  // HEADER fact — it answers "is this paper the right length for the duration I
  // set?" — so it rides on the header block (summary card included) rather than
  // in the general warnings stack, where collapsing the header would have lost
  // it. Pulled out here so it is never rendered twice.
  // A paper with nothing written yet has no length to judge.
  const timingWarning = emptyPaper ? undefined : warnings.find(w => String(w.key || '').startsWith('timing-'))
  const otherWarnings = useMemo(
    () => warnings.filter(w => !String(w.key || '').startsWith('timing-')),
    [warnings],
  )

  // Group sections by their Part membership for rendering Section headers, then
  // lay the groups out in the teacher-chosen order (sections by their order, the
  // loose-questions block by `ungroupedOrder`). Same ordering the preview / PDF
  // / DOCX use via orderPaperGroups, so the builder matches the printed paper.
  const grouped = useMemo(() => {
    const sectionIndexByPart = new Map()
    const ungrouped = []
    sections.forEach((section, index) => {
      const partId = section.kind === 'passage'
        ? section.partId ?? null
        : section.question?.partId ?? null
      if (partId) {
        if (!sectionIndexByPart.has(partId)) sectionIndexByPart.set(partId, [])
        sectionIndexByPart.get(partId).push({ section, index })
      } else {
        ungrouped.push({ section, index })
      }
    })
    return orderPaperGroups(parts, form.ungroupedOrder ?? 0, ungrouped.length > 0)
      .map(group => (group.type === 'ungrouped'
        ? { part: null, members: ungrouped }
        : { part: group.part, members: sectionIndexByPart.get(group.part.id) || [] }))
  }, [sections, parts, form.ungroupedOrder])

  // The block the paper ends on, as the teacher sees it: the last member of
  // the last section that has any. "Add another question" continues from there.
  const lastBlockIndex = useMemo(
    () => endOfPaper(sections, parts, form.ungroupedOrder ?? 0).index,
    [sections, parts, form.ungroupedOrder],
  )
  // The "+" above the paper adds at the top, in the section that prints first.
  const firstGroup = grouped[0]
  const addAtTop = () => (emptyPaper || !firstGroup?.members.length
    ? onAddBlock(null, firstGroup?.part?.id ?? null)
    : onAddBlock(firstGroup.members[0].index - 1, firstGroup.part?.id ?? null))

  return (
    <section className="sv-view">
      {/* ONE toolbar row: the tools menu, undo/redo, the page count, the
          status chip and Add. It was two rows of nine chips, with the
          destructive "Clear all" beside Save; the tools are now one menu and
          the one destructive action is behind the overflow AND a confirm.

          View navigation is not here. The page draws ONE tab row (StudioTabs:
          Build · Preview · Marking key · Spec table · Bank) above every view,
          so this bar is the builder's tools and nothing else. */}
      <div className="sv-builder-bar sv-builder-tools">
        {/* One menu for the nine tool chips. ActionMenu is the shared studio
            dropdown (the same one the papers list uses for Download ▾ and ⋯),
            so there is one dropdown behaviour in the teacher app, not two. */}
        <ActionMenu
          label="Tools"
          caret
          align="left"
          buttonClassName="sv-chip"
          items={[
            { label: 'Templates', onSelect: onShowTemplates },
            { label: 'Create with AI', onSelect: onCreatePaper },
            onOpenBank ? { label: 'Question bank', onSelect: onOpenBank } : null,
            {
              label: importing ? 'Importing…' : 'Import paper',
              disabled: importing,
              onSelect: () => importInputRef.current?.click(),
            },
            {
              label: 'Check paper',
              disabled: questionCount === 0,
              disabledReason: 'Add a question first',
              onSelect: onVerifyPaper,
            },
            { label: `Diagrams${diagramsNeeded > 0 ? ` (${diagramsNeeded})` : ''}`, onSelect: onOpenDiagramFix },
            { label: 'More AI', onSelect: onOpenAi },
          ]}
        />

        {/* Undo/redo left the app bar so the document title could have that
            room; they belong with the editing tools anyway. */}
        <button
          type="button"
          className="sv-chip sv-chip-icon"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        ><Icon name="undo" size={14} /></button>
        <button
          type="button"
          className="sv-chip sv-chip-icon"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
        ><Icon name="redo" size={14} /></button>

        {/* Measured, not estimated — "Calculating pages…" until it is, because
            a placeholder number reads as a fact. See usePaperPagination. */}
        <span className="sv-pages mono"><Icon name="pages" size={13} /> {pagination?.label ?? 'Calculating pages…'}</span>

        <div className="sv-builder-bar-right">
          {healthChip && (
            <button
              type="button"
              className={`sv-chip sv-chip-health ${healthChip.cls}`}
              onClick={onShowHealth}
              title="Open the paper-health checklist"
            >
              <Icon name={healthChip.icon} size={14} />
              {healthChip.label}
            </button>
          )}
          {/* Add used to be a round button floating over the last question.
              It lives with the tools now, where it covers nothing. */}
          <button
            type="button"
            className="sv-chip sv-chip-add"
            onClick={() => onAddBlock(null)}
            aria-label="Add a block"
            title="Add a question, section or other block"
          >
            <Icon name="add" size={15} /> <span className="sv-chip-add-label">Add</span>
          </button>
          {/* Two steps to clear the paper: open the menu, then confirm in the
              studio's own dialog. It used to be a single click, one chip away
              from Save. */}
          <ActionMenu
            icon={MoreHorizontal}
            ariaLabel="More paper actions"
            buttonClassName="sv-chip sv-chip-icon"
            items={[{
              label: 'Clear all questions…',
              danger: true,
              disabled: emptyPaper,
              disabledReason: 'There is nothing to clear yet',
              onSelect: onClearAll,
            }]}
          />
        </div>
        <input
          ref={importInputRef}
          type="file"
          accept={QUIZ_DOCUMENT_ACCEPT}
          multiple
          style={{ display: 'none' }}
          onChange={e => {
            const files = Array.from(e.target.files || []).filter(Boolean)
            if (files.length) onImportDocument(files.length === 1 ? files[0] : files)
            e.target.value = ''
          }}
        />
      </div>

      {/* One mounted Tiptap instance for the whole paper (§14). Every
          mathematics field renders as static paper HTML until the teacher
          moves into it; the provider is what makes "the active question only"
          a property of the paper rather than of each card. */}
      <MathsEditingProvider>
      <div className="sv-doc-canvas">
        <SmartWarningsBanner warnings={otherWarnings} />

        <HeaderBlock
          form={form}
          setF={setF}
          footerCode={footerCode}
          importing={importing}
          importSummary={importSummary}
          onDismissImportSummary={onDismissImportSummary}
          onImportDocument={onImportDocument}
          onScan={onScan}
          assessmentTypes={assessmentTypes}
          assessmentTypeLabel={assessmentTypeLabel}
          mode={headerMode}
          timingNote={timingWarning?.message || ''}
          onOpenHeader={onOpenHeader}
          onCloseHeader={onCloseHeader}
          onOpenHeaderDesign={onOpenHeaderDesign}
        />

        {/* No-content recovery: route the teacher into a template, AI, import,
            or hand-building — instead of an empty canvas with no next step. */}
        {emptyPaper && (
          <div className="sv-empty-grid">
            <button type="button" className="sv-empty-card primary" onClick={onShowTemplates}>
              <span className="sv-empty-ic"><Icon name="sections" size={20} /></span>
              <strong>Start from a template</strong>
              <small>Pick a ready-made format — end-of-term, MCQ quiz, comprehension — with sections and marks already set up.</small>
            </button>
            <button type="button" className="sv-empty-card" onClick={onCreatePaper}>
              <span className="sv-empty-ic"><Icon name="ai" size={20} /></span>
              <strong>Create with AI</strong>
              <small>Choose grade, subject and topics for a full Zambian paper with a marking key.</small>
            </button>
            <button type="button" className="sv-empty-card" onClick={() => importInputRef.current?.click()} disabled={importing}>
              <span className="sv-empty-ic"><Icon name="import" size={20} /></span>
              <strong>{importing ? 'Importing…' : 'Import a paper'}</strong>
              <small>Turn a Word, PDF or photo of an existing paper into editable blocks.</small>
            </button>
            <button type="button" className="sv-empty-card" onClick={() => onAddBlock(null)}>
              <span className="sv-empty-ic"><Icon name="scratch" size={20} /></span>
              <strong>Build from scratch</strong>
              <small>Add your first question block and build the paper up yourself.</small>
            </button>
          </div>
        )}

        <AddHere onAdd={addAtTop} />

        <InstructionsBlock form={form} setF={setF} />

        {grouped.map((group, groupIndex) => (
          <BuilderGroup
            key={group.part?.id ?? `ungrouped-${groupIndex}`}
            group={group}
            groupIndex={groupIndex}
            groupCount={grouped.length}
            allParts={parts}
            questionNumbers={questionNumbers}
            questionIssues={questionIssues}
            paperMeta={{
              grade: form.grade, subject: form.subject, language: form.language,
              framework: form.framework || '2023',
              mcqAnswerChoiceCount: form.mcqAnswerChoiceCount,
              allowPerQuestionChoiceCount: form.allowPerQuestionChoiceCount,
            }}
            onAddBlock={onAddBlock}
            onEditQuestion={onEditQuestion}
            onMoveSection={onMoveSection}
            onReorderSection={onReorderSection}
            onMoveGroup={onMoveGroup}
            onRemoveSection={onRemoveSection}
            onDuplicateSection={onDuplicateSection}
            onSaveToBank={onSaveToBank}
            onToggleLock={onToggleLock}
            onRewriteQuestion={onRewriteQuestion}
            rewritingKey={rewritingKey}
            onUpdateStandaloneQuestion={onUpdateStandaloneQuestion}
            onUploadStandaloneImage={onUploadStandaloneImage}
            onRemoveStandaloneImage={onRemoveStandaloneImage}
            onUploadStandaloneOptionImage={onUploadStandaloneOptionImage}
            onRemoveStandaloneOptionImage={onRemoveStandaloneOptionImage}
            onUpdateSection={onUpdateSection}
            onUploadPassageImage={onUploadPassageImage}
            onRemovePassageImage={onRemovePassageImage}
            onUpdatePassageQuestion={onUpdatePassageQuestion}
            onAddPassageQuestion={onAddPassageQuestion}
            onRemovePassageQuestion={onRemovePassageQuestion}
            onUpdatePart={onUpdatePart}
            onRemovePart={onRemovePart}
            onAssignSectionToPart={onAssignSectionToPart}
          />
        ))}

        {/* The paper starts with one blank question; this is how it grows.
            "Add another question" repeats the shape of the one before it
            (see lib/nextQuestion.js); anything else goes through the picker. */}
        <div className="sv-add-row">
          {onAddQuestion && (
            <button type="button" className="sv-btn sv-btn-outline sv-add-row-main" onClick={() => onAddQuestion(lastBlockIndex)}>
              <Icon name="add" size={15} /> Add another question
            </button>
          )}
          <button type="button" className="sv-add-row-other" onClick={() => onAddBlock(lastBlockIndex, sectionPartId(sections[lastBlockIndex]))}>
            Add a different block
          </button>
        </div>

        <FooterBlock form={form} setF={setF} footerCode={footerCode} />
      </div>
      </MathsEditingProvider>

      <div className="sv-totals-bar">
        <span><Icon name="questions" size={14} /> <strong>{questionCount}</strong> question{questionCount === 1 ? '' : 's'}</span>
        <span><Icon name="marks" size={14} /> <strong>{totalMarks}</strong> mark{totalMarks === 1 ? '' : 's'}</span>
        <span><Icon name="sections" size={14} /> <strong>{parts.length}</strong> section{parts.length === 1 ? '' : 's'}</span>
        <span><Icon name="pages" size={14} /> <strong>{pagination?.status === 'ready' ? pagination.pageCount : '—'}</strong> Print/PDF page{pagination?.status === 'ready' && pagination.pageCount === 1 ? '' : 's'}</span>
        {estimatedMinutes > 0 && <span><Icon name="time" size={14} /> <strong>~{estimatedMinutes}</strong> min</span>}
      </div>
    </section>
  )
}

export function AddHere({ onAdd }) {
  return (
    <div className="sv-add-here">
      <button className="sv-plus" onClick={onAdd} aria-label="Insert block here">+</button>
    </div>
  )
}

/* ==================================================================
 * SMART WARNINGS BANNER
 *
 * Computed by computeSmartWarnings(assessmentDoc, questions). Renders
 * one short row per warning at the top of the builder. Errors block
 * save (validated separately); warnings are advisory.
 * ================================================================== */
export function SmartWarningsBanner({ warnings }) {
  if (!warnings || !warnings.length) return null
  return (
    <div className="sv-warnings">
      {warnings.map(w => (
        <div key={w.key} className={`sv-warn sv-warn-${w.severity}`}>
          <span className="sv-warn-ic"><Icon name={w.severity === 'error' ? 'warn' : w.severity === 'warn' ? 'more' : 'info'} size={15} /></span>
          <span className="sv-warn-msg">{w.message}</span>
        </div>
      ))}
    </div>
  )
}

export function BuilderGroup({ group, groupIndex = 0, groupCount = 1, allParts, questionNumbers, questionIssues, paperMeta, onAddBlock, onEditQuestion, onMoveSection, onReorderSection, onMoveGroup, onRemoveSection, onDuplicateSection, onSaveToBank, onToggleLock, onRewriteQuestion, rewritingKey, onUpdateStandaloneQuestion, onUploadStandaloneImage, onRemoveStandaloneImage, onUploadStandaloneOptionImage, onRemoveStandaloneOptionImage, onUpdateSection, onUploadPassageImage, onRemovePassageImage, onUpdatePassageQuestion, onAddPassageQuestion, onRemovePassageQuestion, onUpdatePart, onRemovePart, onAssignSectionToPart }) {
  const partIndex = allParts.findIndex(p => p.id === group.part?.id)
  const letter = partIndex >= 0 ? SECTION_LETTERS[partIndex] || '·' : null

  // The section's total, through the SAME rule the printed paper uses (§4).
  // Summing `q.marks` directly — which this did — prints a different number from
  // the paper the moment the section is set to "same marks for every question",
  // because a uniform section's questions are worth the section's mark and not
  // their own.
  const partMarks = useMemo(() => {
    const questions = group.members.flatMap(({ section }) => {
      if (section.kind === 'passage') return section.passage.questions || []
      if (section.kind === 'pagebreak') return []
      return section.question ? [section.question] : []
    })
    return questions.reduce((sum, q) => sum + resolveQuestionMarks(q, group.part), 0)
  }, [group.members, group.part])

  return (
    <>
      {group.part && (
        <div className="sv-block b-section" data-block-id={group.part.id}>
          <div className="sv-block-head">
            <span className="sv-ic"><Icon name="section" size={15} /></span> Section
            <span className="sv-tools">
              <button
                className="sv-tool"
                title="Move section up"
                disabled={groupIndex <= 0}
                onClick={() => onMoveGroup?.(group.part.id, -1)}
              ><Icon name="moveUp" size={14} /></button>
              <button
                className="sv-tool"
                title="Move section down"
                disabled={groupIndex >= groupCount - 1}
                onClick={() => onMoveGroup?.(group.part.id, 1)}
              ><Icon name="moveDown" size={14} /></button>
              <button className="sv-tool danger" title="Delete section" onClick={() => onRemovePart(group.part.id)}><Icon name="delete" size={14} /></button>
            </span>
          </div>
          <div className="sv-section-title-row">
            <div className="sv-section-letter">{letter}</div>
            <div className="sv-section-name">
              <textarea
                rows={1}
                className="sv-inline-title"
                aria-label="Section title"
                value={group.part.title}
                onChange={e => onUpdatePart(group.part.id, 'title', oneLine(e.target.value))}
                placeholder="Section title (e.g. Multiple Choice Questions)"
              />
              <div className="sv-meta">
                <span><Icon name="questions" size={13} /> {group.members.length} block{group.members.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            <div className="sv-section-marks">{marksLabel(partMarks)}</div>
          </div>
          <textarea
            rows={1}
            className="sv-section-instr-input"
            aria-label="Section instructions"
            value={typeof group.part.instructions === 'string' ? group.part.instructions : toEditableText(group.part.instructions)}
            onChange={e => onUpdatePart(group.part.id, 'instructions', oneLine(e.target.value))}
            placeholder="Section instructions (e.g. Choose the correct answer from the options given.)"
          />
          <SectionMarksControls
            part={group.part}
            partMarks={partMarks}
            onUpdatePart={onUpdatePart}
          />
        </div>
      )}

      {group.members.map(({ section, index }) => (
        <SectionBlock
          key={section.id || section.kind + '-' + index}
          section={section}
          sectionIndex={index}
          parts={allParts}
          questionNumbers={questionNumbers}
          questionIssues={questionIssues}
          paperMeta={paperMeta}
          onEditQuestion={onEditQuestion}
          onMoveSection={onMoveSection}
          onReorderSection={onReorderSection}
          onRemoveSection={onRemoveSection}
          onDuplicateSection={onDuplicateSection}
          onSaveToBank={onSaveToBank}
          onToggleLock={onToggleLock}
          onRewriteQuestion={onRewriteQuestion}
          rewritingKey={rewritingKey}
          onUpdateStandaloneQuestion={onUpdateStandaloneQuestion}
          onUploadStandaloneImage={onUploadStandaloneImage}
          onRemoveStandaloneImage={onRemoveStandaloneImage}
          onUploadStandaloneOptionImage={onUploadStandaloneOptionImage}
          onRemoveStandaloneOptionImage={onRemoveStandaloneOptionImage}
          onUpdateSection={onUpdateSection}
          onUploadPassageImage={onUploadPassageImage}
          onRemovePassageImage={onRemovePassageImage}
          onUpdatePassageQuestion={onUpdatePassageQuestion}
          onAddPassageQuestion={onAddPassageQuestion}
          onRemovePassageQuestion={onRemovePassageQuestion}
          onAssignSectionToPart={onAssignSectionToPart}
        />
      ))}

      <AddHere onAdd={() => onAddBlock(group.members.length ? group.members[group.members.length - 1].index : null, group.part?.id ?? null)} />
    </>
  )
}


/* ==================================================================
 * SECTION MARKS + ANSWER-CHOICE CONTROLS (§3, §4)
 *
 * A 25-question multiple-choice section is "one mark each", and asking a
 * teacher to type 1 twenty-five times is how a section ends up with a 2 in it
 * by accident. So a section can declare a uniform mark, and every question in
 * it is worth that — except one the teacher deliberately locked, which keeps
 * its own. Switching to uniform must not silently rewrite a mark that was set
 * on purpose; the only evidence would be the total moving.
 *
 * The declared total sits beside the computed one rather than replacing it. A
 * section whose two numbers disagree is blocked at export with both named,
 * because whichever the learner is marked against, one of them is wrong.
 * ================================================================== */
export function SectionMarksControls({ part, partMarks, onUpdatePart }) {
  const mode = normalizeMarksMode(part.marksMode)
  const uniform = mode === 'uniform'
  const choiceCount = normalizeChoiceCount(part.answerChoiceCount)
  return (
    <div className="sv-section-settings">
      <div className="sv-section-setting">
        <span className="sv-section-setting-label">Marks</span>
        <select
          value={mode}
          onChange={(e) => {
            onUpdatePart(part.id, 'marksMode', e.target.value)
            // Store the 1 the box starts on, or the paper keeps each
            // question's own marks while the box says otherwise.
            if (e.target.value === 'uniform' && part.marksPerQuestion == null) {
              onUpdatePart(part.id, 'marksPerQuestion', 1)
            }
          }}
          aria-label="How this section awards marks"
        >
          <option value="individual">Set marks individually</option>
          <option value="uniform">Same marks for every question</option>
        </select>
        {uniform && (
          <label className="sv-section-setting-inline">
            <span>Marks per question</span>
            <input
              type="number"
              min="0"
              step="0.5"
              // Blank when nothing is stored: each question is then still
              // worth its own marks, and a 1 here would be untrue.
              value={part.marksPerQuestion ?? ''}
              onChange={(e) => onUpdatePart(part.id, 'marksPerQuestion', e.target.value === '' ? undefined : Number(e.target.value))}
            />
          </label>
        )}
        <label className="sv-section-setting-inline">
          <input
            type="checkbox"
            checked={part.showMarks !== false}
            onChange={(e) => onUpdatePart(part.id, 'showMarks', e.target.checked)}
          />
          <span>Show marks beside questions</span>
        </label>
        <span className="sv-section-setting-total">Section total: {marksLabel(partMarks)}</span>
      </div>

      <div className="sv-section-setting">
        <span className="sv-section-setting-label">Answer choices</span>
        <select
          value={choiceCount ?? ''}
          onChange={(e) => onUpdatePart(
            part.id,
            'answerChoiceCount',
            e.target.value === '' ? null : Number(e.target.value),
          )}
          aria-label="Number of answer choices in this section"
        >
          <option value="">Use the paper&apos;s setting</option>
          {CHOICE_COUNT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label} — {o.description.toLowerCase()}</option>
          ))}
        </select>
      </div>
    </div>
  )
}
