import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useDesk from '../hooks/useDesk'
import { NOTE_GROUPS, noteAfter } from '../lib/teacher/phonicsNotes'
import Desk from './Desk'

const toTop = () => document.querySelector('.zph-desk')?.scrollTo?.(0, 0)

/** All the notes, group by group. */
export function NoteList() {
  const { guidePath, notePath } = useDesk()
  return (
    <Desk back="How to teach reading" backTo={guidePath()} title="Phonics notes" about="Short notes for a teacher who has never studied phonics. Tap one to read it.">
      <div className="zph-notes">
        {NOTE_GROUPS.map(({ name, notes }) => (
          <section key={name} className="zph-desk-card">
            <h2>{name}</h2>
            <ul>{notes.map(({ id, title }) => <li key={id}><Link to={notePath(id)}>{title}</Link></li>)}</ul>
          </section>
        ))}
      </div>
    </Desk>
  )
}

const Table = ({ rows: [head, ...rows] }) => (
  <table className="zph-note-table">
    <thead><tr>{head.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row[0]}>{row.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
  </table>
)

/** One note: what it is, examples, how to teach it and the mistake to avoid. */
export function Note({ note }) {
  const navigate = useNavigate()
  const { notePath, notesPath } = useDesk()
  useEffect(toTop, [note])
  const { title, is, examples, points, table, steps, more, mistake } = note
  const extra = more && <p>{more}</p>
  // A table is the examples of a rule, or, in the order of teaching, the note itself.
  const rows = table && <Table rows={table} />
  return (
    <Desk back="All the notes" onBack={() => navigate(notesPath())}>
      <header className="zph-desk-top"><div><h1>{title}</h1></div></header>
      <div className="zph-card-facts">
        <section className={table && !steps ? 'is-wide' : ''}><h2>What it is</h2><p>{is}</p>{!steps && <>{rows}{extra}</>}</section>
        {(examples || points || (table && steps)) && (
          <section>
            <h2>Examples</h2>
            {examples && <p>{examples}</p>}
            {points?.map(([name, text]) => <p key={name}><strong>{name}.</strong> {text}</p>)}
            {steps && rows}
          </section>
        )}
        {steps && (
          <section>
            <h2>How to teach it</h2>
            {steps.map((step, i) => <div key={step} className="zph-guide-step"><span aria-hidden="true">{i + 1}</span><p>{step}</p></div>)}
            {extra}
          </section>
        )}
        <section><h2>Common mistake</h2><p>{mistake}</p></section>
      </div>
      <button type="button" className="zph-desk-go is-main" onClick={() => navigate(notePath(noteAfter(note).id), { replace: true })}>Next: {noteAfter(note).title}</button>
    </Desk>
  )
}
