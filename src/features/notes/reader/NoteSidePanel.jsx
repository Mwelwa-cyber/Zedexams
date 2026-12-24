/**
 * NoteSidePanel — the note's contents beside the reader on tablets and
 * computers (2026-12).
 *
 * At ≥1000px every `.lhx` root keeps a 250px left gutter for the learner
 * sidebar, but the reader is mounted OUTSIDE LearnerLayout, so on a note
 * that gutter was an empty strip. This panel fills it: the note's sections
 * (tap to jump), how far the learner has read, and the end quiz.
 * Below 1000px it is not shown at all (`.lhx-note-side` in reader.css), so
 * phones are unchanged.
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
import { useActiveSection } from '../hooks/useActiveSection'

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

export function jumpTo(id) {
  const el = typeof document !== 'undefined' ? document.getElementById(id) : null
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

export default function NoteSidePanel({ blocks, renderedEntries = [], progress = 0, previewLimit = null }) {
  const sections = useMemo(() => noteSections(blocks), [blocks])
  const quiz = useMemo(() => noteEndQuiz(blocks, previewLimit), [blocks, previewLimit])

  // Which section headings are actually on the page right now.
  const renderedKey = renderedEntries
    .filter((e) => e.sectionNumber != null)
    .map((e) => e.sectionNumber)
    .join(',')
  const rendered = useMemo(
    () => new Set(renderedKey ? renderedKey.split(',').map(Number) : []),
    [renderedKey],
  )
  const toc = useMemo(
    () => sections.filter((s) => rendered.has(s.number)).map((s) => ({ key: s.id, id: s.id })),
    [sections, rendered],
  )
  const activeKey = useActiveSection(toc)
  const activeNumber = sections.find((s) => s.id === activeKey)?.number ?? 0

  if (sections.length < 2 && !quiz) return null
  const pct = Math.round(Math.min(100, Math.max(0, progress)))

  return (
    <aside className="lhx-note-side" aria-label="In this note">
      <div className="lhx-note-side-card">
        <div className="lhx-note-side-label">In this note</div>
        <div className="lhx-note-side-prog">{pct}% read</div>
        <div className="lhx-note-side-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
        {sections.length > 0 && (
          <nav aria-label="Sections">
            <ol className="lhx-note-side-list">
              {sections.map((s) => {
                const open = rendered.has(s.number)
                const active = s.id === activeKey
                const done = open && !active && s.number < activeNumber
                const cls = ['lhx-note-side-item', active && 'is-active', done && 'is-done']
                  .filter(Boolean).join(' ')
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={cls}
                      disabled={!open}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => jumpTo(s.id)}
                    >
                      <span className="lhx-note-side-num" aria-hidden="true">{done ? '✓' : s.number}</span>
                      <span>{s.label}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>
        )}
      </div>
      {quiz && (
        <Link to={`/quiz/${quiz.quizId}`} className="lhx-btn lhx-btn-primary lhx-btn-block lhx-note-side-quiz">
          📝 Take the end quiz
        </Link>
      )}
    </aside>
  )
}
