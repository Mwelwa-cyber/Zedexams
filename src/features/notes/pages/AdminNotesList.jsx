// src/features/notes/pages/AdminNotesList.jsx
//
// /admin/lessons — the admin's home screen for Notes Studio.
// Lists every note, whoever made it (drafts + published), with filters, search,
// and a "New note" button. The other ways to make one are under More.

import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { FileText, Plus, ImageIcon, Upload } from '../../../shared/components/icons'
import { useAuth } from '../../../contexts/AuthContext'
import { useAdminNotes } from '../hooks/useAdminNotes'
import { notesWithDrafts } from '../lib/noteDraftCore'
import { NoteFilters } from '../components/NoteFilters'
import { NoteCard } from '../components/NoteCard'
import { SeedImportPanel } from '../components/SeedImportPanel'
import ActionMenu from '../../../shared/components/ActionMenu'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ShowMore from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import '../styles/notes.css'
import { ensureNotesFonts } from '../lib/notesFonts'

ensureNotesFonts()

const STEP = 50
const DEFAULTS = { q: '', subject: 'all', grade: 'all', status: 'all', by: 'all' }

export function AdminNotesList() {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const { pathname, search: address } = useLocation()
  // The search, filters and length live in the address, so coming back from a note
  // finds the list as it was. Replaced, never added: Back leaves the list.
  const [params, setParams] = useSearchParams()
  const value = (key) => params.get(key) || DEFAULTS[key]
  const set = (key) => (next) => setParams((was) => {
    const p = new URLSearchParams(was)
    if (!next || next === DEFAULTS[key]) p.delete(key)
    else p.set(key, next)
    if (key !== 'show') p.delete('show')
    return p
  }, { replace: true })

  const filters = { subject: value('subject'), grade: value('grade'), status: value('status') }
  const { notes, names, loading, failed, totalCount, retry } = useAdminNotes({
    ...filters, mine: value('by') === 'me', search: value('q'),
  })
  const count = Math.max(STEP, Number(params.get('show')) || 0)
  const [importing, setImporting] = useState(false)
  const waiting = useMemo(() => notesWithDrafts(currentUser?.uid), [currentUser?.uid])
  const from = `${pathname}${address}`
  const filtered = Object.values(filters).some((v) => v !== 'all') || value('by') === 'me'

  return (
    <div className="notes-studio notes-studio--soft min-h-full">
      <SeoHelmet title="Admin notes" noIndex />
      <main className="max-w-6xl mx-auto px-4 sm:px-5 py-6">
        <div className="flex items-end justify-between mb-6 flex-wrap gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl tracking-tight text-neutral-900">Notes</h1>
            <p className="text-sm text-neutral-600 mt-1">
              {totalCount === null ? 'Every note, from everyone.'
                : filtered || value('q') ? `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} found.`
                  : `${totalCount} ${totalCount === 1 ? 'note' : 'notes'}, from everyone, newest changes first.`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to="/admin/lessons/new"
              state={{ from }}
              className="admin-game-btn-primary min-h-[44px] text-sm"
            >
              <Plus size={16} /> New note
            </Link>
            <ActionMenu
              label="More"
              caret
              buttonClassName="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl text-sm font-medium border border-neutral-300 bg-white text-neutral-800"
              items={[
                { label: 'Bring in a document', hint: 'Turn a Word or text file into a note', icon: Upload, onSelect: () => navigate('/admin/lessons/import') },
                { label: 'Make picture slides with AI', hint: 'A short illustrated note', icon: ImageIcon, onSelect: () => navigate('/admin/lessons/visual/new') },
                { label: 'Bring in the built-in notes', hint: 'It also happens by itself', icon: FileText, onSelect: () => setImporting(true) },
              ]}
            />
          </div>
        </div>

        <NoteFilters
          search={value('q')}        onSearchChange={set('q')}
          subject={filters.subject}  onSubjectChange={set('subject')}
          grade={filters.grade}      onGradeChange={set('grade')}
          status={filters.status}    onStatusChange={set('status')}
          by={value('by')}           onByChange={set('by')}
        />

        {failed ? (
          <ContentLoadError
            title="Could not load the notes"
            message="Check your connection and try again. Nothing has happened to the notes."
            onRetry={retry}
          />
        ) : loading ? (
          <SkeletonGrid />
        ) : notes.length === 0 ? (
          <EmptyState search={value('q')} filtered={filtered} onClear={() => setParams({}, { replace: true })} />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {notes.slice(0, count).map(note => (
                <NoteCard
                  key={note.id}
                  note={note}
                  maker={note.createdBy === currentUser?.uid ? 'you' : names[note.createdBy]}
                  waiting={waiting.has(note.id)}
                  from={from}
                />
              ))}
            </div>
            <ShowMore left={Math.max(0, notes.length - count)} step={STEP} onMore={() => set('show')(String(count + STEP))} />
          </>
        )}
      </main>
      <SeedImportPanel open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-white rounded-xl border border-neutral-200 p-4">
          <div className="flex gap-2 mb-3">
            <Skeleton width={96} height={20} className="!rounded-full" />
            <Skeleton width={64} height={20} className="!rounded-full" />
          </div>
          <Skeleton width="75%" height={28} className="!rounded mb-2" />
          <Skeleton height={16} className="!rounded mb-1" />
          <Skeleton width="66%" height={16} className="!rounded" />
        </div>
      ))}
    </div>
  )
}

function EmptyState({ search, filtered, onClear }) {
  if (!search && !filtered) {
    return (
      <div className="text-center py-16">
        <h2 className="font-display text-2xl text-neutral-900 mb-2">No notes yet</h2>
        <p className="text-sm text-neutral-600 max-w-sm mx-auto">Press “New note” to write the first one.</p>
      </div>
    )
  }
  return (
    <div className="text-center py-16 text-neutral-600 text-sm">
      <p>{search ? `No notes match “${search}”.` : 'No notes match these filters.'}</p>
      <button type="button" onClick={onClear} className="mt-2 min-h-[44px] px-4 font-medium underline text-neutral-800">Show all notes</button>
    </div>
  )
}
