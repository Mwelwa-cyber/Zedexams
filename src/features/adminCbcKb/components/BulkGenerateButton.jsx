/**
 * BulkGenerateButton — fires one agent brief per topic in the current
 * KB filter, capped at MAX_BATCH so a runaway click can't exhaust the
 * caller's daily AI quota. Each brief lands in agentJobs as a queued
 * Aria → Cala → Reva chain that the admin reviews in /admin/agents.
 *
 * Surfaces in a subject's header. Hidden when the list is empty, so a
 * careless admin can't fire briefs against zero topics. The button names
 * what it makes (lesson plans), never "bulk generate".
 */

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import ModalFrame from './ModalFrame'

const MAX_BATCH = 20

// Rubric left this list with its studio (retired 2026-08); worksheet is
// filtered at render while its studio is withdrawn. Queueing a brief for a
// document type nothing creates any more just produces content no surface
// reaches.
const TOOLS = [
  { key: 'lesson_plan', label: 'Lesson plans' },
  { key: 'worksheet',   label: 'Worksheets' },
  { key: 'notes',       label: 'Teacher notes' },
  { key: 'flashcards',  label: 'Flashcards' },
]

function firstSubtopicName(subtopics) {
  if (!Array.isArray(subtopics) || subtopics.length === 0) return ''
  const first = subtopics[0]
  if (typeof first === 'string') return first
  if (first && typeof first === 'object') return first.name || ''
  return ''
}

export default function BulkGenerateButton({ topics }) {
  const { currentUser } = useAuth()
  const { isAvailable } = useStudioAvailability()
  const tools = TOOLS.filter((t) => isAvailable(t.key))
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [tool, setTool] = useState('lesson_plan')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })

  const eligible = Array.isArray(topics) ?
    topics.filter((t) => t && t.grade && t.subject && t.topic) : []
  const count = Math.min(eligible.length, MAX_BATCH)
  const toolLabel = (tools.find((t) => t.key === tool) || TOOLS[0]).label

  function openDialog() {
    setFailed(false)
    setProgress({ done: 0, total: count })
    setOpen(true)
  }

  async function handleRun() {
    if (!currentUser?.uid || count === 0) return
    setBusy(true)
    setFailed(false)
    let firstJobId = null
    // After a stop, go on from the one that failed: the earlier ones are
    // already asked for, and asking twice makes two of each.
    for (let i = progress.done; i < count; i++) {
      const t = eligible[i]
      try {
        const subtopic = firstSubtopicName(t.subtopics)
        const ref = await addDoc(collection(db, 'agentJobs'), {
          agentId: 'aria',
          department: 'content',
          status: 'queued',
          input: {
            tool,
            grade: t.grade,
            subject: t.subject,
            topic: t.topic,
            ...(subtopic ? { subtopic } : {}),
            term: Number.isInteger(t.term) ? t.term : 1,
            ...(tool === 'lesson_plan' ? { duration: 40 } : {}),
            brief: `Bulk-generate for verified KB entry: ${t.grade} ${t.subject} — ${t.topic}.`,
          },
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          origin: 'cbcKbAdmin.bulk',
        })
        if (!firstJobId) firstJobId = ref.id
        setProgress({ done: i + 1, total: count })
      } catch (e) {
        console.error('bulk draft stopped', e)
        setFailed(true)
        setBusy(false)
        return
      }
    }
    setBusy(false)
    setOpen(false)
    navigate(firstJobId ? `/admin/agents/jobs/${firstJobId}` : '/admin/agents/jobs')
  }

  if (eligible.length === 0 || tools.length === 0) return null

  return (
    <>
      <button type="button" onClick={openDialog} className="ss-tab-btn">
        Draft {count} lesson plan{count === 1 ? '' : 's'}
      </button>

      {open && (
        <ModalFrame
          label="Draft lesson plans"
          small
          busy={busy}
          onClose={() => setOpen(false)}
          leaveTitle="Leave now?"
          leaveMessage="Not every topic has been asked for yet. The rest are not made if you leave."
        >
          {(close) => (
            <>
              <div className="ss-modal-head"><h2>Draft {count} {toolLabel.toLowerCase()}</h2></div>
              <div className="ss-modal-body">
                <p>
                  The AI writes one for each of {count === eligible.length ? 'the' : 'the first'} {count} topic{count === 1 ? '' : 's'} on
                  this page. Teachers see nothing until you approve each one.
                </p>
                {tools.length > 1 && (
                  <div className="ss-field">
                    <label htmlFor="bulk-tool">What to write</label>
                    <select id="bulk-tool" value={tool} onChange={(e) => setTool(e.target.value)} disabled={busy || progress.done > 0}>
                      {tools.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                    </select>
                  </div>
                )}
                {busy && <p role="status">Asked for {progress.done} of {count}…</p>}
                {failed && (
                  <p role="alert" className="ss-modal-bad">
                    It stopped after {progress.done} of {count}. Check your internet, then go on with the rest.
                  </p>
                )}
              </div>
              <div className="ss-modal-foot">
                <button type="button" onClick={close} disabled={busy} className="ss-btn-ghost">Cancel</button>
                <button type="button" onClick={handleRun} disabled={busy} className="ss-btn-primary">
                  {busy ? 'Asking…' : failed ? 'Go on with the rest' : `Draft ${count}`}
                </button>
              </div>
            </>
          )}
        </ModalFrame>
      )}
    </>
  )
}
