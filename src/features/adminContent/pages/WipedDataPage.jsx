/**
 * WipedDataPage — /admin/wiped-data, Library › Wiped data check.
 *
 * Until 23 December 2026 (later in an Android app that has not been updated),
 * saving one field of a quiz or class emptied its
 * other fields. This lists the ones that were hit. It only reads, and it has
 * no "open the quiz" link on purpose: saving a wiped quiz in the editor
 * replaces the proof of what was lost.
 */
import { useState } from 'react'
import { downloadCSV } from '../../../utils/csvExport'
import { checkWipedData } from '../services/wipedDataService'
import '../topicTagging.css'

const KINDS = [
  { id: 'quizzes', title: 'Quizzes', one: 'quiz' },
  { id: 'classes', title: 'Classes', one: 'class' },
]
const SHOWN = 100

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

function KindResult({ kind, state }) {
  const { title, one } = kind
  if (!state) return null
  const heading = <h2 className="ttg-h2">{title}</h2>
  if (state.running) {
    return <section className="ttg-card">{heading}<p role="status">Checking every {one}. This can take a few minutes. Keep this page open.</p></section>
  }
  if (state.error) {
    return (
      <section className="ttg-card">
        {heading}
        <p className="ttg-error" role="alert">The check did not finish, so nothing is known about the {title.toLowerCase()}. {state.error}</p>
      </section>
    )
  }
  const { checked, rows, unread, levels } = state.data
  return (
    <section className="ttg-card">
      {heading}
      <p className="ttg-done" role="status">
        {count(checked, `${one} was`, `${title.toLowerCase()} were`)} checked. {rows.length ? `${count(rows.length, 'needs', 'need')} a look.` : unread ? 'None of the others look wiped.' : 'None look wiped.'}
      </p>
      {unread > 0 && (
        <p className="ttg-error" role="alert">{count(unread, `${one} could`, `${title.toLowerCase()} could`)} not be read, so this result is not complete. Run the check again.</p>
      )}
      {Object.entries(levels).map(([level, label]) => {
        const hits = rows.filter((r) => r.result === level)
        if (!hits.length) return null
        return (
          <div key={level} className="ttg-group">
            <div className="ttg-group-head"><span className="ttg-topic">{label}</span><span className="ttg-pill">{hits.length}</span></div>
            <ul className="ttg-rows">
              {hits.slice(0, SHOWN).map((r) => (
                <li key={r.id} className="ttg-row ttg-row-plain">
                  <span className="ttg-row-text">
                    <strong>{r.name || 'No name'}</strong>{r.grade ? ` · Grade ${r.grade}` : ''}
                    <span className="ttg-row-where">Last changed {r.lastWritten || 'unknown'} · {r.id}</span>
                    {r.whatWasLost}
                  </span>
                </li>
              ))}
            </ul>
            {hits.length > SHOWN && <p className="ttg-muted">And {hits.length - SHOWN} more. Download the list to see them all.</p>}
          </div>
        )
      })}
    </section>
  )
}

export default function WipedDataPage() {
  const [results, setResults] = useState({})
  const running = Object.values(results).some((r) => r.running)
  const incomplete = KINDS.some((k) => results[k.id]?.error || results[k.id]?.data?.unread)
  const rows = KINDS.flatMap((k) => results[k.id]?.data?.rows || [])

  const run = async () => {
    setResults(Object.fromEntries(KINDS.map((k) => [k.id, { running: true }])))
    await Promise.all(KINDS.map(async (k) => {
      let state
      try {
        state = { data: await checkWipedData(k.id) }
      } catch (err) {
        state = { error: err?.message || 'Try again.' }
      }
      setResults((prev) => ({ ...prev, [k.id]: state }))
    }))
  }

  return (
    <div className="ttg">
      <h1 className="ttg-h1">Wiped data check</h1>
      <p className="ttg-sub">
        An old bug could empty the other details of a quiz or class when one thing was changed. This lists the ones
        that show signs of it. It changes nothing.
      </p>
      <p className="ttg-sub">
        The website was fixed on 23 December 2026. An Android app that has not been updated since can still do it, so check
        again after the new app is out.
      </p>
      <p className="ttg-card">
        <strong>Don’t edit and save a listed quiz or class.</strong> Saving can remove what is needed to put it back.
      </p>
      <p className="ttg-muted">
        It can miss some: a quiz that was edited after it was wiped, or an empty class that lost only some of its details.
      </p>
      <div className="ttg-actions">
        <button type="button" className="ttg-btn ttg-btn-primary" onClick={run} disabled={running}>
          {running ? 'Checking…' : Object.keys(results).length ? 'Check again' : 'Check now'}
        </button>
        {rows.length > 0 && !running && (
          <button type="button" className="ttg-btn" onClick={() => downloadCSV(incomplete ? 'wiped-data-INCOMPLETE.csv' : 'wiped-data.csv', rows)}>
            {incomplete ? 'Download the incomplete list' : 'Download the list'}
          </button>
        )}
      </div>
      {KINDS.map((k) => <KindResult key={k.id} kind={k} state={results[k.id]} />)}
    </div>
  )
}
