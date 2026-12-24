/**
 * ClassListPanel — the Class List surface, with its four ways in wired up.
 *
 * The workspace draws the list; this holds the flows that ADD to it, because
 * all four of them converge on the same two things:
 *
 *   the compulsory review (ImportReviewScreen), and
 *   one write path (commitImport) that is the only place learners are created.
 *
 * Keeping the write in one function is what makes the import summary honest:
 * the numbers a teacher reads afterwards are counted by the code that did the
 * writing, not computed separately from a plan that may not have run in full.
 */

import { useCallback, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { requirePaidTeacherAi } from '../../../engines/payment-engine/teacherDownloads'
import {
  bulkAddRoster, updateRosterEntry, listRoster, parseRosterFile,
} from '../../../utils/classRoster'
import { buildRosterCsvTemplate, parseRosterText } from '../../../utils/rosterImport'
import { mergeLearners } from '../../../utils/learnerDuplicates'
import { classDisplayName } from '../../../shared/schemas/classRegister'
import { useToast } from '../../../shared/components/Toast'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue'
import Button from '../../../shared/components/Button'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import { downloadCsv } from '../services/classListDownload'
import { questionReasons, savesForReview } from '../lib/importReviewGroups'
import ClassListWorkspace from './ClassListWorkspace'
import CaptureClassListFlow from './CaptureClassListFlow'
import ImportReviewScreen from './ImportReviewScreen'
import { Download, FileSpreadsheet, Upload } from '../../../shared/icons/classListIcons'

const PASTE_PLACEHOLDER = `Alex Lobela
Bright Kapaso
Naomi Chipeta

…or with numbers, or as columns copied from Excel:

1. Alex Lobela
2. Bright Kapaso`

/**
 * Parsed rows as review proposals. Anything the parser could not use (a date it
 * could not read) travels with its row, so the review can say so.
 */
function toProposals(rows, source) {
  return rows.map((r) => ({ ...r.entry, source, confidence: 1, importWarnings: r.warnings || [] }))
}

/** Paste names — the fastest path when the list is already in a message. */
function PasteNamesDialog({ onClose, onParsed }) {
  const [text, setText] = useState('')
  const parsed = text.trim() ? parseRosterText(text) : null
  const usable = parsed?.rows.filter((r) => r.status !== 'error') || []

  return (
    <ResponsiveModal onClose={onClose} labelledBy="paste-names-title"
      footer={(
        <div className="flex items-center gap-2">
          <Button type="button" disabled={usable.length === 0}
            onClick={() => onParsed(toProposals(usable, 'paste'))}>
            Review {usable.length || ''} learner{usable.length === 1 ? '' : 's'}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      )}>
      <div className="px-5 pt-5 pb-5 sm:px-6">
      <h2 id="paste-names-title" className="theme-text font-display font-black text-lg pr-10">Paste names</h2>
      <p className="theme-text-muted text-sm mt-1">
        One learner per line. Numbering is understood and stripped, and columns copied from
        Excel come through as separate fields.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        placeholder={PASTE_PLACEHOLDER}
        aria-label="Learner names, one per line"
        className="w-full mt-3 rounded-radius-sm border theme-border theme-card theme-text px-3 py-2.5 text-sm font-mono"
      />
      {parsed && (
        <p className="theme-text-muted text-xs mt-2" role="status">
          {usable.length} learner{usable.length === 1 ? '' : 's'} read
          {parsed.summary.error ? ` · ${parsed.summary.error} line${parsed.summary.error === 1 ? '' : 's'} could not be read` : ''}
          {parsed.headerDetected ? ' · column headings recognised' : ''}
        </p>
      )}
      </div>
    </ResponsiveModal>
  )
}

/** Import file — Excel, CSV, or a PDF/photograph, which goes to the camera path. */
function ImportFileDialog({ onClose, onParsed, onNeedsCapture }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  function downloadTemplate() {
    downloadCsv('zedexams-class-list-template.csv', buildRosterCsvTemplate())
      .catch(() => toast.error('Could not save the template. Please try again.'))
  }

  async function handleFile(file) {
    if (!file) return
    const name = file.name.toLowerCase()
    if (file.type.startsWith('image/') || name.endsWith('.pdf')) {
      // A photographed or scanned list is the capture flow's job — it is the
      // one that can read a page. Handing it over rather than failing here
      // means a teacher who picked the obvious button still gets somewhere.
      onNeedsCapture(file)
      return
    }
    setBusy(true)
    try {
      // parseRosterFile already picks the .xlsx path (jszip) or the text path
      // by extension, and both funnel through rowsToRoster — so a spreadsheet
      // and a pasted block are validated by the same rules.
      const parsed = await parseRosterFile(file)
      const usable = parsed.rows.filter((r) => r.status !== 'error')
      if (!usable.length) {
        toast.error('No learners could be read from that file. Check it has a column of names.')
        return
      }
      onParsed(toProposals(usable, 'file'))
    } catch (err) {
      console.warn('[ClassListPanel] file import failed', err)
      toast.error(err?.message || 'That file could not be read.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveModal onClose={onClose} labelledBy="import-file-title">
      <div className="px-5 pt-5 pb-5 sm:px-6">
      <h2 id="import-file-title" className="theme-text font-display font-black text-lg pr-10">Import a file</h2>
      <p className="theme-text-muted text-sm mt-1">
        Excel, CSV, or a Word table saved as CSV. A photograph or PDF of a written list
        goes to the scanner instead.
      </p>

      <label className="mt-4 block rounded-radius-md border-2 border-dashed theme-border p-6 text-center cursor-pointer">
        <input type="file" accept=".csv,.txt,.xlsx,.xls,image/*,application/pdf" className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = '' // so picking the same file again is noticed
            handleFile(file)
          }} disabled={busy} />
        <span className="inline-grid place-items-center w-12 h-12 rounded-radius-md theme-bg-subtle theme-text-muted mx-auto">
          <Upload size={22} aria-hidden="true" />
        </span>
        <span className="block theme-text font-black text-sm mt-2">
          {busy ? 'Reading the file…' : 'Choose a file'}
        </span>
        <span className="block theme-text-muted text-xs mt-0.5">.xlsx · .csv · .txt · .pdf · photograph</span>
      </label>

      <button type="button" onClick={downloadTemplate}
        className="mt-3 inline-flex items-center gap-1.5 theme-accent-text text-sm font-black min-h-[44px]">
        <Download size={15} aria-hidden="true" />
        Download the Excel/CSV template
      </button>
      <p className="theme-text-muted text-xs mt-1 flex items-start gap-1.5">
        <FileSpreadsheet size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
        Columns: No., Admission number, Full name, Gender, Parent phone, Admission date.
        Any order, and extra columns are ignored.
      </p>
      </div>
    </ResponsiveModal>
  )
}

export default function ClassListPanel({ register, onRosterChange }) {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const toast = useToast()
  const className = classDisplayName(register)

  const [flow, setFlowState] = useState(null) // null | 'capture' | 'paste' | 'file'
  // What the scanner opens with: a file from the Import dialog, or the pages of
  // a scan the teacher came back to.
  const [captureStart, setCaptureStart] = useState({})
  const [review, setReview] = useState(null) // { proposed, existing, pages, pageCount, failedPages }
  const [saving, setSaving] = useState(false)

  // Reading a file or a list takes time, and the teacher can close the screen
  // meanwhile. The number changes with every open and close, so an answer that
  // arrives for a closed screen is dropped instead of opening the review.
  const flowId = useRef(0)
  const [openFlowId, setOpenFlowId] = useState(0)
  const setFlow = useCallback((next, start = {}) => {
    flowId.current += 1
    setOpenFlowId(flowId.current)
    setCaptureStart(start)
    setFlowState(next)
  }, [])

  const openReview = useCallback(async (proposed, { pages = [], pageCount = 0, failedPages = [], from } = {}) => {
    if (from !== flowId.current) return
    let existing = []
    try {
      // Read the CURRENT list rather than trusting a snapshot the workspace is
      // holding: the duplicate check against what is already saved is the one
      // that stops a re-import doubling a class, and it has to be accurate.
      existing = await listRoster(register.id)
    } catch (err) {
      console.warn('[ClassListPanel] could not read the existing list', err)
      if (from === flowId.current) {
        toast.info('We could not check these against your saved list, so duplicates may not be flagged.')
      }
    }
    if (from !== flowId.current) return
    setFlow(null)
    setReview({ proposed, existing, pages, pageCount, failedPages })
  }, [register.id, setFlow, toast])

  /** Back to the scanner with the same pages, to retake one that failed. */
  function backToPages() {
    setFlow('capture', {
      // The strip's own preview links were released when it closed.
      pages: review.pages.map((p) => ({ ...p, previewUrl: p.dataUrl })),
    })
    setReview(null)
  }

  /**
   * The ONLY place an import writes learners.
   *
   * Counts what actually happened rather than what was planned: a write that
   * fails halfway through must report the learners it added, not the number it
   * intended to. A teacher told "86 added" who has 40 will import the file
   * again and end up with 126.
   */
  async function commitImport(plan) {
    setSaving(true)
    const done = { added: 0, merged: 0, failed: 0 }
    let onWritten
    let waiting = false // held by the device until there is internet
    const uploadFailed = (err) => {
      console.warn('[ClassListPanel] a queued import was refused', err)
      toast.error(`The learners for ${className} did not upload. Please add them again.`)
    }
    try {
      if (plan.toAdd.length) {
        const entries = plan.toAdd.map((row) => ({
          fullName: row.fullName,
          admissionNumber: row.admissionNumber || null,
          gender: row.gender || null,
          parentPhone: row.parentPhone || null,
          admissionDate: row.admissionDate || null,
          learnerNumber: row.learnerNumber || '',
          status: row.status || 'active',
          source: row.source || 'file',
          importSessionId: row.importSessionId || null,
          // Only a real question is flagged. A missing admission number shows
          // on the class list as missing, and holds nobody up.
          needsReview: savesForReview(row),
          reviewReasons: savesForReview(row) ? questionReasons(row) : [],
        }))
        const folded = plan.mergedInImport.length
        try {
          // All in one write. The review has already settled who is a double,
          // so nobody is dropped here for sharing a name.
          const handedOver = new Promise((resolve) => { onWritten = resolve })
          const write = bulkAddRoster(register.id, currentUser.uid, entries, { dedupe: false, onWritten })
          await Promise.race([write, handedOver])
          const state = await sendOrQueue(write, { onLateError: uploadFailed })
          const { skipped } = state === 'sent' ? await write : { skipped: 0 }
          waiting = state === 'queued'
          done.added += entries.length - skipped
          done.failed += skipped
          done.merged += folded
        } catch (err) {
          console.warn('[ClassListPanel] could not add the learners', err)
          done.failed += entries.length + folded
        }
      }

      // Two rows can go into one saved learner. The second has to start from
      // what the first left, or it writes the old blanks back.
      const saved = new Map()
      for (const { row, into } of plan.toMerge) {
        if (!into?.id) { done.failed += 1; continue }
        try {
          const { merged } = mergeLearners(saved.get(into.id) || into, row)
          const state = await sendOrQueue(updateRosterEntry(register.id, into.id, {
            admissionNumber: merged.admissionNumber ?? null,
            gender: merged.gender ?? null,
            parentPhone: merged.parentPhone ?? null,
            dateOfBirth: merged.dateOfBirth ?? null,
            admissionDate: merged.admissionDate ?? null,
            needsReview: merged.needsReview,
            reviewReasons: merged.reviewReasons,
          }), { onLateError: uploadFailed })
          waiting = waiting || state === 'queued'
          saved.set(into.id, merged)
          done.merged += 1
        } catch (err) {
          console.warn('[ClassListPanel] could not merge a learner', err)
          done.failed += 1
        }
      }

      const toCheck = plan.toAdd.filter(savesForReview).length
      const parts = [
        done.added ? `${done.added} added` : '',
        done.merged ? `${done.merged} merged` : '',
        plan.summary.skipped ? `${plan.summary.skipped} skipped` : '',
        toCheck ? `${toCheck} to check` : '',
      ].filter(Boolean)

      if (done.failed && !done.added && !done.merged) {
        // Nothing went in, so the checked list stays open to press again.
        toast.error(`${done.failed === 1 ? 'The learner was' : `The ${done.failed} learners were`} not saved. Please try again.`)
        return
      }
      if (done.failed) {
        toast.error(`${done.added + done.merged ? `${parts.join(', ')}. ` : ''}${done.failed} could not be saved. Import ${done.failed === 1 ? 'it' : 'those'} again.`)
      } else if (waiting) {
        toast.info(`${className}: ${parts.join(', ')} on this device. ${navigator.onLine === false ? 'The upload will finish when you are online.' : 'Still uploading.'}`)
      } else {
        toast.success(`${className}: ${parts.join(', ')}.`)
      }
      setReview(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ClassListWorkspace
        register={register}
        onRosterChange={onRosterChange}
        onCapture={() => setFlow('capture')}
        onImportFile={() => setFlow('file')}
        onPasteNames={() => setFlow('paste')}
      />

      {flow === 'capture' && (
        <CaptureClassListFlow
          className={className}
          initialPages={captureStart.pages}
          initialFiles={captureStart.files}
          onCancel={() => setFlow(null)}
          onExtracted={(session, pages) => openReview(session.rows, {
            pages,
            pageCount: session.stats.pagesUsed,
            failedPages: session.pages
              .filter((p) => p.skipReason === 'extraction_failed')
              .map((p) => p.position),
            from: openFlowId,
          })}
        />
      )}

      {flow === 'paste' && (
        <PasteNamesDialog onClose={() => setFlow(null)} onParsed={(rows) => openReview(rows, { from: openFlowId })} />
      )}

      {flow === 'file' && (
        <ImportFileDialog
          onClose={() => setFlow(null)}
          onParsed={(rows) => openReview(rows, { from: openFlowId })}
          onNeedsCapture={(file) => {
            // Reading a photo or PDF uses AI, the same lock as the Capture
            // button. The import window stays open so an Excel or CSV file
            // can still be picked.
            if (!requirePaidTeacherAi({ userProfile, isAdmin, tool: 'class_list' })) return
            toast.info('That looks like a scan — opening the page scanner so we can read it.')
            setFlow('capture', { files: [file] })
          }}
        />
      )}

      {review && (
        <ImportReviewScreen
          proposed={review.proposed}
          existing={review.existing}
          pages={review.pages}
          pageCount={review.pageCount}
          failedPages={review.failedPages}
          onBackToPages={backToPages}
          className={className}
          saving={saving}
          onCancel={() => setReview(null)}
          onConfirm={commitImport}
        />
      )}
    </>
  )
}
