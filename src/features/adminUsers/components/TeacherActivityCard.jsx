import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../../shared/components/Card'
import { relativeTime, formatDateTime } from '../../../shared/utils/loginSessionCore'
import { TOOL_META as LIBRARY_TOOL_META } from '../../../utils/teacherLibraryService'
import { TOOL_META as ADMIN_TOOL_META } from '../../../utils/adminGenerationsService'
import { loadTeacherActivity } from '../services/teacherActivity'
import { summarizeTeacherActivity } from '../lib/teacherActivityCore'

function toolLabel(tool) {
  const known = LIBRARY_TOOL_META[tool]?.label || ADMIN_TOOL_META[tool]?.label
  if (known) return known
  if (!tool) return 'Document'
  const words = String(tool).replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const VERDICT_TEXT = {
  active: 'Using ZedExams',
  signed_in: 'Signed in, nothing made yet',
  none: 'No activity on record yet',
}

function Stat({ label, value, hint }) {
  return (
    <div>
      <dt className="text-xs theme-text-muted">{label}</dt>
      <dd className="font-black theme-text text-lg leading-tight">{value}</dd>
      {hint && <dd className="text-xs theme-text-muted">{hint}</dd>}
    </div>
  )
}

/**
 * Admin view of what a teacher has done since signing up: what they made in
 * the studios, when they signed in, and whether they use the class register.
 * Read-only.
 */
export default function TeacherActivityCard({ uid }) {
  const [state, setState] = useState({ status: 'loading', data: null })

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', data: null })
    loadTeacherActivity(uid)
      .then((data) => { if (!cancelled) setState({ status: 'ready', data }) })
      .catch(() => { if (!cancelled) setState({ status: 'error', data: null }) })
    return () => { cancelled = true }
  }, [uid])

  const summary = useMemo(
    () => (state.data ? summarizeTeacherActivity(state.data, { toolLabel }) : null),
    [state.data],
  )

  if (state.status === 'loading') {
    return (
      <Card variant="flat" size="md">
        <h3 className="font-black theme-text">Activity</h3>
        <p className="text-sm theme-text-muted mt-2">Loading activity…</p>
      </Card>
    )
  }
  if (state.status === 'error' || !summary) {
    return (
      <Card variant="flat" size="md">
        <h3 className="font-black theme-text">Activity</h3>
        <p className="text-sm text-red-600 mt-2">Could not load this teacher's activity.</p>
      </Card>
    )
  }

  const { made, signIns, register, verdict } = summary
  const failed = new Set(state.data.errors || [])
  const unavailable = 'Could not load'

  return (
    <Card variant="flat" size="md" className="!p-0 overflow-hidden" data-testid="teacher-activity">
      <div className="px-5 py-3 border-b theme-border flex items-center justify-between gap-3">
        <h3 className="font-black theme-text">Activity</h3>
        <span className="text-xs font-bold theme-text-muted" data-testid="teacher-activity-verdict">
          {VERDICT_TEXT[verdict]}
        </span>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 px-5 py-4">
        <Stat
          label="Made in the studios"
          value={failed.has('generations') ? unavailable : made.total}
          hint={made.lastAt ? `Last ${relativeTime(made.lastAt)}` : null}
        />
        <Stat
          label="Last signed in"
          value={failed.has('sessions') ? unavailable : (signIns.lastSignInAt ? relativeTime(signIns.lastSignInAt) : 'Not recorded')}
          hint={signIns.count ? `${signIns.count} sign-in${signIns.count === 1 ? '' : 's'} recorded` : null}
        />
        <Stat
          label="Class register"
          value={failed.has('registers') ? unavailable : (register.classes ? `${register.classes} class${register.classes === 1 ? '' : 'es'}` : 'Not used')}
          hint={register.classes
            ? `${register.daysMarked ?? '?'} day${register.daysMarked === 1 ? '' : 's'} marked${register.lastMarkedDate ? `, last ${register.lastMarkedDate}` : ''}`
            : null}
        />
      </dl>

      {made.byTool.length > 0 && (
        <div className="px-5 pb-3 flex flex-wrap gap-2">
          {made.byTool.map((t) => (
            <span key={t.tool} className="px-2 py-0.5 rounded-full text-xs font-bold theme-bg-subtle theme-text border theme-border">
              {t.label} × {t.count}
            </span>
          ))}
        </div>
      )}

      {made.recent.length > 0 && (
        <div className="border-t theme-border">
          {made.recent.map((r) => (
            <Link
              key={r.id}
              to={`/admin/generations/${r.id}`}
              className="border-b theme-border last:border-b-0 px-5 py-2.5 flex items-center justify-between gap-3 hover:theme-bg-subtle"
            >
              <div className="min-w-0">
                <p className="font-bold theme-text truncate text-sm">{r.label}</p>
                <p className="text-xs theme-text-muted truncate">
                  {[r.subject, r.grade, r.topic].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <span className="text-xs theme-text-muted whitespace-nowrap">{formatDateTime(r.at)}</span>
            </Link>
          ))}
        </div>
      )}

      {register.list.length > 0 && (
        <div className="border-t theme-border px-5 py-3 space-y-1">
          {register.list.map((c) => (
            <p key={c.id} className="text-xs theme-text-muted">
              <span className="font-bold theme-text">{c.className}</span>
              {` · ${c.learnerCount} learner${c.learnerCount === 1 ? '' : 's'}`}
              {c.daysMarked != null && ` · ${c.daysMarked} day${c.daysMarked === 1 ? '' : 's'} marked`}
            </p>
          ))}
        </div>
      )}

      <p className="px-5 py-2 text-[11px] theme-text-muted border-t theme-border">
        Sign-ins are recorded when the teacher opens the teacher area. Downloads and page views are not recorded.
      </p>
    </Card>
  )
}
