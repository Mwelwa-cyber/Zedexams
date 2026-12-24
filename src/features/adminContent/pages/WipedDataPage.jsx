/**
 * WipedDataPage — /admin/wiped-data, Library › Wiped data check.
 *
 * Until 23 December 2026 (later in an Android app that has not been updated),
 * saving one field of a quiz or class emptied its
 * other fields. This lists the ones that were hit. The check only reads; the
 * one repair, Fix the totals, counts the real questions or learners. It has
 * no "open the quiz" link on purpose: saving a wiped quiz in the editor
 * replaces the proof of what was lost.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCSV } from '../../../utils/csvExport'
import { checkWipedData, fixWipedTotals, wipedDataOwners } from '../services/wipedDataService'
import '../topicTagging.css'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

const KINDS = [
  { id: 'quizzes', title: 'Quizzes', one: 'quiz' },
  { id: 'classes', title: 'Classes', one: 'class' },
]
const SHOWN = 100
/** The most the server fixes in one call. */
const FIX_AT_ONCE = 20

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

const dateWords = (day) => {
  const d = new Date(`${day}T12:00:00`)
  return Number.isNaN(d.getTime()) ? 'unknown' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function KindResult({ kind, state, owners, fixing, onFix }) {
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
  const look = rows.filter((r) => r.result !== 'hidden').length
  return (
    <section className="ttg-card">
      {heading}
      <p className="ttg-done" role="status">
        {count(checked, `${one} was`, `${title.toLowerCase()} were`)} checked. {look ? `${count(look, 'needs', 'need')} a look.` : unread ? 'None of the others look wiped.' : 'None look wiped.'}
      </p>
      {unread > 0 && (
        <p className="ttg-error" role="alert">{count(unread, `${one} could`, `${title.toLowerCase()} could`)} not be read, so this result is not complete. Run the check again.</p>
      )}
      {state.note && <p className={state.note.bad ? 'ttg-error' : 'ttg-done'} role={state.note.bad ? 'alert' : 'status'}>{state.note.text}</p>}
      {Object.entries(levels).map(([level, label]) => {
        const hits = rows.filter((r) => r.result === level)
        if (!hits.length) return null
        return (
          <div key={level} className="ttg-group">
            <div className="ttg-group-head"><span className="ttg-topic">{label}</span><span className="ttg-pill">{hits.length}</span></div>
            {level === 'counts' && (
              <div className="ttg-actions">
                <button type="button" className="ttg-btn ttg-btn-primary" onClick={() => onFix(kind, hits)} disabled={fixing}>
                  {fixing ? 'Fixing…' : 'Fix the totals'}
                </button>
                <span className="ttg-muted">Counts the real {kind.id === 'quizzes' ? 'questions and marks' : 'learners'} again. Nothing else is changed.</span>
              </div>
            )}
            <ul className="ttg-rows">
              {hits.slice(0, SHOWN).map((r) => (
                <li key={r.id} className="ttg-row ttg-row-plain">
                  <span className="ttg-row-text">
                    <strong>{r.name || 'No name'}</strong>{r.grade ? ` · Grade ${r.grade}` : ''}
                    <span className="ttg-row-where">Last changed {dateWords(r.lastWritten)}</span>
                    {r.whatWasLost}
                    {r.owner && (
                      <Link to={`/admin/users/${r.owner}`} className="flex min-h-[44px] items-center font-bold underline underline-offset-2">
                        {kind.id === 'classes' ? 'Teacher' : 'Made by'}: {owners[r.owner] || 'open their page'}
                      </Link>
                    )}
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
  const [fixing, setFixing] = useState(false)
  const [owners, setOwners] = useState({})
  const running = Object.values(results).some((r) => r.running)
  const incomplete = KINDS.some((k) => results[k.id]?.error || results[k.id]?.data?.unread)
  const rows = KINDS.flatMap((k) => results[k.id]?.data?.rows || [])

  const run = async () => {
    setResults(Object.fromEntries(KINDS.map((k) => [k.id, { running: true }])))
    await Promise.all(KINDS.map(async (k) => {
      let state
      try {
        const data = await checkWipedData(k.id)
        state = { data }
        wipedDataOwners(data.rows).then((found) => setOwners((prev) => ({ ...prev, ...found }))).catch(() => {})
      } catch (err) {
        state = { error: serverMessage(err) || 'Try again.' }
      }
      setResults((prev) => ({ ...prev, [k.id]: state }))
    }))
  }

  const fixTotals = async (kind, hits) => {
    setFixing(true)
    const fixed = new Set()
    let left = 0
    let failed = 0
    for (let i = 0; i < hits.length; i += FIX_AT_ONCE) {
      const ids = hits.slice(i, i + FIX_AT_ONCE).map((r) => r.id)
      try {
        const res = await fixWipedTotals(kind.id, ids)
        res.fixed.forEach((id) => fixed.add(id))
        left += res.left.length
        failed += res.failed.length
      } catch {
        failed += ids.length
      }
    }
    const text = [
      fixed.size ? `${count(fixed.size, `${kind.one} now has`, `${kind.title.toLowerCase()} now have`)} the right totals.` : '',
      left ? `${left} left alone, because something changed since the check. Check again.` : '',
      failed ? `${failed} could not be confirmed. Check again to see which still need it.` : '',
    ].filter(Boolean).join(' ')
    setResults((prev) => {
      const { data } = prev[kind.id]
      return { ...prev, [kind.id]: { data: { ...data, rows: data.rows.filter((r) => !fixed.has(r.id)) }, note: { text, bad: failed > 0 } } }
    })
    setFixing(false)
  }

  return (
    <div className="ttg">
      <h1 className="ttg-h1">Wiped data check</h1>
      <p className="ttg-sub">
        An old bug could empty the other details of a quiz or class when one thing was changed. This lists the ones
        that show signs of it. Checking changes nothing.
      </p>
      <p className="ttg-sub">
        The website was fixed on 23 December 2026. An Android app that has not been updated since can still do it, so check
        again after the new app is out.
      </p>
      <p className="ttg-card">
        <strong>Don’t edit and save a listed quiz or class.</strong> Saving can remove what is needed to put it back.
        Pressing Fix the totals is safe.
      </p>
      <p className="ttg-muted">
        It can miss some: a quiz that was edited after it was wiped, or an empty class that lost only some of its details.
      </p>
      <div className="ttg-actions">
        <button type="button" className="ttg-btn ttg-btn-primary" onClick={run} disabled={running || fixing}>
          {running ? 'Checking…' : Object.keys(results).length ? 'Check again' : 'Check now'}
        </button>
        {rows.length > 0 && !running && !fixing && (
          <button type="button" className="ttg-btn" onClick={() => downloadCSV(incomplete ? 'wiped-data-INCOMPLETE.csv' : 'wiped-data.csv', rows)}>
            {incomplete ? 'Download the incomplete list' : 'Download the list'}
          </button>
        )}
      </div>
      {KINDS.map((k) => <KindResult key={k.id} kind={k} state={results[k.id]} owners={owners} fixing={fixing} onFix={fixTotals} />)}
    </div>
  )
}
