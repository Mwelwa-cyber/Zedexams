// src/features/notes/components/NoteCard.jsx
//
// Single admin card in the notes list: a link to the editor. `from` is the
// list's own address, so the editor's "All notes" comes back to it.

import { Link } from 'react-router-dom'
import { FileText, FileType, Layout } from '../../../shared/components/icons'
import { NOTE_FORMAT } from '../../../config/curriculum'
import { StatusPill } from './NoteEditorNotices'
import { formatDate } from '../lib/format'

const SUBJECT_STYLES = {
  'Mathematics':         { bg: '#EFF6FF', fg: '#1E40AF', border: '#BFDBFE' },
  'Integrated Science':  { bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' },
  'Social Studies':      { bg: '#FFFBEB', fg: '#92400E', border: '#FDE68A' },
  'English':             { bg: '#FFF1F2', fg: '#9F1239', border: '#FECDD3' },
  'Technology Studies':  { bg: '#F5F3FF', fg: '#5B21B6', border: '#DDD6FE' },
  'Home Economics':      { bg: '#FDF2F8', fg: '#9D174D', border: '#FBCFE8' },
  'Expressive Art':      { bg: '#FCF7F3', fg: '#83372C', border: '#EFD1BC' },
}

const subjectStyle = (subject) =>
  SUBJECT_STYLES[subject] || { bg: '#F5F5F5', fg: '#404040', border: '#E5E5E5' }

const KIND = {
  [NOTE_FORMAT.FILE]:   { icon: FileType, label: 'File' },
  [NOTE_FORMAT.STUDY]:  { icon: FileText, label: 'Study note' },
  [NOTE_FORMAT.VISUAL]: { icon: Layout,   label: 'Picture slides' },
}

export function NoteCard({ note, maker, waiting, from }) {
  const s = subjectStyle(note.subject)
  const isLegacySlides = note.noteFormat === NOTE_FORMAT.SLIDES
    || (!note.noteFormat && Array.isArray(note.slides) && note.slides.length > 0)
  const { icon: KindIcon, label } = isLegacySlides
    ? { icon: Layout, label: `Old slide lesson · ${note.slides?.length || 0} slides` }
    : KIND[note.noteFormat] || { icon: FileText, label: 'Rich text' }

  return (
    <Link
      to={`/admin/lessons/${note.id}/edit`}
      state={{ from }}
      className="flex flex-col min-w-0 bg-white rounded-xl border border-neutral-200 p-4 hover:border-neutral-400 transition hover:shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-2">
        <span
          className="inline-flex items-center text-xs font-medium rounded-full border px-2 py-0.5"
          style={{ backgroundColor: s.bg, color: s.fg, borderColor: s.border }}
        >
          {note.subject || 'No subject'}
        </span>
        <span className="inline-flex items-center text-xs font-medium text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-full">
          Grade {note.grade || '?'}
        </span>
        <StatusPill status={note.status} />
        {waiting && (
          <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
            Your changes are waiting
          </span>
        )}
      </div>

      <h2 className="font-display text-xl leading-tight tracking-tight text-neutral-900 break-words">
        {note.title || 'Untitled'}
      </h2>
      {note.excerpt && <p className="text-sm text-neutral-600 line-clamp-2 mt-1">{note.excerpt}</p>}

      <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-neutral-600">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <KindIcon size={12} className="shrink-0" /> {label}{maker ? <span className="truncate"> · by {maker}</span> : null}
        </span>
        <span>Changed {formatDate(note.updatedAt)}</span>
      </div>
    </Link>
  )
}
