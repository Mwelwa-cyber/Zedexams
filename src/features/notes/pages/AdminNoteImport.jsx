// src/features/notes/pages/AdminNoteImport.jsx
//
// /admin/lessons/import — pick a document or paste text, run the import, then
// create a draft study note and hand off to the editor for review.

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getActiveGrades, getSubjectsForGrade } from '../../../config/curriculum'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import { ImportNotePanel } from '../components/ImportNotePanel'
import { importNoteDocument } from '../lib/noteImport'
import { createNote } from '../lib/firestore'
import { buildStudyExcerpt, stripMd } from '../lib/studyBlocks'
import { ArrowLeft } from '../../../shared/components/icons'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import '../styles/notes.css'
import { ensureNotesFonts } from '../lib/notesFonts'

ensureNotesFonts()

const selectCls = 'w-full min-h-[44px] rounded-xl border-2 border-[#0F1B2D] bg-white px-3 text-sm text-[#0F1B2D]'

/** What to call the note when the admin gave no title: its own first heading. */
export function importedTitle(blocks, fileName) {
  const heading = blocks.find((b) => b?.type === 'heading' && b.text?.trim())?.text || ''
  return stripMd(heading).replace(/\[\[|\]\]/g, '').trim()
    || String(fileName || '').replace(/\.[^.]+$/, '').trim()
    || 'Imported note'
}

export function AdminNoteImport() {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const [grade, setGrade] = useState('')
  const [subject, setSubject] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState(null)
  const [warnings, setWarnings] = useState([])
  const [error, setError] = useState('')
  const [importedId, setImportedId] = useState('')

  const subjects = grade ? getSubjectsForGrade(Number(grade)) : []
  const ready = Boolean(grade && subject)

  const onImport = async ({ kind, file, text: pasted }) => {
    setImporting(true); setError(''); setWarnings([]); setProgress(null); setImportedId('')
    try {
      const { blocks, warnings: w } = await importNoteDocument({
        kind, file, text: pasted, uid: currentUser.uid, onProgress: setProgress,
      })
      if (!blocks.length) throw new Error('No note could be made from this. Try another file, or paste the text.')
      const id = await createNote({
        title: title.trim() || importedTitle(blocks, file?.name), subject, grade,
        noteFormat: 'study', blocks, excerpt: buildStudyExcerpt(blocks),
        createdBy: currentUser.uid,
      })
      setText('')
      // Opening the note at once would take a warning (missing text, pages not
      // read) off the screen before anyone could read it.
      if (w?.length) {
        setWarnings(w)
        setImportedId(id)
        return
      }
      navigate(`/admin/lessons/${id}/edit`, { replace: true })
    } catch (e) {
      console.error('note import failed', e)
      setError(e?.code ? friendlyMessage(e, 'It did not work. Please try again.') : e?.message || 'It did not work. Please try again.')
    } finally {
      setImporting(false); setProgress(null)
    }
  }

  return (
    <div className="notes-studio min-h-screen">
      <main className="max-w-2xl mx-auto px-4 py-6">
        <Link to="/admin/lessons" className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F1B2D] mb-4">
          <ArrowLeft size={15} /> All notes
        </Link>
        <h1 className="font-display text-3xl text-[#0F1B2D] mb-1">Bring in a document</h1>
        <p className="text-sm text-[#4A5A6E] mb-6">It becomes a draft note. Learners see nothing until you check it and publish it.</p>

        <div className="notes-card p-5 mb-5 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-[#0F1B2D]">Grade
            <select
              className={selectCls} value={grade} disabled={importing}
              onChange={(e) => { setGrade(e.target.value); if (!getSubjectsForGrade(Number(e.target.value)).includes(subject)) setSubject('') }}
            >
              <option value="" disabled>Choose the grade…</option>
              {getActiveGrades().map((g) => <option key={g.value} value={g.value}>Grade {g.value}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-[#0F1B2D]">Subject
            <select className={selectCls} value={subject} disabled={importing || !grade} onChange={(e) => setSubject(e.target.value)}>
              <option value="" disabled>{grade ? 'Choose the subject…' : 'Choose the grade first'}</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-[#0F1B2D] sm:col-span-2">Title, if you want your own
            <input
              className={selectCls} value={title} disabled={importing} onChange={(e) => setTitle(e.target.value)}
              placeholder="Its first heading is used"
            />
          </label>
        </div>

        {error && <div role="alert" className="notes-card p-3 mb-4 text-sm text-[#9F1239]">{error}</div>}
        {importedId && (
          <div className="notes-card p-3 mb-4 text-sm text-[#0F1B2D]" role="status">
            <p className="mb-2">The draft note is made. Please check the points below in it.</p>
            <Link to={`/admin/lessons/${importedId}/edit`} className="min-h-[44px] inline-flex items-center font-semibold underline">
              Open the note
            </Link>
          </div>
        )}
        <ImportNotePanel
          importing={importing} progress={progress} warnings={warnings} onImport={onImport}
          ready={ready} text={text} onTextChange={setText}
        />
      </main>
      <LeaveGuard
        when={importing || text.trim().length > 0}
        up="/admin/lessons"
        title={importing ? 'Leave while it is being read?' : 'Leave without making the note?'}
        message={importing ? 'The note would not be made.' : 'The text you pasted is not kept.'}
      />
    </div>
  )
}

export default AdminNoteImport
