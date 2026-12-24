// src/features/notes/components/StudyNoteEditor.jsx
//
// Block editor for `noteFormat: 'study'` notes. Authors add / reorder / delete
// blocks and fill per-type fields; a live preview shows exactly what learners
// see, beside the blocks on a computer and behind an Edit / Preview tab on a
// phone. A deleted block leaves an Undo in its place. Controlled component: `value` is the blocks
// array, every edit calls `onChange(nextBlocks)`. Stable block ids are used as
// React keys so inputs keep focus across the parent's re-render.
//
// Image blocks — and the optional picture on a 'picture' block — upload through
// Firebase Storage (reusing uploadInlineImage, the same path NoteEditor uses),
// so docs stay small — only the URL is stored.

import { Fragment, useEffect, useRef, useState } from 'react'
import { Trash2, ChevronUp, ChevronDown, Copy, Plus } from '../../../shared/components/icons'
import {
  STUDY_BLOCK_LABELS, STUDY_BLOCK_TYPES, studyBlockLabel, newStudyBlock,
} from '../lib/studyBlocks'
import { noteRemoved, putBack } from '../lib/removedBlocks'
import { coerceStudyBlocks, isValidStudyBlock } from '../lib/studySchema'
import { StudyNoteReader } from './StudyNoteReader'
import BlocksPreview from '../reader/BlocksPreview'
import { isReaderNote } from '../reader/readerCore'
import { QuizPicker } from './QuizPicker'
import ReaderBlockFields, { READER_EDITABLE_TYPES } from './ReaderBlockFields'
import {
  Field, AutoTextarea, ParsedTextarea, BlockIssues, ImageUploadField,
  inputCls, linesToText, textToLines,
} from './studyEditorParts'

const rowsToText = (rows) => (rows || []).map(r => `${r.term} :: ${r.def || ''}`).join('\n')
const textToRows = (text) => textToLines(text).map(l => {
  const i = l.indexOf('::')
  return i >= 0 ? { term: l.slice(0, i).trim(), def: l.slice(i + 2).trim() } : { term: l.trim(), def: '' }
})
const tableRowsToText = (rows) => (rows || []).map(r => (r.cells || []).join(' | ')).join('\n')
const textToTableRows = (text) => textToLines(text).map(l => ({ cells: l.split('|').map(x => x.trim()) }))
const headersToText = (h) => (h || []).join(' | ')
const textToHeaders = (t) => t.split('|').map(x => x.trim())

function ImageBlockFields({ block, patch, ownerUid, assetBatchId }) {
  return (
    <div className="space-y-2">
      <ImageUploadField
        block={block} patch={patch} ownerUid={ownerUid} assetBatchId={assetBatchId}
        hint="Upload your own diagram or photo. Only the image URL is stored on the note."
      />
      <Field label="Caption">
        <input className={inputCls} value={block.caption || ''} onChange={e => patch({ caption: e.target.value })} />
      </Field>
    </div>
  )
}

function QuizBlockFields({ block, patch, subject, grade }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const linked = !!(block.quizId && String(block.quizId).trim())
  return (
    <div className="space-y-2">
      {linked ? (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
          <div className="flex items-start gap-2">
            <span aria-hidden>🧪</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-neutral-900 truncate">{block.quizTitle || 'Linked quiz'}</div>
              <div className="text-xs text-neutral-500 truncate">{block.questionCount ? `${block.questionCount} questions · ` : ''}id: {block.quizId}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-2">
            <button type="button" onClick={() => setPickerOpen(true)} className="text-xs px-2.5 py-1.5 rounded-md border border-neutral-200 hover:bg-white text-neutral-700">Change quiz</button>
            <button type="button" onClick={() => patch({ quizId: '', quizTitle: '', questionCount: null })} className="text-xs text-red-600 hover:underline">Unlink</button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" onClick={() => setPickerOpen(true)} className="text-sm px-3 py-2 rounded-lg border border-dashed border-neutral-300 hover:border-[var(--accent)] hover:text-[var(--accent)] text-neutral-700 inline-flex items-center gap-1.5">🧪 Link a practice quiz</button>
          <p className="text-[11px] text-neutral-400 mt-1">Pick a published Grade {grade || '?'} {subject || ''} quiz — learners open it from the note.</p>
        </div>
      )}
      <QuizPicker
        open={pickerOpen}
        grade={grade}
        subject={subject}
        currentQuizId={block.quizId}
        onPick={(sel) => { patch(sel); setPickerOpen(false) }}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  )
}

function BlockFields({ block, patch, ownerUid, assetBatchId, subject, grade, allBlocks }) {
  const t = block.type

  if (['objectives', 'bullets', 'numbers', 'summary', 'keypoints'].includes(t)) {
    return (
      <Field label="One item per line" hint="Press Enter to start a new item.">
        <ParsedTextarea model={block.items || []} toText={linesToText} fromText={textToLines}
          onModel={items => patch({ items })} minRows={3} />
      </Field>
    )
  }
  if (['think', 'note', 'tip'].includes(t)) {
    return (
      <Field label="One line per paragraph">
        <ParsedTextarea model={block.lines || []} toText={linesToText} fromText={textToLines}
          onModel={lines => patch({ lines })} minRows={3} />
      </Field>
    )
  }
  if (t === 'heading') {
    return (
      <div className="grid grid-cols-[auto_1fr] gap-2 items-end">
        <Field label="Size">
          <select className={inputCls} value={String(block.level)} onChange={e => patch({ level: Number(e.target.value) })}>
            <option value="2">Big (section)</option>
            <option value="3">Small (sub-section)</option>
          </select>
        </Field>
        <Field label="Heading text">
          <input className={inputCls} value={block.text || ''} onChange={e => patch({ text: e.target.value })} />
        </Field>
      </div>
    )
  }
  if (t === 'paragraph' || t === 'keyidea') {
    return (
      <Field label={t === 'keyidea' ? 'Key idea (the one main point)' : 'Text'}
        hint={t === 'keyidea' ? undefined : 'Use **bold**, *italic*, and [[word]] to make a word tappable (explain it in the Glossary block).'}>
        <AutoTextarea minRows={t === 'keyidea' ? 2 : 4} value={block.text || ''} onChange={e => patch({ text: e.target.value })} />
      </Field>
    )
  }
  if (t === 'keyterms') {
    return (
      <Field label="One per line:  Term :: meaning" hint='Separate the term and its meaning with "::"'>
        <ParsedTextarea model={block.rows || []} toText={rowsToText} fromText={textToRows}
          onModel={rows => patch({ rows })} minRows={3} />
      </Field>
    )
  }
  if (t === 'table') {
    return (
      <div className="space-y-2">
        <Field label="Column headings (separate with | )">
          <ParsedTextarea model={block.headers || []} toText={headersToText} fromText={textToHeaders}
            onModel={headers => patch({ headers })} minRows={1} />
        </Field>
        <Field label="Rows — one per line, cells separated with |">
          <ParsedTextarea model={block.rows || []} toText={tableRowsToText} fromText={textToTableRows}
            onModel={rows => patch({ rows })} minRows={3} />
        </Field>
      </div>
    )
  }
  if (t === 'picture') {
    return (
      <div className="space-y-2">
        <ImageUploadField
          block={block} patch={patch} ownerUid={ownerUid} assetBatchId={assetBatchId}
          hint="Upload a real picture for this spot. If you leave it empty, the description below is shown as a placeholder instead."
        />
        <Field label="Caption (what the picture shows)">
          <input className={inputCls} value={block.caption || ''} onChange={e => patch({ caption: e.target.value })} />
        </Field>
        <Field label="Description — one line each" hint="Shown only when no picture is uploaded.">
          <ParsedTextarea model={block.lines || []} toText={linesToText} fromText={textToLines}
            onModel={lines => patch({ lines })} minRows={3} />
        </Field>
      </div>
    )
  }
  if (t === 'image') {
    return <ImageBlockFields block={block} patch={patch} ownerUid={ownerUid} assetBatchId={assetBatchId} />
  }
  if (t === 'quickcheck') {
    return (
      <div className="space-y-2">
        <Field label="Question"><AutoTextarea minRows={1} value={block.q || ''} onChange={e => patch({ q: e.target.value })} /></Field>
        <Field label="Answer (hidden until the learner taps Show answer)">
          <AutoTextarea value={block.a || ''} onChange={e => patch({ a: e.target.value })} />
        </Field>
        <Field label="Difficulty">
          <select className={inputCls} value={block.level || ''} onChange={e => patch({ level: e.target.value })}>
            <option value="">No tag</option>
            <option>Easy</option>
            <option>Medium</option>
            <option>Exam Level</option>
          </select>
        </Field>
      </div>
    )
  }
  if (t === 'exam') {
    return (
      <div className="space-y-2">
        <Field label="Exam question"><AutoTextarea minRows={1} value={block.q || ''} onChange={e => patch({ q: e.target.value })} /></Field>
        <Field label="Model (good) answer">
          <AutoTextarea value={block.a || ''} onChange={e => patch({ a: e.target.value })} />
        </Field>
      </div>
    )
  }
  if (t === 'mistake') {
    return (
      <div className="space-y-2">
        <Field label="Wrong answer"><AutoTextarea minRows={1} value={block.wrong || ''} onChange={e => patch({ wrong: e.target.value })} /></Field>
        <Field label="Correct answer"><AutoTextarea minRows={1} value={block.correct || ''} onChange={e => patch({ correct: e.target.value })} /></Field>
      </div>
    )
  }
  if (t === 'quiz') {
    return <QuizBlockFields block={block} patch={patch} subject={subject} grade={grade} />
  }
  if (READER_EDITABLE_TYPES.includes(t)) {
    return <ReaderBlockFields block={block} patch={patch} ownerUid={ownerUid} assetBatchId={assetBatchId} allBlocks={allBlocks} />
  }
  return <p className="text-xs text-neutral-500">This block type ("{t}") has no editor.</p>
}

const toolBtn = 'w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 disabled:opacity-30'

function BlockCard({ block, idx, total, patch, onMove, onRemove, onDuplicate, onAddBelow, adding, ownerUid, assetBatchId, subject, grade, allBlocks }) {
  const valid = isValidStudyBlock(block)
  // Types with their own inline explanation of what is missing.
  const explained = block.type === 'labeldiagram'
  return (
    <div className={`min-w-0 rounded-xl border bg-white overflow-hidden ${valid ? 'border-neutral-200' : 'border-amber-400'}`}>
      <div className="flex flex-wrap items-center gap-1.5 bg-neutral-50 px-3 py-2 border-b border-neutral-100">
        <span className="basis-full sm:basis-auto sm:flex-1 min-w-0 text-xs font-semibold uppercase tracking-wide text-neutral-600">
          {idx + 1}. {studyBlockLabel(block.type)}
        </span>
        <button type="button" onClick={() => onAddBelow(idx)} aria-expanded={adding}
          className="h-10 px-3 shrink-0 inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
          <Plus size={13} /> Add below
        </button>
        <button type="button" title="Duplicate" aria-label="Duplicate" onClick={() => onDuplicate(idx)} className={toolBtn}><Copy size={15} /></button>
        <button type="button" title="Move up" aria-label="Move up" disabled={idx === 0} onClick={() => onMove(idx, -1)} className={toolBtn}><ChevronUp size={17} /></button>
        <button type="button" title="Move down" aria-label="Move down" disabled={idx === total - 1} onClick={() => onMove(idx, 1)} className={toolBtn}><ChevronDown size={17} /></button>
        <button type="button" title="Delete" aria-label="Delete" onClick={() => onRemove(idx)}
          className={`${toolBtn} ml-auto sm:ml-4 text-red-600 hover:bg-red-50 hover:border-red-200`}><Trash2 size={15} /></button>
      </div>
      <div className="p-3 space-y-2" data-block-fields>
        {!valid && !explained && (
          <BlockIssues issues={['This block is incomplete, so it will NOT be saved yet. Fill in every field (lists need at least two items).']} />
        )}
        <BlockFields block={block} patch={patch} ownerUid={ownerUid} assetBatchId={assetBatchId} subject={subject} grade={grade} allBlocks={allBlocks} />
      </div>
    </div>
  )
}

/** The kinds of block to add, as small buttons. */
function BlockPicker({ onPick }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {STUDY_BLOCK_TYPES.map(type => (
        <button key={type} type="button" onClick={() => onPick(type)}
          className="min-h-[40px] text-xs font-semibold rounded-full border border-dashed border-neutral-300 px-3 text-neutral-600 hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/5 transition">
          ＋ {STUDY_BLOCK_LABELS[type]}
        </button>
      ))}
    </div>
  )
}

/** Where deleted blocks stood, each with its way back. */
function DeletedHere({ items, onUndo }) {
  return items.map(({ key, block }) => (
    <div key={key} role="status"
      className="flex items-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 pl-3 pr-1 text-sm text-neutral-700">
      <span className="min-w-0 flex-1">{studyBlockLabel(block.type)} block deleted.</span>
      <button type="button" onClick={() => onUndo(key)} className="min-h-[44px] px-3 font-semibold underline">Undo</button>
    </div>
  ))
}

/**
 * A stable key per block. Most blocks carry an `id`; many shipped ones do not,
 * and those get one kept beside the block (never on it, so it is not saved),
 * carried over when the block is patched.
 */
function blockKeys() {
  const own = new WeakMap()
  let n = 0
  return {
    keyOf: (b) => {
      if (b?.id) return `id:${b.id}`
      if (!own.has(b)) { n += 1; own.set(b, `own:${n}`) }
      return own.get(b)
    },
    carry: (from, to) => { if (!from?.id && own.has(from)) own.set(to, own.get(from)) },
  }
}

export function StudyNoteEditor({ value, onChange, ownerUid, assetBatchId, subject, grade }) {
  const blocks = Array.isArray(value) ? value : []
  const reader = isReaderNote(blocks)

  // Patches resolve against the LATEST blocks, not the render closure that
  // created the handler. An image/picture upload is async: if the author edits
  // the same block's caption/description while it's uploading, the awaited
  // patch({ url }) must merge into their newest edits rather than overwrite
  // them with a stale snapshot.
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks

  // `patch` is an object, or a function of the block's CURRENT state that
  // returns one — list editors use the function form so two quick edits
  // (or an upload landing mid-typing) compose instead of overwriting.
  // The block is found by its KEY, never its place: a picture that finishes
  // uploading after the author moved, added or deleted a block above it must
  // land on its own block (or nowhere, if that block is gone).
  const keysRef = useRef(null)
  if (!keysRef.current) keysRef.current = blockKeys()
  const keyOf = keysRef.current.keyOf
  const patchBlock = (key, patch) => {
    const cur = blocksRef.current
    const idx = cur.findIndex((b) => keyOf(b) === key)
    if (idx < 0) return
    const next = { ...cur[idx], ...(typeof patch === 'function' ? patch(cur[idx]) : patch) }
    keysRef.current.carry(cur[idx], next)
    onChange(cur.map((b, i) => (i === idx ? next : b)))
  }
  const duplicateBlock = (idx) => {
    const cur = blocksRef.current
    const copy = { ...structuredClone(cur[idx]), id: `b_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }
    onChange([...cur.slice(0, idx + 1), copy, ...cur.slice(idx + 1)])
  }
  const incomplete = blocks.length - coerceStudyBlocks(blocks).length
  const [addingAt, setAddingAt] = useState(null) // key of the block to add below
  const [removed, setRemoved]   = useState([])
  const addBlock = (type) => onChange([...blocksRef.current, newStudyBlock(type)])
  const addBelow = (idx, type) => {
    const cur = blocksRef.current
    onChange([...cur.slice(0, idx + 1), newStudyBlock(type), ...cur.slice(idx + 1)])
    setAddingAt(null)
  }
  const removeBlock = (idx) => {
    const cur = blocksRef.current
    const block = cur[idx]
    if (!block) return
    setRemoved((was) => noteRemoved(was, { key: keyOf(block), block, prevKey: idx ? keyOf(cur[idx - 1]) : null }))
    onChange(cur.filter((_, i) => i !== idx))
  }
  const undoRemove = (key) => {
    const back = putBack(removed, key, blocksRef.current, keyOf)
    if (!back) return
    setRemoved(back.removed)
    onChange(back.blocks)
  }
  // A gap whose neighbour is gone (its block was deleted here first) is shown
  // at the end rather than not at all.
  const present = new Set(blocks.map(keyOf))
  const gapsAfter = (key) => removed.filter((x) => x.afterKey === key)
  const strayGaps = removed.filter((x) => x.afterKey != null && !present.has(x.afterKey))
  const moveBlock  = (idx, dir) => {
    const cur = blocksRef.current
    const j = idx + dir
    if (j < 0 || j >= cur.length) return
    const next = cur.slice()
    ;[next[idx], next[j]] = [next[j], next[idx]]
    onChange(next)
  }

  // Phones show one side at a time. Coming back to Edit lands where you were.
  const [pane, setPane] = useState('edit')
  const rootRef = useRef(null)
  const editScrollRef = useRef(null)
  const showPane = (next) => {
    if (next === pane) return
    if (next === 'preview') editScrollRef.current = window.scrollY
    setPane(next)
  }
  useEffect(() => {
    if (pane === 'preview') rootRef.current?.scrollIntoView?.({ block: 'start' })
    else if (editScrollRef.current != null) window.scrollTo?.(0, editScrollRef.current)
  }, [pane])

  return (
    <div ref={rootRef} className="scroll-mt-20">
      <div className="lg:hidden flex gap-1 p-1 mb-3 rounded-xl bg-neutral-100" role="group" aria-label="Edit or preview">
        {[['edit', 'Edit'], ['preview', 'Preview']].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={pane === id} onClick={() => showPane(id)}
            className={`flex-1 min-h-[44px] rounded-lg text-sm ${pane === id ? 'bg-white shadow-sm font-semibold text-neutral-900' : 'text-neutral-600'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {/* editor column */}
      <div className={`min-w-0 space-y-3 ${pane === 'edit' ? '' : 'hidden lg:block'}`} style={{ colorScheme: 'light' }}>
        {incomplete > 0 && (
          <div role="alert" className="rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong>{incomplete} block{incomplete === 1 ? ' is' : 's are'} incomplete</strong> and will not be saved until finished
            (look for the amber border).
          </div>
        )}
        {blocks.length === 0 && removed.length === 0 && (
          <p className="text-sm text-neutral-500 rounded-xl border border-dashed border-neutral-300 p-6 text-center">
            No blocks yet. Add one below to start your study note.
          </p>
        )}
        <DeletedHere items={gapsAfter(null)} onUndo={undoRemove} />
        {blocks.map((block, idx) => {
          const key = keyOf(block)
          return (
            <Fragment key={key}>
              <BlockCard
                block={block} idx={idx} total={blocks.length}
                patch={(p) => patchBlock(key, p)}
                onMove={moveBlock} onRemove={removeBlock} onDuplicate={duplicateBlock}
                onAddBelow={() => setAddingAt((was) => (was === key ? null : key))} adding={addingAt === key}
                allBlocks={blocks}
                ownerUid={ownerUid} assetBatchId={assetBatchId}
                subject={subject} grade={grade}
              />
              {addingAt === key && (
                <div className="rounded-xl border border-neutral-200 bg-white p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-neutral-800">Add after block {idx + 1}</span>
                    <button type="button" onClick={() => setAddingAt(null)} className="min-h-[40px] px-2 text-sm underline text-neutral-600">Close</button>
                  </div>
                  <BlockPicker onPick={(type) => addBelow(idx, type)} />
                </div>
              )}
              <DeletedHere items={gapsAfter(key)} onUndo={undoRemove} />
            </Fragment>
          )
        })}
        <DeletedHere items={strayGaps} onUndo={undoRemove} />
        <div className="pt-1">
          <p className="text-xs font-semibold text-neutral-600 mb-2">Add at the end</p>
          <BlockPicker onPick={addBlock} />
        </div>
      </div>

      {/* Live preview column.
          A reader note previews through the LEARNER's own renderer
          (BlocksPreview → ReaderBlock). The legacy StudyNoteReader has no
          case for the reader-engine blocks — tap-to-explore grids, the
          label-the-diagram figure, start/end and flow — so previewing a
          reader note through it silently dropped them, pictures included.
          Notes still on the old vocabulary keep the old preview. */}
      <div className={`min-w-0 lg:sticky lg:top-4 ${pane === 'preview' ? '' : 'hidden lg:block'}`}>
        <div className="hidden lg:block text-[11px] font-semibold uppercase tracking-wide text-neutral-500 mb-2">Live preview</div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 overflow-x-auto lg:max-h-[78vh] lg:overflow-auto">
          {reader ? <BlocksPreview blocks={blocks} /> : <StudyNoteReader blocks={blocks} />}
        </div>
        {reader && (
          <p className="text-[11px] text-neutral-400 mt-2">
            Every block you have written, in the order you wrote them. Learn and Revise are two
            doorways into this one note — they decide where a block lands, never what it says.
          </p>
        )}
      </div>
      </div>
    </div>
  )
}

export default StudyNoteEditor
