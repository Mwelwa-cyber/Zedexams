/**
 * Drafts — /teacher/drafts
 *
 * One place for a teacher to see every in-progress draft the Universal Draft
 * Manager is holding across all studios (cloud + this device), and to resume or
 * discard any of them. Read-mostly: it reuses the shipped list/delete helpers
 * and changes nothing about how studios save or recover.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import useStudioAvailability from '../../hooks/useStudioAvailability'
import { useNetworkStatus } from '../../hooks/useNetworkStatus'
import { opensStudio, resolveTeacherPlan } from '../../engines/payment-engine/teacherPlans'
import { paywall } from '../../engines/payment-engine/paywall'
import { listDraftsRemote, deleteDraftRemote } from '../../hooks/draft/draftCloudSync'
import { idbListDrafts, idbDeleteDraft } from '../../hooks/draft/draftIdbStore'
import { TOOL_META, getGeneration } from '../../utils/teacherLibraryService'
import { timeAgo } from '../../utils/gamificationService'
import { FileClock } from 'lucide-react'
import StudioPageHeader from '../../shared/components/StudioPageHeader'
import SeoHelmet from '../../shared/components/SeoHelmet'
import ConfirmDialog from '../../shared/components/ConfirmDialog'
import { useToast } from '../../shared/components/Toast'
import {
  mergeDraftLists,
  studioLabel,
  summarizeDraft,
  resumeRoute,
  syncStatus,
  savedCopyIsAsNew,
} from './draftDashboard.js'

// Icons for the studioIds TOOL_META (teacherLibraryService) doesn't carry.
const EXTRA_ICONS = { sba_task: '🧪', sba_tracker: '🧮', sba_planner: '🗂️', settings_timetable: '📅' }
const iconFor = (studioId) => TOOL_META[studioId]?.icon || EXTRA_ICONS[studioId] || '📝'

// A saved copy that has not come back by then is treated as unknown.
const SAVED_COPY_WAIT_MS = 3000

/** The drafts whose library document is not already as new as they are. */
async function withoutSavedOnes(rows) {
  const late = new Promise((resolve) => { setTimeout(() => resolve(null), SAVED_COPY_WAIT_MS) })
  const saved = await Promise.all(rows.map((row) => {
    const id = row.payload?.generationId
    return id ? Promise.race([getGeneration(id).catch(() => null), late]) : null
  }))
  return rows.filter((row, i) => !savedCopyIsAsNew(row.payload, saved[i]?.output))
}

export default function RecoveryCentre() {
  const { currentUser, userProfile } = useAuth()
  // A draft for a studio that is no longer offered is still the teacher's — it
  // is listed, and it can still be discarded. What it loses is "Continue
  // editing", which would bounce off the studio's redirect.
  const { isAvailable, retiredLabel } = useStudioAvailability()
  const navigate = useNavigate()
  const online = useNetworkStatus()
  const toast = useToast()
  const uid = currentUser?.uid

  const [status, setStatus] = useState('loading') // loading | ready | error
  const [rows, setRows] = useState([])
  // Which store could not be read while the other one still gave us drafts.
  const [missing, setMissing] = useState(null) // null | 'cloud' | 'device'
  const [pendingDiscard, setPendingDiscard] = useState(null)
  const [discarding, setDiscarding] = useState(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const load = useCallback(async () => {
    if (!uid) return
    setStatus('loading')
    const [remote, local] = await Promise.all([
      listDraftsRemote({ uid }).catch(() => null),
      idbListDrafts({ uid }).catch(() => null),
    ])
    if (!mountedRef.current) return
    const merged = await withoutSavedOnes(mergeDraftLists(local || [], remote || []))
    if (!mountedRef.current) return
    const failed = !remote ? 'cloud' : !local ? 'device' : null
    setRows(merged)
    setMissing(failed)
    // "No drafts" may only be said when both places were really looked in.
    setStatus(failed && merged.length === 0 ? 'error' : 'ready')
  }, [uid])

  useEffect(() => { load() }, [load])

  const confirmDiscard = useCallback(async () => {
    const row = pendingDiscard
    if (!row) return
    setDiscarding(true)
    try {
      // Not waited for: offline, a Firestore delete is queued and settles only
      // once the device reconnects, which would hold this dialog open.
      Promise.resolve(deleteDraftRemote({ uid, draftId: row.draftId })).catch(() => {})
      await idbDeleteDraft({ studioId: row.studioId, uid, draftId: row.draftId })
      if (mountedRef.current) {
        setRows((list) => list.filter((r) => r.draftId !== row.draftId))
        toast.info('Draft discarded.')
      }
    } catch {
      if (mountedRef.current) toast.error('Could not discard the draft. Please try again.')
    } finally {
      if (mountedRef.current) { setDiscarding(false); setPendingDiscard(null) }
    }
  }, [pendingDiscard, uid, toast])

  return (
    <div className="studio-page">
      <SeoHelmet title="Drafts" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="Drafts"
          title="Your unfinished drafts"
          subtitle="Work you started in a studio and have not finished: lesson plans, schemes, forecasts, records of work, mark schedules, timetables and SBA sheets. Test papers are on the Assessments page. A slide lesson or a new class opens with its own draft."
          icon={FileClock}
        />

        {status === 'loading' && (
          <div className="studio-card p-10 text-center text-sm theme-text-secondary">Loading your drafts…</div>
        )}

        {status === 'error' && (
          <div className="studio-card p-10 text-center text-sm">
            <p className="mb-3">We couldn't load your drafts just now.</p>
            <button type="button" onClick={load} className="studio-btn-ghost">
              Try again
            </button>
          </div>
        )}

        {status === 'ready' && rows.length === 0 && (
          <div className="studio-card p-12 text-center">
            <div className="text-4xl mb-3" aria-hidden="true">📝</div>
            <h2 className="studio-display" style={{ fontSize: 20 }}>No drafts in progress</h2>
            <p className="text-sm max-w-md mx-auto mt-1 theme-text-secondary">
              Work you start in a studio is kept here until it is in your library.
            </p>
          </div>
        )}

        {status === 'ready' && missing && rows.length > 0 && (
          <div className="studio-card p-3 mb-4 flex flex-wrap items-center gap-3 text-sm" role="status">
            <span>
              {missing === 'cloud'
                ? 'We couldn’t load the drafts saved in the cloud. These are the ones on this device.'
                : 'We couldn’t read the drafts on this device. These are the ones saved in the cloud.'}
            </span>
            <button type="button" onClick={load} className="studio-btn-ghost text-xs">Try again</button>
          </div>
        )}

        {status === 'ready' && rows.length > 0 && (
          <div data-puff-place="drafts" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rows.map((row) => {
              const sync = syncStatus(row.source)
              const summary = summarizeDraft(row.studioId, row.payload, row.draftId)
              const resumable = isAvailable(row.studioId)
              const retired = retiredLabel(row.studioId)
              // On the Free plan this studio shows a sample, not the draft.
              // (My Timetable is a Settings page, open to everyone.)
              const locked = resumable && row.studioId !== 'settings_timetable'
                && !opensStudio(row.studioId, userProfile)
              return (
                <div key={row.draftId} className="studio-card p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl shrink-0" aria-hidden="true">{iconFor(row.studioId)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{studioLabel(row.studioId)}</span>
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
                          style={{ borderColor: 'var(--zt-line)' }}
                          title={online ? sync.label : 'Offline — will sync when you reconnect'}
                        >
                          <span aria-hidden="true">{sync.icon}</span>{sync.label}
                        </span>
                      </div>
                      {summary && <p className="text-sm theme-text-secondary">{summary}</p>}
                      <p className="text-xs theme-text-secondary mt-0.5">Last edited {timeAgo(row.savedAt)}</p>
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end items-center">
                    {!resumable && retired && (
                      <span className="mr-auto text-xs theme-text-secondary">{retired}</span>
                    )}
                    {locked && (
                      <span className="mr-auto text-xs theme-text-secondary">This studio needs the Pro or Max plan.</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingDiscard(row)}
                      className="studio-btn-ghost min-h-[44px] text-sm text-rose-700"
                    >
                      Discard
                    </button>
                    {locked && (
                      <button
                        type="button"
                        onClick={() => paywall.show('feature-locked', {
                          feature: studioLabel(row.studioId), tool: row.studioId, plan: resolveTeacherPlan(userProfile),
                        })}
                        className="studio-btn-primary min-h-[44px] text-sm"
                      >
                        See plans
                      </button>
                    )}
                    {resumable && !locked && (
                      <button
                        type="button"
                        onClick={() => navigate(resumeRoute(row.studioId, row.draftId))}
                        className="studio-btn-primary min-h-[44px] text-sm"
                      >
                        Continue editing
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDiscard)}
        title="Discard this draft?"
        message={
          pendingDiscard
            ? `This permanently deletes the unsaved ${studioLabel(pendingDiscard.studioId)} draft from this device and the cloud. Anything already saved to your library is not affected.`
            : ''
        }
        confirmLabel={discarding ? 'Discarding…' : 'Discard draft'}
        onConfirm={confirmDiscard}
        onCancel={() => setPendingDiscard(null)}
      />
    </div>
  )
}
