/**
 * TopicTaggingPage — /admin/topic-tagging, Library › Topic tagging (2026-12).
 *
 * Tags a whole subject's past-paper questions with the topics of the NOTES,
 * so Take a quiz, Study a topic and the topic quizzes can use them. Mahenga's
 * rule: the quiz topics are the notes' topics, and a Grade 7 paper also tests
 * Grade 4 to 6 work, so the list holds the notes of the paper's grade and
 * every lower primary grade that has notes (the server reads them itself).
 *
 * The AI only suggests (suggestQuestionTopics, notes-only mode). Every
 * suggestion starts UNTICKED; nothing is written until the admin ticks and
 * presses Save, and then only `topic` on each ticked question — the field
 * the Quiz Editor writes. A question no note topic fits stays untagged,
 * listed under "No matching note yet". The topic quizzes pick the new tags
 * up when the admin presses Rebuild, or at the nightly rebuild.
 *
 * Suggestions and ticks are kept on this device until they are saved or thrown
 * away, so leaving the page (or a run that stops half way) loses nothing.
 *
 * Rules: lib/topicTaggingCore.js. Firebase: services/topicTaggingService.js.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage'
import { toPlainText } from '../../../editor/richPlainText.js'
import { SUBJECTS } from '../../../config/curriculum'
import {
  subjectsFor, gradesFor, papersFor, paperLabel, questionRows, taggedCount, buildBatches,
  batchPayload, suggestionsByKey, groupResults, toggleGroup, groupTickState, savePlan, progressLine,
  CALL_GAP_MS, waitBeforeNext, tagDraftKey, packTagDraft, unpackTagDraft,
} from '../lib/topicTaggingCore'
import {
  loadPaperIndex, loadPaperQuestions, suggestTopics, saveTopics, rebuildTopicQuizzes,
} from '../services/topicTaggingService'
import '../topicTagging.css'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

function subjectName(slug) {
  const hit = SUBJECTS.find((s) => s.id === slug || s.canonicalId === slug)
  if (hit) return hit.label
  return String(slug || '').split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}

function TickBox({ state, onChange, label }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some' }, [state])
  return (
    <input
      ref={ref}
      type="checkbox"
      className="ttg-tick"
      checked={state === 'all'}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
    />
  )
}

export default function TopicTaggingPage({ services, callGapMs = CALL_GAP_MS } = {}) {
  const api = useMemo(() => ({
    loadPaperIndex, loadPaperQuestions, suggestTopics, saveTopics, rebuildTopicQuizzes, ...(services || {}),
  }), [services])

  const [index, setIndex] = useState(null)
  const [indexError, setIndexError] = useState('')
  // In the address, so coming back opens the same subject.
  const [params, setParams] = useSearchParams()
  const grade = params.get('grade') || '7'
  const subject = params.get('subject') || ''
  const choose = (nextGrade, nextSubject) => setParams(
    { grade: nextGrade, ...(nextSubject ? { subject: nextSubject } : {}) }, { replace: true },
  )
  const [rowsByPaper, setRowsByPaper] = useState({})
  const [loadingPapers, setLoadingPapers] = useState(false)
  const [replaceExisting, setReplaceExisting] = useState(false)

  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, stopped: false })
  const [asked, setAsked] = useState([])
  const [suggestions, setSuggestions] = useState({})
  const [noteTopics, setNoteTopics] = useState([])
  const [ticked, setTicked] = useState(() => new Set())
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(null)
  const [saving, setSaving] = useState(false)
  const [rebuild, setRebuild] = useState({ state: 'idle', text: '' })
  const [keptFrom, setKeptFrom] = useState(0)
  const [askThrow, setAskThrow] = useState(false)
  const stopRef = useRef(false)
  // Leaving the page ends the run: no more paid questions for a closed page.
  useEffect(() => () => { stopRef.current = true }, [])

  useEffect(() => {
    let live = true
    api.loadPaperIndex()
      .then((papers) => { if (live) setIndex(Array.isArray(papers) ? papers : []) })
      .catch(() => { if (live) setIndexError('The list of past papers could not be read. Reload the page to try again.') })
    return () => { live = false }
  }, [api])

  const grades = useMemo(() => gradesFor(index || []), [index])
  const subjects = useMemo(() => subjectsFor(index || [], grade), [index, grade])
  const papers = useMemo(() => (subject ? papersFor(index || [], grade, subject) : []), [index, grade, subject])

  // Choosing a subject (or grade) starts over: questions, suggestions, ticks.
  const reset = useCallback(() => {
    setAsked([]); setSuggestions({}); setNoteTopics([]); setTicked(new Set())
    setProgress({ done: 0, total: 0, stopped: false }); setError(''); setSaved(null); setKeptFrom(0)
    setRebuild({ state: 'idle', text: '' })
  }, [])

  useEffect(() => {
    reset()
    setRowsByPaper({})
    if (!papers.length) return undefined
    let live = true
    setLoadingPapers(true)
    Promise.all(papers.map(async (p) => [p.id, questionRows(p, await api.loadPaperQuestions(p.quizId), toPlainText)]))
      .then((pairs) => {
        if (!live) return
        setRowsByPaper(Object.fromEntries(pairs))
        const kept = unpackTagDraft(readJson(tagDraftKey(grade, subject)), pairs.flatMap(([, rows]) => rows))
        if (!kept) return
        setAsked(kept.asked); setSuggestions(kept.suggestions); setNoteTopics(kept.noteTopics)
        setTicked(kept.ticked); setReplaceExisting(kept.replaceExisting); setKeptFrom(kept.at)
      })
      .catch(() => { if (live) setError('The papers’ questions could not be read. Check your connection and reload the page.') })
      .finally(() => { if (live) setLoadingPapers(false) })
    return () => { live = false }
  }, [papers, grade, subject, api, reset])

  const allRows = useMemo(() => papers.flatMap((p) => rowsByPaper[p.id] || []), [papers, rowsByPaper])
  // Only the questions not asked yet: a stopped run carries on where it was.
  const batches = useMemo(() => {
    const done = new Set(asked.map((r) => r.key))
    return buildBatches(allRows.filter((r) => !done.has(r.key)), { replaceExisting })
  }, [allRows, asked, replaceExisting])
  const toSend = batches.reduce((n, b) => n + b.length, 0)
  const { groups, unmatched } = useMemo(() => groupResults(asked, suggestions, noteTopics), [asked, suggestions, noteTopics])
  const plan = useMemo(() => savePlan(allRows, ticked, suggestions, { replaceExisting }), [allRows, ticked, suggestions, replaceExisting])

  useEffect(() => {
    if (!asked.length || !allRows.length) return
    const draft = packTagDraft({ rows: allRows, asked, suggestions, noteTopics, ticked, replaceExisting })
    if (draft) writeJson(tagDraftKey(grade, subject), draft)
    else removeKey(tagDraftKey(grade, subject))
  }, [allRows, asked, suggestions, noteTopics, ticked, replaceExisting, grade, subject])

  const throwAway = () => {
    removeKey(tagDraftKey(grade, subject))
    reset()
    setAskThrow(false)
  }

  const run = async () => {
    setError(''); setSaved(null); setKeptFrom(0)
    stopRef.current = false
    setRunning(true)
    const total = toSend
    let done = 0
    setProgress({ done, total, stopped: false })
    let lastStart
    try {
      for (const batch of batches) {
        // The callable allows six calls a minute; wait out the gap, still stoppable.
        let wait = waitBeforeNext(lastStart, Date.now(), callGapMs)
        while (wait > 0 && !stopRef.current) {
          await new Promise((r) => setTimeout(r, Math.min(wait, 250)))
          wait = waitBeforeNext(lastStart, Date.now(), callGapMs)
        }
        if (stopRef.current) { setProgress({ done, total, stopped: true }); break }
        lastStart = Date.now()
        const res = await api.suggestTopics({ grade, subject, questions: batchPayload(batch) })
        const got = suggestionsByKey(batch, res?.suggestions)
        if (Array.isArray(res?.noteTopics) && res.noteTopics.length) setNoteTopics(res.noteTopics)
        setSuggestions((prev) => ({ ...prev, ...got }))
        setAsked((prev) => [...prev, ...batch])
        done += batch.length
        setProgress({ done, total, stopped: false })
      }
    } catch (err) {
      setError(serverMessage(err) || 'The topic suggestions stopped. Press Suggest topics to try again.')
      setProgress((p) => ({ ...p, stopped: true }))
    } finally {
      setRunning(false)
    }
  }

  const save = async () => {
    if (!plan.length) return
    setSaving(true); setError('')
    try {
      const written = await api.saveTopics(plan)
      setSaved(written)
      // What was written is now the question's topic; reflect it so a second
      // Save cannot write the same topic again.
      const byKey = new Map(plan.map((r) => [`${r.quizId}/${r.questionId}`, r.topic]))
      setRowsByPaper((prev) => Object.fromEntries(Object.entries(prev).map(([pid, rows]) => [
        pid, rows.map((r) => (byKey.has(r.key) ? { ...r, currentTopic: byKey.get(r.key) } : r)),
      ])))
      setTicked(new Set())
    } catch (err) {
      setError(serverMessage(err) || 'The topics could not be saved. Nothing after the failure was written.')
    } finally {
      setSaving(false)
    }
  }

  const doRebuild = async () => {
    setRebuild({ state: 'running', text: 'Rebuilding the topic quizzes…' })
    try {
      const out = await api.rebuildTopicQuizzes()
      const topics = Number(out?.topics) || 0
      setRebuild({ state: 'done', text: `Rebuilt. ${topics} topic${topics === 1 ? '' : 's'} now have a topic quiz.` })
    } catch (err) {
      setRebuild({ state: 'error', text: serverMessage(err) || 'The rebuild did not finish. Try again in a minute.' })
    }
  }

  const tagged = taggedCount(allRows)

  return (
    <div className="ttg">
      <h1 className="ttg-h1">Topic tagging</h1>
      <p className="ttg-sub">
        Tag a subject’s past-paper questions with the topics of the notes. The AI suggests; nothing is saved until you tick and press Save.
        Questions on work the notes don’t cover yet stay untagged.
      </p>

      {indexError && <p className="ttg-card ttg-error" role="alert">{indexError}</p>}
      {!index && !indexError && <p className="ttg-card">Loading the past papers…</p>}

      {index && (
        <div className="ttg-card ttg-pick">
          <label className="ttg-field">
            <span>Grade</span>
            <select value={grade} onChange={(e) => choose(e.target.value, '')} disabled={running}>
              {(grades.length ? grades : ['7']).map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </label>
          <label className="ttg-field">
            <span>Subject</span>
            <select value={subject} onChange={(e) => choose(grade, e.target.value)} disabled={running}>
              <option value="">Choose a subject</option>
              {subjects.map((s) => (
                <option key={s.slug} value={s.slug}>{subjectName(s.slug)} ({s.papers} paper{s.papers === 1 ? '' : 's'})</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {subject && (
        <section className="ttg-card" aria-labelledby="ttg-papers">
          <h2 id="ttg-papers" className="ttg-h2">{subjectName(subject)} papers</h2>
          {loadingPapers ? (
            <p className="ttg-muted">Reading the questions…</p>
          ) : (
            <>
              <ul className="ttg-papers">
                {papers.map((p) => {
                  const rows = rowsByPaper[p.id] || []
                  return (
                    <li key={p.id}>
                      <span className="ttg-paper">{paperLabel(p)}</span>
                      <span className="ttg-muted">{rows.length} questions · {taggedCount(rows)} with a topic</span>
                    </li>
                  )
                })}
              </ul>
              <p className="ttg-muted">{allRows.length} questions in all · {tagged} already have a topic.</p>
              <label className="ttg-check">
                <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} disabled={running} />
                <span>Replace existing topics too</span>
              </label>
              <div className="ttg-actions">
                {running ? (
                  <button type="button" className="ttg-btn" onClick={() => { stopRef.current = true }}>Stop</button>
                ) : (
                  <button type="button" className="ttg-btn ttg-btn-primary" onClick={run} disabled={!toSend}>
                    Suggest topics for {toSend}{asked.length > 0 ? ' more' : ''} question{toSend === 1 ? '' : 's'}
                  </button>
                )}
              </div>
              <p className="ttg-muted" role="status">{progressLine(progress)}</p>
            </>
          )}
        </section>
      )}

      {error && <p className="ttg-card ttg-error" role="alert">{error}</p>}

      {(groups.length > 0 || unmatched.length > 0) && (
        <section aria-labelledby="ttg-results">
          <h2 id="ttg-results" className="ttg-h2">Suggested topics</h2>
          <p className="ttg-muted">Tick the questions whose topic is right. Nothing is ticked until you tick it.</p>
          <p className="ttg-muted" role="status">
            {keptFrom > 0
              ? 'These are the suggestions from your last visit, with your ticks.'
              : 'Your suggestions and ticks are kept on this device until you save them or throw them away.'}
          </p>

          {groups.map((g) => {
            const state = groupTickState(ticked, g)
            return (
              <div key={g.topic} className="ttg-card ttg-group">
                <div className="ttg-group-head">
                  <TickBox state={state} label={`Tick all ${g.rows.length} for ${g.topic}`} onChange={(on) => setTicked((t) => toggleGroup(t, g, on))} />
                  <span className="ttg-topic">{g.topic}</span>
                  {g.grade && <span className="ttg-pill">Grade {g.grade} notes</span>}
                  <span className="ttg-muted">{g.rows.length} question{g.rows.length === 1 ? '' : 's'}</span>
                </div>
                <ul className="ttg-rows">
                  {g.rows.map((r) => (
                    <li key={r.key}>
                      <label className="ttg-row">
                        <input
                          type="checkbox"
                          checked={ticked.has(r.key)}
                          onChange={(e) => setTicked((t) => {
                            const next = new Set(t)
                            if (e.target.checked) next.add(r.key)
                            else next.delete(r.key)
                            return next
                          })}
                        />
                        <span className="ttg-row-text">
                          <span className="ttg-row-where">{r.paper} · Q{r.number}</span>
                          {r.text.slice(0, 180)}
                          {r.currentTopic && <span className="ttg-row-now"> Now: {r.currentTopic}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}

          {unmatched.length > 0 && (
            <div className="ttg-card ttg-group">
              <div className="ttg-group-head">
                <span className="ttg-topic">No matching note yet</span>
                <span className="ttg-muted">{unmatched.length} question{unmatched.length === 1 ? '' : 's'}</span>
              </div>
              <p className="ttg-muted">These stay untagged. They can get a topic once a note covers them (for example Grade 5 or Grade 6 notes).</p>
              <ul className="ttg-rows">
                {unmatched.map((r) => (
                  <li key={r.key} className="ttg-row ttg-row-plain">
                    <span className="ttg-row-text"><span className="ttg-row-where">{r.paper} · Q{r.number}</span>{r.text.slice(0, 180)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="ttg-card ttg-save">
            <button type="button" className="ttg-btn ttg-btn-primary" onClick={save} disabled={!plan.length || saving || running}>
              {saving ? 'Saving…' : `Save ${plan.length} ticked topic${plan.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" className="ttg-btn" aria-label="Throw suggestions away" onClick={() => setAskThrow(true)} disabled={saving || running}>
              Throw away
            </button>
            {saved != null && (
              <p className="ttg-done" role="status">
                Saved {saved} topic{saved === 1 ? '' : 's'}. Learners see them after the topic quizzes are rebuilt.
              </p>
            )}
            {saved != null && (
              <div className="ttg-actions">
                <button type="button" className="ttg-btn" onClick={doRebuild} disabled={rebuild.state === 'running'}>
                  Rebuild topic quizzes
                </button>
                {rebuild.text && <span className={rebuild.state === 'error' ? 'ttg-error-text' : 'ttg-muted'} role="status">{rebuild.text}</span>}
              </div>
            )}
          </div>
        </section>
      )}
      <ConfirmDialog
        open={askThrow}
        title="Throw these suggestions away?"
        message="The suggested topics and your ticks for this subject go. Topics you have already saved stay. Asking again uses more of today’s AI allowance."
        confirmLabel="Throw away"
        onConfirm={throwAway}
        onCancel={() => setAskThrow(false)}
      />
    </div>
  )
}
