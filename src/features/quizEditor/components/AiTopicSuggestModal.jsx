/**
 * AiTopicSuggestModal — "✨ Suggest topics" for the selected questions.
 *
 * The AI suggests a topic for each selected question, preferring topics that
 * are already in use for the grade and subject. Every row starts UNTICKED:
 * staff read each suggestion, edit it if needed, and tick the ones that are
 * right. Only ticked rows are written, through the same per-field change path
 * as typing in the Topic box, so the usual save applies. Nothing is written
 * until "Use ticked topics" is pressed.
 *
 * Props
 *   items      — [{ id, number, preview, question }] for the selected questions
 *   allQuestions — every question in the quiz (for the topics already used)
 *   subject, grade
 *   onApply    — function([{ id, topic }])
 *   onClose
 *   suggest    — optional override of the server call (tests)
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { getRichPlainText } from '../../../editor/RichContent.jsx'
import { aiSuggestQuestionTopics } from '../../../utils/aiAssistant'
import {
  acceptedChanges,
  buildReviewRows,
  buildSuggestBatches,
  knownTopicsFrom,
} from '../lib/topicSuggest.js'
import { serverMessage } from '../../../shared/utils/serverMessage.js'
import { useStudioDialog } from '../../../shared/hooks/useStudioDialog.js'

export default function AiTopicSuggestModal({
  items,
  allQuestions = [],
  subject = '',
  grade = '',
  onApply,
  onClose,
  suggest = aiSuggestQuestionTopics,
}) {
  const [phase, setPhase] = useState('loading') // loading | review | error
  const [error, setError] = useState('')
  const [rows, setRows] = useState([])
  const panelRef = useRef(null)
  useStudioDialog(panelRef, { open: true, onEscape: onClose })

  const knownTopics = useMemo(() => knownTopicsFrom(allQuestions), [allQuestions])
  const itemsWithPreview = useMemo(() => (Array.isArray(items) ? items : []).map(item => ({
    ...item,
    preview: item.preview || String(getRichPlainText(item.question?.text) || '').slice(0, 160),
  })), [items])

  useEffect(() => {
    let cancelled = false
    async function run() {
      const batches = buildSuggestBatches(items, { toPlainText: getRichPlainText })
      if (!batches.length) {
        setError('The selected questions have no text to tag yet.')
        setPhase('error')
        return
      }
      try {
        const all = []
        for (const questions of batches) {
          const part = await suggest({ subject, grade, questions, knownTopics })
          if (cancelled) return
          all.push(...part)
        }
        setRows(buildReviewRows(itemsWithPreview, all))
        setPhase('review')
      } catch (err) {
        if (cancelled) return
        setError(serverMessage(err) || 'Topic suggestions are unavailable right now.')
        setPhase('error')
      }
    }
    run()
    return () => { cancelled = true }
  // Runs once per opening; the selection can't change while this is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changes = acceptedChanges(rows)

  function updateRow(id, patch) {
    setRows(current => current.map(r => (r.id === id ? { ...r, ...patch } : r)))
  }

  function apply() {
    if (!changes.length) return
    onApply(changes)
  }

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Suggested topics"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="theme-card theme-text w-full max-w-2xl space-y-4 rounded-2xl border-2 theme-border p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black">✨ Suggested topics</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="theme-text-muted text-sm font-bold hover:opacity-70">✕</button>
        </div>

        {phase === 'loading' && (
          <p className="text-sm theme-text-muted" role="status">Reading {items.length} question{items.length === 1 ? '' : 's'}…</p>
        )}

        {phase === 'error' && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-800" role="alert">{error}</p>
        )}

        {phase === 'review' && (
          <>
            <p className="theme-bg-subtle rounded-lg px-3 py-2 text-xs theme-text-muted">
              The AI only suggests. Tick each topic that is right, or fix it first. Unticked questions keep the topic they have.
            </p>
            <ul className="max-h-[55vh] space-y-2 overflow-y-auto">
              {rows.map(row => (
                <li key={row.id} className="rounded-xl border theme-border p-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={row.ticked}
                      disabled={!row.suggested.trim() || row.same}
                      onChange={(e) => updateRow(row.id, { ticked: e.target.checked })}
                      aria-label={`Use this topic for question ${row.number}`}
                      className="mt-1 h-4 w-4"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs theme-text-muted">
                        <span className="font-black theme-text">Q{row.number}</span>{' '}
                        <span className="line-clamp-2">{row.preview}</span>
                      </p>
                      {row.same ? (
                        <p className="text-xs font-bold text-emerald-800">Already tagged “{row.current}”, which matches the suggestion.</p>
                      ) : row.suggested ? (
                        <>
                          <input
                            value={row.suggested}
                            onChange={(e) => updateRow(row.id, { suggested: e.target.value })}
                            maxLength={200}
                            aria-label={`Suggested topic for question ${row.number}`}
                            className="w-full rounded-lg border-2 theme-border px-2 py-1 text-sm font-bold"
                          />
                          <p className="text-[11px] theme-text-muted">
                            {row.known ? 'Already used as a topic for this grade and subject.' : 'A new topic.'}
                            {row.current ? ` Now tagged “${row.current}”.` : ' No topic yet.'}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs theme-text-muted">No suggestion for this question.</p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border-2 theme-border px-3 py-1.5 text-xs font-black">
            {phase === 'review' ? 'Cancel' : 'Close'}
          </button>
          {phase === 'review' && (
            <button
              type="button"
              onClick={apply}
              disabled={!changes.length}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Use {changes.length} ticked topic{changes.length === 1 ? '' : 's'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
