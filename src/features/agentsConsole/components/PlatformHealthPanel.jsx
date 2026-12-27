/**
 * PlatformHealthPanel — admin diagnostics for the AI agent pipeline.
 *
 * Under "Technical details" on AI agents. Shows whether the AI answers, the
 * syllabus topic count and the recent jobs, with two actions: Set up (writes
 * the missing agentControl docs) and Run a test job (a real brief). A missing
 * agentControl doc means "on", so it is a quiet set-up line and not a fault.
 *
 * The AI test is a paid message, so opening the page asks for the last answer
 * (the server keeps it for an hour) and only Refresh asks for a new one.
 */

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const functions = getFunctions(app, 'us-central1')
const getPlatformHealthCallable = httpsCallable(functions, 'getPlatformHealth', { timeout: 30_000 })
const initializeAgentPipelineCallable = httpsCallable(functions, 'initializeAgentPipeline', { timeout: 30_000 })
const runSampleAgentJobCallable = httpsCallable(functions, 'runSampleAgentJob', { timeout: 30_000 })
const importBuiltInCbcTopicsCallable = httpsCallable(functions, 'importBuiltInCbcTopics', { timeout: 60_000 })

const AGENT_LABELS = {
  aria: 'Aria',
  cala: 'Cala',
  reva: 'Reva',
  pubo: 'Pubo',
  quill: 'Quill',
  vex: 'Vex',
}

const STATUS_WORDS = {
  queued: 'not started', running: 'working', awaiting_approval: 'waiting for you',
  approved: 'approved', rejected: 'rejected', done: 'done', failed: 'failed',
}

function StatusDot({ ok, busy, unknown }) {
  if (busy) {
    return <span className="inline-block h-2 w-2 rounded-full bg-slate-400 text-slate-400 animate-live-dot" aria-hidden />
  }
  if (unknown) {
    return <span className="inline-block h-2 w-2 rounded-full bg-slate-500" aria-hidden />
  }
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-rose-400'}`}
      aria-hidden
    />
  )
}

function Row({ label, ok, value, hint, busy, unknown }) {
  return (
    <div className="flex items-center justify-between gap-3 min-w-0 rounded-lg border border-slate-700/50 bg-slate-800/30 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <StatusDot ok={ok} busy={busy} unknown={unknown} />
        <div className="min-w-0">
          <p className="truncate text-xs font-black text-slate-100">{label}</p>
          {hint && <p className="break-words text-xs text-slate-400">{hint}</p>}
        </div>
      </div>
      {value !== undefined && (
        <span className={`shrink-0 text-right text-xs font-bold ${unknown ? 'text-slate-400' : ok ? 'text-emerald-300' : 'text-rose-300'}`}>
          {value}
        </span>
      )}
    </div>
  )
}

export default function PlatformHealthPanel() {
  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [initBusy, setInitBusy] = useState(false)
  const [sampleBusy, setSampleBusy] = useState(false)
  const [seedBusy, setSeedBusy] = useState(false)
  const [actionMsg, setActionMsg] = useState(null)
  const [sampleJobId, setSampleJobId] = useState(null)

  const refresh = useCallback(async (fresh = false) => {
    setLoading(true)
    setError(null)
    try {
      const res = await getPlatformHealthCallable(fresh ? { fresh: true } : {})
      setHealth(res.data || null)
    } catch (e) {
      console.error('platform health failed', e)
      setError('Could not check. Look at your connection and press Refresh.')
      // Drop any earlier snapshot — keeping it would leave the panel
      // showing a stale "Ready" next to the error message.
      setHealth(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  async function handleInitialize() {
    setInitBusy(true)
    setActionMsg(null)
    try {
      const res = await initializeAgentPipelineCallable({})
      const created = res?.data?.created || []
      setActionMsg(
        created.length
          ? `Set up: ${created.map((id) => AGENT_LABELS[id] || id).join(', ')}.`
          : 'Everything was already set up.',
      )
      await refresh()
    } catch (e) {
      setActionMsg('Set-up did not finish. Check your connection and try again.')
    } finally {
      setInitBusy(false)
    }
  }

  async function handleSeedTopics() {
    setSeedBusy(true)
    setActionMsg(null)
    try {
      const res = await importBuiltInCbcTopicsCallable({})
      const written = res?.data?.written ?? 0
      const total = res?.data?.totalInCode ?? 0
      setActionMsg(`Added ${written} of ${total} built-in syllabus topics.`)
      await refresh()
    } catch (e) {
      setActionMsg('The topics were not added. Check your connection and try again.')
    } finally {
      setSeedBusy(false)
    }
  }

  async function handleRunSample() {
    setSampleBusy(true)
    setActionMsg(null)
    setSampleJobId(null)
    try {
      const res = await runSampleAgentJobCallable({})
      const jobId = res?.data?.jobId
      setSampleJobId(jobId)
      setActionMsg('Test job started (Grade 6 English, Reading Comprehension).')
    } catch (e) {
      setActionMsg('The test job did not start. Check your connection and try again.')
    } finally {
      setSampleBusy(false)
    }
  }

  const anthropic = health?.anthropic
  const backup = health?.backup
  const agentControl = health?.agentControl || {}
  const missingControl = health?.missingAgentControlDocs || []
  const kb = health?.kb
  const recent = health?.recentJobs

  // The snapshot call itself failed (auth error, network, timeout). Without a
  // snapshot, every signal is UNKNOWN, never a red failure.
  const snapshotUnavailable = !loading && !health

  const overallReady =
    !!anthropic?.ok &&
    (kb?.totalTopics || 0) > 0

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-sm font-black text-slate-100">Can the agents work?</p>
          <p className="text-xs text-slate-400 mt-0.5">
            {health?.anthropic?.checkedAt ? `AI last tested ${new Date(health.anthropic.checkedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Refresh tests it again.` : 'Can the agents work right now?'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {loading && !health ? null : snapshotUnavailable ? (
            <span className="rounded-full bg-slate-500/15 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-slate-300 ring-1 ring-slate-500/30">
              Not known
            </span>
          ) : overallReady ? (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 text-emerald-400 animate-live-dot" />
              Ready
            </span>
          ) : (
            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-rose-300 ring-1 ring-rose-500/30">
              Needs attention
            </span>
          )}
          <button
            type="button"
            onClick={() => refresh(true)}
            disabled={loading}
            className="rounded-lg border border-slate-700 min-h-[40px] bg-slate-800 px-3 text-xs font-black text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? 'Checking…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* No key at all needs a person with server access; anything else is most
          likely the AI service being busy. The server's own words stay in the title. */}
      {health && anthropic && !anthropic.ok && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200" title={anthropic.error || undefined}>
          <p className="font-black text-rose-100">{anthropic.keyMissing ? 'The AI key is not set' : 'The AI did not answer'}</p>
          <p className="mt-1 text-rose-200/90">
            {anthropic.keyMissing
              ? 'No agent can write until it is set on the server. This needs a technical fix.'
              : backup?.ok
                ? 'The backup account answers, so most tools keep working. Check the main account at platform.claude.com.'
                : 'It is most likely busy for a moment. Press Refresh in a few minutes. If it stays like this, ask for technical help.'}
          </p>
        </div>
      )}

      {/* Diagnostic rows */}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <Row
          label="The AI"
          ok={!!anthropic?.ok}
          busy={loading && !health}
          unknown={snapshotUnavailable}
          value={snapshotUnavailable ? '—' : loading && !health ? '' : anthropic?.ok ? 'Answers' : 'No answer'}
          hint={snapshotUnavailable
            ? 'Could not check'
            : anthropic?.ok
              ? 'Ready to write'
              : 'The agents cannot write until it answers'}
        />
        {backup && (
          <Row
            label="Backup AI account"
            ok={!!backup.ok}
            unknown={!backup.set}
            value={!backup.set ? 'Not set' : backup.ok ? 'Answers' : 'No answer'}
            hint={!backup.set
              ? 'No key saved, or it cannot be read yet'
              : backup.ok
                ? 'Takes over if the main account cannot pay or its key fails'
                : 'Check its key and credit at platform.claude.com'}
          />
        )}
        <Row
          label="Syllabus topics"
          ok={(kb?.totalTopics || 0) > 0}
          busy={loading && !health}
          unknown={snapshotUnavailable}
          value={kb ? `${kb.totalTopics} topics` : '—'}
          hint={
            snapshotUnavailable
              ? 'Could not check'
              : kb
                ? 'Used to check every draft'
                : 'Loading…'
          }
        />
        <Row
          label="Newest 50 jobs"
          ok={(recent?.total || 0) > 0}
          busy={loading && !health}
          unknown={snapshotUnavailable}
          value={recent ? `${recent.total} jobs` : '—'}
          hint={
            snapshotUnavailable
              ? 'Could not check'
              : recent && Object.keys(recent.byStatus || {}).length
                ? Object.entries(recent.byStatus)
                    .map(([s, n]) => `${n} ${STATUS_WORDS[s] || 'other'}`)
                    .join(' · ')
                : 'No jobs yet'
          }
        />
      </div>

      {/* Per-agent control snapshot */}
      {Object.keys(agentControl).length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-black uppercase tracking-wider text-slate-400">
            Agents
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(agentControl).map(([id, state]) => (
              <span
                key={id}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black ${
                  state.exists === null
                    ? 'bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30'
                    : state.paused
                      ? 'bg-yellow-500/15 text-yellow-300 ring-1 ring-yellow-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                }`}
              >
                {AGENT_LABELS[id] || id}
                <span className="text-xs opacity-80">
                  {state.exists === null ? 'not known' : state.paused ? 'paused' : 'on'}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {missingControl.length > 0 && (
          <button
            type="button"
            onClick={handleInitialize}
            disabled={initBusy}
            className="min-h-[44px] rounded-xl border border-slate-600 px-4 text-sm font-black text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            {initBusy ? 'Setting up…' : `Set up ${missingControl.length} agent${missingControl.length === 1 ? '' : 's'}`}
          </button>
        )}
        {!snapshotUnavailable && (kb?.totalTopics || 0) === 0 && (
          <button
            type="button"
            onClick={handleSeedTopics}
            disabled={seedBusy}
            className="rounded-xl bg-violet-600 min-h-[44px] px-4 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50"
                      >
            {seedBusy ? 'Adding…' : 'Add the 90 built-in topics'}
          </button>
        )}
        <button
          type="button"
          onClick={handleRunSample}
          disabled={sampleBusy || !anthropic?.ok}
          className="rounded-xl bg-sky-600 min-h-[44px] px-4 text-sm font-black text-white hover:bg-sky-700 disabled:opacity-50"
        >
          {sampleBusy ? 'Starting…' : 'Run a test job'}
        </button>
        {sampleJobId && (
          <Link
            to={`/admin/agents/jobs/${sampleJobId}`}
            className="text-xs font-black text-sky-300 hover:text-sky-200 no-underline"
          >
            Open the test job
          </Link>
        )}
      </div>

      {actionMsg && (
        <p className="mt-2 text-xs text-slate-300">{actionMsg}</p>
      )}

      <p className="mt-3 text-xs text-slate-400">
        {missingControl.length > 0 && 'An agent that is not set up still works. Setting it up only lets you pause it. '}
        A test job writes a Grade 6 English lesson plan and leaves it for you to approve.
      </p>
    </section>
  )
}
