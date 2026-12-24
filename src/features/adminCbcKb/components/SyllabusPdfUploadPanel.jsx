/**
 * SyllabusPdfUploadPanel — admin tool to ingest a CBC syllabus PDF into
 * the cbcKnowledgeBase via the extractTopicsFromPdf callable.
 *
 * Flow:
 *   1. Admin picks a PDF, grade, subject.
 *   2. PDF uploads to syllabus-uploads-pdf/{version}/{filename}.pdf.
 *   3. Client calls extractTopicsFromPdf which downloads + extracts
 *      text, asks Claude for structured topics, writes each topic to
 *      cbcKnowledgeBase/{version}/topics, flagged needs_check, and returns
 *      a summary. They are in use at once and listed as "Topics you added".
 *
 * Embedded in CbcKbAdmin under the Knowledge Base page so admins can
 * grow the KB without leaving the topic editor.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ref as storageRef } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'
import { assertFileSignature } from '../../../utils/fileSignature'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { storage } from '../../../firebase/config'
import { getActiveKbVersion, KB_VERSION } from '../../../utils/adminCbcKbService'
import { TEACHER_GRADES, TEACHER_SUBJECTS } from '../../../utils/teacherTools'
import LeaveGuard from '../../../shared/components/LeaveGuard'

const functions = getFunctions(app, 'us-central1')
const extractCallable = httpsCallable(functions, 'extractTopicsFromPdf', {
  timeout: 540_000,
})

const MAX_FILE_BYTES = 25 * 1024 * 1024
const ACCEPT_PDF = 'application/pdf,.pdf'

function safeFilename(name) {
  return String(name || 'syllabus')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'syllabus'
}

export default function SyllabusPdfUploadPanel({ onComplete }) {
  const [version, setVersion] = useState(null)
  const [file, setFile] = useState(null)
  const [grade, setGrade] = useState('')
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    getActiveKbVersion().then((v) => {
      if (!cancelled) setVersion(v || KB_VERSION)
    }).catch(() => {
      if (!cancelled) setVersion(KB_VERSION)
    })
    return () => { cancelled = true }
  }, [])

  const gradeOptions = useMemo(() => {
    return TEACHER_GRADES.filter((g) => g && g.value)
  }, [])
  const subjectOptions = useMemo(() => {
    return (TEACHER_SUBJECTS || [])
      .filter((s) => s && s.value)
      .map((s) => ({ value: s.value, label: s.label || s.value }))
  }, [])

  function pickFile(f) {
    setError(null)
    setResult(null)
    if (!f) { setFile(null); return }
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF file.')
      setFile(null)
      return
    }
    if (f.size > MAX_FILE_BYTES) {
      setError(`This file is too big (${(f.size / 1024 / 1024).toFixed(1)} MB). The biggest allowed is 25 MB.`)
      setFile(null)
      return
    }
    setFile(f)
  }

  async function handleExtract() {
    if (!file || !version) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      // The declared type / .pdf extension is the client's word — verify the
      // real bytes before this document is uploaded and parsed (STOR-003).
      await assertFileSignature(file, ['application/pdf'], { label: 'a PDF' })
      setStep('Sending the PDF…')
      const stamp = Date.now()
      const safeName = `${stamp}-${safeFilename(file.name)}.pdf`
      const storagePath = `syllabus-uploads-pdf/${version}/${safeName}`
      const ref = storageRef(storage, storagePath)
      await uploadBytes(ref, file, { contentType: 'application/pdf' })

      setStep('Reading the topics. This can take a minute. Keep this page open.')
      const res = await extractCallable({
        storagePath,
        grade,
        subject,
        version,
      })
      setResult(res?.data || null)
      setStep('')
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      if (typeof onComplete === 'function' && res?.data?.topicCount > 0) {
        onComplete(res.data)
      }
    } catch (e) {
      console.error('syllabus PDF was not read', e)
      setError(e?.code === 'file-signature-mismatch'
        ? 'This is not a real PDF file. It may have been renamed.'
        : 'The PDF was not read. Check your internet and try again. If it is a scan (a photo of each page), it cannot be read.')
      setStep('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="ss-custom-panel" aria-label="Read topics from a PDF">
      <LeaveGuard
        when={busy}
        up="/admin/cbc-kb"
        title="Leave while the PDF is being read?"
        message="You may have to send it again."
      />
      <h2 className="ss-sh-title">Read topics from a PDF</h2>
      <p className="ss-custom-blurb">
        The AI reads the topics in a syllabus PDF and adds them to “Topics you added”. They are
        used straight away, so check them. The PDF must have real text, not photos of pages.
        Biggest size 25 MB.
      </p>

      <div className="ss-ct-grade-row ss-panel-form">
        <div className="ss-field">
          <label htmlFor="pdf-grade">Grade</label>
          <select id="pdf-grade" value={grade} onChange={(e) => setGrade(e.target.value)} disabled={busy}>
            <option value="">Choose…</option>
            {gradeOptions.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </div>
        <div className="ss-field">
          <label htmlFor="pdf-subject">Subject</label>
          <select id="pdf-subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy}>
            <option value="">Choose…</option>
            {subjectOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="ss-field">
          <label htmlFor="pdf-file">PDF file</label>
          <input
            id="pdf-file"
            ref={inputRef}
            type="file"
            accept={ACCEPT_PDF}
            disabled={busy}
            onChange={(e) => pickFile(e.target.files?.[0] || null)}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={handleExtract}
        disabled={busy || !file || !version || !grade || !subject}
        className="ss-btn-primary"
      >
        {busy ? 'Reading…' : 'Read the topics'}
      </button>
      {!busy && file && (!grade || !subject) && <p className="ss-custom-blurb">Choose the grade and the subject first.</p>}
      {step && <p role="status" className="ss-custom-blurb">{step}</p>}
      {error && <p role="alert" className="ss-panel-bad">{error}</p>}

      {result && (
        <div role="status" className="ss-custom-blurb">
          <p>
            {result.topicCount > 0
              ? `${result.topicCount} topic${result.topicCount === 1 ? '' : 's'} added.`
              : 'No topics were found in this PDF.'}
            {result.skippedCount > 0 && ` ${result.skippedCount} could not be used.`}
          </p>
          {result.truncated && <p>The PDF is long, so only the first part was read. Split it and send the rest.</p>}
        </div>
      )}
    </section>
  )
}
