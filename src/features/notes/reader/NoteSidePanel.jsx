/**
 * NoteSidePanel — the note's contents beside the reader on computers (2026-12),
 * and SectionList, the list itself, which phones and tablets open from the bar
 * at the top of the note (NoteBar).
 *
 * At ≥1000px every `.lhx` root keeps a 250px left gutter for the learner
 * sidebar, but the reader is mounted OUTSIDE LearnerLayout, so on a note
 * that gutter was an empty strip. This panel fills it: the note's sections
 * (tap to jump), how far the learner has read, and the end quiz.
 * Below 1000px it is not shown at all (`.lhx-note-side` in reader.css).
 *
 * Sections come from the AUTHORED level-2 headings, numbered the same way
 * as the badges in the body (readerCore.planNoteView), so "3" in the panel
 * is "3" on the page in both Learn and Revise. A section the page has not
 * rendered yet — not revealed in Learn, past the free preview, or dropped
 * by this mode — is listed but greyed and cannot be tapped: jumping to it
 * would skip the paced reveal, and there is nothing on the page to jump to.
 */
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { plainInline } from './readerCore'

/** DOM id of section `n`'s heading — ReaderEngine puts it on the <h2>. */
export function noteSectionId(n) {
  return `lhx-sec-${n}`
}

/** Level-2 headings in authored order → `{ number, id, label }`. */
export function noteSections(blocks) {
  const out = []
  let n = 0
  ;(Array.isArray(blocks) ? blocks : []).forEach((b) => {
    if (b && b.type === 'heading' && (b.level ?? 2) === 2) {
      n += 1
      out.push({ number: n, id: noteSectionId(n), label: plainInline(b.text || '').trim() })
    }
  })
  return out
}

/** The note's end quiz, if it has one the learner may open. */
export function noteEndQuiz(blocks, previewLimit = null) {
  const list = Array.isArray(blocks) ? blocks : []
  let step = 0
  let found = null
  list.forEach((b) => {
    if (b && b.type === 'heading' && (b.level ?? 2) === 2) step += 1
    if (b && b.type === 'quiz' && b.quizId) found = { quizId: b.quizId, step }
  })
  if (!found) return null
  // A locked preview stops before the quiz: the lock is the end of the page.
  if (previewLimit != null && found.step > previewLimit) return null
  return found
}

/**
 * The sections of a note, in order. `open` holds the numbers the learner can go
 * to now; the rest are grey. `current` is the one they are reading.
 */
export function SectionList({ sections, open, current = 0, onPick }) {
  return (
    <nav aria-label="Sections">
      <ol className="lhx-note-side-list">
        {sections.map((s) => {
          const active = s.number === current && open.has(s.number)
          const done = open.has(s.number) && s.number < current
          const cls = ['lhx-note-side-item', active && 'is-active', done && 'is-done']
            .filter(Boolean).join(' ')
          return (
            <li key={s.id}>
              <button
                type="button"
                className={cls}
                disabled={!open.has(s.number)}
                aria-current={active ? 'true' : undefined}
                onClick={() => onPick(s.number)}
              >
                <span className="lhx-note-side-num" aria-hidden="true">{done ? '✓' : s.number}</span>
                <span>{s.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export default function NoteSidePanel({
  blocks, sections, open, current = 0, onPick, progress = 0, previewLimit = null,
}) {
  const quiz = useMemo(() => noteEndQuiz(blocks, previewLimit), [blocks, previewLimit])

  if (sections.length < 2 && !quiz) return null
  const pct = Math.round(Math.min(100, Math.max(0, progress)))

  return (
    <aside className="lhx-note-side" aria-label="In this note">
      <div className="lhx-note-side-card">
        <div className="lhx-note-side-label">In this note</div>
        <div className="lhx-note-side-prog">{pct}% read</div>
        <div className="lhx-note-side-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
        {sections.length > 0 && (
          <SectionList sections={sections} open={open} current={current} onPick={onPick} />
        )}
      </div>
      {quiz && (
        <Link to={`/quiz/${quiz.quizId}`} className="lhx-btn lhx-btn-second lhx-btn-block">
          Take the end quiz
        </Link>
      )}
    </aside>
  )
}
