/**
 * CurriculumUploadPanel ("Teaching books") — admin tool to push books and
 * modules (DOCX / PDF / XLSX) straight into the text the teacher generators
 * read. No review queue: a book is live the moment the function returns, and
 * it cannot be re-filed, so grade and subject start EMPTY and Add stays off
 * until both are chosen.
 *
 * Pairs with `functions/teacherTools/uploadCurriculumModule.js`.
 * Route: /admin/curriculum-upload (registered in src/app/App.jsx).
 *
 * Flow:
 *   1. Admin picks grade + subject + file (+ optional type / term / topic).
 *   2. File uploads to curriculum-uploads/{uid}/{stamp-name}.{ext}.
 *   3. Client calls uploadCurriculumModule with the storage path.
 *   4. Server downloads, parses, chunks, embeds, writes curriculum/ +
 *      rag_chunks/, mirrors a summary to curriculumUploads/ which this
 *      page subscribes to for the recent-uploads list.
 *   5. Delete button calls deleteCurriculumUpload which tears down the
 *      curriculum doc + every rag_chunks row + the Storage blob.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ref as storageRef } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'
import { assertFileSignature } from '../../../utils/fileSignature'
import { getFunctions, httpsCallable } from 'firebase/functions'
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  limit as limitFn,
} from 'firebase/firestore'
import app, { storage, db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { TEACHER_GRADES, TEACHER_SUBJECTS } from '../../../utils/teacherTools'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useToast } from '../../../shared/components/Toast'
import { isBlindEmpty } from '../../../shared/utils/liveRead'
import { getActiveVersionMeta } from '../lib/syllabusReplaceService'

const functions = getFunctions(app, 'us-central1')
const uploadCallable = httpsCallable(functions, 'uploadCurriculumModule', {
  timeout: 540_000,
})
const deleteCallable = httpsCallable(functions, 'deleteCurriculumUpload', {
  timeout: 120_000,
})

const MAX_FILE_BYTES = 25 * 1024 * 1024
const LIST_LIMIT = 30

const ACCEPT_ATTR = [
  'application/pdf',
  '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsx',
].join(',')

const EXT_TO_CONTENT_TYPE = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

const DOCUMENT_TYPE_OPTIONS = [
  { value: 'module', label: 'Module or notes' },
  { value: 'syllabus', label: 'Syllabus' },
  { value: 'scheme_of_work', label: 'Scheme of work' },
  { value: 'lesson_plan', label: 'Lesson plan' },
  { value: 'assessment', label: 'Test or past paper' },
  { value: 'teachers_guide', label: "Teacher's guide" },
  { value: 'learners_book', label: "Learner's book" },
]

function safeFilename(name) {
  return String(name || 'module')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'module'
}

function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

const FIELD = 'w-full min-h-[44px] rounded-xl border theme-border theme-card theme-text px-3 py-2 text-base font-bold'
const labelOf = (list, value) => list.find((o) => o.value === value)?.label || value || ''

function dayOf(ts) {
  const d = ts?.toDate ? ts.toDate() : new Date(ts || NaN)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Why a book was not added, in words. The server's own text carries codes. */
function whyNot(err) {
  const code = String(err?.code || '')
  if (code.endsWith('resource-exhausted')) return 'You have added many books in a short time. Wait a while and try again.'
  if (code.endsWith('failed-precondition') || code.endsWith('invalid-argument')) {
    return 'The file has no text we can read. A scanned or photographed book does not work.'
  }
  if (code === 'file-signature-mismatch') return 'The file is not a real PDF, Word or Excel file. It may have been renamed.'
  return 'Check your internet and try again.'
}

export default function CurriculumUploadPanel() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [file, setFile] = useState(null)
  const [grade, setGrade] = useState('')
  const [subject, setSubject] = useState('')
  const [term, setTerm] = useState('')
  const [topic, setTopic] = useState('')
  const [documentType, setDocumentType] = useState('module')
  const [busy, setBusy] = useState(false)
  const [uploads, setUploads] = useState(null) // null = not loaded yet
  const [listFailed, setListFailed] = useState(false)
  const [listAttempt, setListAttempt] = useState(0)
  const [booksUsed, setBooksUsed] = useState(null) // null = not known
  const [deleting, setDeleting] = useState(false)
  // Upload awaiting ConfirmDialog approval before the delete callable runs.
  const [pendingDelete, setPendingDelete] = useState(null)
  const inputRef = useRef(null)

  // The last 30, live, so a finished upload appears by itself (the callable
  // writes the summary doc inside its batched commit). An empty answer from
  // this device is not "no books": wait for the server's own.
  useEffect(() => {
    setListFailed(false)
    const q = query(collection(db, 'curriculumUploads'), orderBy('uploadedAt', 'desc'), limitFn(LIST_LIMIT))
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        if (isBlindEmpty(snap)) return
        setUploads(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })))
      },
      (err) => {
        console.warn('[curriculum-uploads] subscription error', err?.code, err?.message)
        setListFailed(true)
      },
    )
  }, [listAttempt])

  // Putting a new national syllabus in use switches the books off for the AI
  // tools, and this page must not go on saying they are read.
  useEffect(() => {
    let live = true
    getActiveVersionMeta()
      .then((meta) => { if (live && !meta.error) setBooksUsed(meta.usePrivateCurriculum) })
      .catch(() => {})
    return () => { live = false }
  }, [])

  const gradeOptions = useMemo(() => {
    return TEACHER_GRADES.filter((g) => g && g.value).map((g) => ({
      value: g.value,
      label: g.label || g.value,
    }))
  }, [])
  const subjectOptions = useMemo(() => {
    return (TEACHER_SUBJECTS || [])
      .filter((s) => s && s.value)
      .map((s) => ({ value: s.value, label: s.label || s.value }))
  }, [])

  function clearFile() {
    setFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  function pickFile(f) {
    if (!f) return
    if (!EXT_TO_CONTENT_TYPE[extOf(f.name)]) {
      toast.error('Choose a PDF, Word (.docx) or Excel (.xlsx) file.')
      clearFile()
      return
    }
    if (f.size > MAX_FILE_BYTES) {
      toast.error(`This file is ${(f.size / 1024 / 1024).toFixed(1)} MB. The largest is 25 MB.`)
      clearFile()
      return
    }
    setFile(f)
  }

  async function handleUpload(e) {
    e.preventDefault()
    if (!file || !grade || !subject || busy || !currentUser?.uid) return
    setBusy(true)
    try {
      const ext = extOf(file.name) || 'pdf'
      // The extension is the client's word — verify the real bytes match the
      // declared format before this document is uploaded and parsed (STOR-003).
      await assertFileSignature(file, [EXT_TO_CONTENT_TYPE[ext]], { label: 'a PDF, Word or Excel file' })
      const storagePath = `curriculum-uploads/${currentUser.uid}/${Date.now()}-${safeFilename(file.name)}.${ext}`
      await uploadBytes(storageRef(storage, storagePath), file, { contentType: EXT_TO_CONTENT_TYPE[ext] })
      await uploadCallable({
        storagePath,
        filename: file.name,
        grade,
        subject,
        term: term === '' ? null : Number(term),
        topic: topic.trim() || null,
        documentType,
      })
      toast.success(`${file.name} is added to ${labelOf(gradeOptions, grade)} ${labelOf(subjectOptions, subject)}.`)
      clearFile()
      setTopic('')
    } catch (err) {
      console.error('teaching book was not added', err)
      toast.error(`The book was not added. ${whyNot(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function performDelete() {
    setDeleting(true)
    try {
      await deleteCallable({ id: pendingDelete.id })
      toast.success(`${pendingDelete.filename || 'The book'} is deleted.`)
    } catch (err) {
      console.error('teaching book was not deleted', err)
      toast.error('The book was not deleted. Check your internet and try again.')
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6 space-y-5 theme-text">
      <SeoHelmet title="Teaching books · Admin" path="/admin/curriculum-upload" noIndex />
      <LeaveGuard
        when={busy}
        title="Leave while the book is being added?"
        message="The book is still being read. If you leave now it may not be added."
      />
      <header className="space-y-1">
        <h1 className="text-2xl font-black">Teaching books</h1>
        <p className="text-sm theme-text-muted">
          Books and notes the AI tools read when they write lesson plans, tests and notes for teachers.
        </p>
        {booksUsed === false && (
          <p className="text-sm font-bold" role="status">
            The AI tools are not reading these books now, because a new national syllabus is in use.
          </p>
        )}
      </header>

      <form onSubmit={handleUpload} className="theme-card rounded-2xl border theme-border p-4 space-y-4">
        <h2 className="font-black">Add a book</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="block mb-1">Grade</span>
            <select value={grade} onChange={(e) => setGrade(e.target.value)} disabled={busy} className={FIELD}>
              <option value="">Choose grade</option>
              {gradeOptions.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="block mb-1">Subject</span>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy} className={FIELD}>
              <option value="">Choose subject</option>
              {subjectOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="block mb-1">What it is</span>
            <select value={documentType} onChange={(e) => setDocumentType(e.target.value)} disabled={busy} className={FIELD}>
              {DOCUMENT_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="block mb-1">Term</span>
            <select value={term} onChange={(e) => setTerm(e.target.value)} disabled={busy} className={FIELD}>
              <option value="">Any term</option>
              <option value="1">Term 1</option>
              <option value="2">Term 2</option>
              <option value="3">Term 3</option>
            </select>
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="block mb-1">Topic, if the book is about one topic</span>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={busy}
              maxLength={200}
              placeholder="For example: Fractions"
              className={FIELD}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {file ? 'Choose another file' : 'Choose the file'}
          </Button>
          <input
            ref={inputRef}
            type="file"
            aria-label="Book file"
            accept={ACCEPT_ATTR}
            disabled={busy}
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] || null)}
          />
          <span className="text-sm min-w-0 break-words">{file ? file.name : 'PDF, Word or Excel, up to 25 MB'}</span>
        </div>

        <Button type="submit" disabled={busy || !file || !grade || !subject}>
          {busy ? 'Adding the book…' : 'Add the book'}
        </Button>
        <p className="text-sm theme-text-muted" role="status">
          {busy
            ? 'This can take a minute for a big book. Keep this page open.'
            : file && (!grade || !subject)
              ? 'Choose the grade and the subject first.'
              : 'Check the grade and subject. A book in the wrong place must be deleted and added again.'}
        </p>
      </form>

      <section className="space-y-3">
        <h2 className="font-black">Books added</h2>
        {listFailed ? (
          <ContentLoadError title="The books did not load" message="Check your internet and try again." onRetry={() => setListAttempt((n) => n + 1)} />
        ) : uploads === null ? (
          <p className="text-sm theme-text-muted">Loading the books…</p>
        ) : uploads.length === 0 ? (
          <p className="text-sm theme-text-muted">No books yet.</p>
        ) : (
          <ul className="theme-card rounded-2xl border theme-border" aria-label="Books added">
            {uploads.map((u) => (
              <li key={u.id} className="p-4 border-t first:border-t-0 theme-border flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 basis-56 text-sm">
                  <p className="font-bold break-words">{u.filename || 'No file name'}</p>
                  <p>
                    {[labelOf(gradeOptions, u.grade), labelOf(subjectOptions, u.subject), u.term ? `Term ${u.term}` : ''].filter(Boolean).join(' · ')}
                  </p>
                  <p className="theme-text-muted">
                    {[labelOf(DOCUMENT_TYPE_OPTIONS, u.documentType || 'module'), u.topic, dayOf(u.uploadedAt)].filter(Boolean).join(' · ')}
                  </p>
                  {u.embeddedCount != null && u.embeddedCount < u.chunkCount && (
                    <p className="font-bold text-amber-800">
                      The AI tools can find {u.embeddedCount} of its {u.chunkCount} parts. Delete it and add it again to try the rest.
                    </p>
                  )}
                </div>
                <Button variant="secondary" size="md" onClick={() => setPendingDelete(u)}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
        {uploads?.length === LIST_LIMIT && (
          <p className="text-sm theme-text-muted">These are the newest {LIST_LIMIT}.</p>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete ${pendingDelete?.filename || 'this book'}?`}
        message="The AI tools stop reading it at once. This cannot be undone, but you can add the file again."
        confirmLabel="Delete the book"
        variant="danger"
        loading={deleting}
        onConfirm={performDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
