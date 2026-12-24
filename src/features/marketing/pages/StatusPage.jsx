import { useCallback, useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import LegalLayout from '../components/LegalLayout'
import Button from '../../../shared/components/Button'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { probeConnection } from '../../../utils/connectionProbe'
import {
  STATUS,
  computeStatusView,
  overallHeadline,
  statusLabel,
  statusTone,
} from '../../../utils/systemStatus'

/**
 * Public status page (/status).
 *
 * TRUTHFUL by construction: it renders the server-written `publicStatus/current`
 * document produced hourly by Vigil (functions/agents/publicStatusCore.js) from
 * its REAL health checks — website, database/storage, quiz content, images,
 * the daily quiz, Android billing — with per-component streaks and states
 * (operational / degraded / partial / major outage). The previous version ran
 * three shallow in-browser probes and claimed "all systems operational" whenever
 * they passed, even while backend services were failing; that is gone.
 *
 * Two independent signals so the page never lies:
 *   1. The Vigil status doc (authoritative component health). If it hasn't been
 *      refreshed recently, computeStatusView down-grades it to UNKNOWN rather
 *      than showing a stale "operational". If Firestore itself is down we can't
 *      read the doc → UNKNOWN (never "operational").
 *   2. A lightweight, independent reachability probe (a HEAD on a static
 *      asset) shown separately as "your connection" — a second signal that does
 *      NOT depend on the same Firestore data plane the doc lives in.
 */

const REFRESH_MS = 5 * 60 * 1000

const TONE_DOT = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-400',
  down: 'bg-rose-500',
  unknown: 'bg-slate-400',
}

function StatusDot({ tone }) {
  return <span aria-hidden="true" className={`inline-block w-3 h-3 rounded-full ${TONE_DOT[tone] || TONE_DOT.unknown}`} />
}

function ComponentRow({ label, status, recovering, hint }) {
  const tone = statusTone(status)
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4">
      <div className="min-w-0 flex-1 basis-32">
        <p className="theme-text font-black text-sm">{label}</p>
        {hint ? <p className="theme-text-muted text-xs">{hint}</p> : null}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <StatusDot tone={tone} />
        <span className="theme-text text-xs font-bold">
          {statusLabel(status)}{recovering ? ' (recovering)' : ''}
        </span>
      </div>
    </li>
  )
}

// Plain words for each check, by the monitor's own key. A check added there
// without a row here shows the monitor's label.
const PLAIN = {
  pages: ['Website', 'Opening pages and signing in.'],
  firebase: ['Saving your work', 'Your scores, documents and files.'],
  quizzes: ['Quizzes', 'The questions and answers in our quizzes.'],
  images: ['Pictures', 'Pictures in questions and notes.'],
  dailyQuiz: ["Today's Quiz", 'The five questions for each day.'],
  playBilling: ['Paying in the Android app', 'Checking payments made with Google Play.'],
}

function ageLabel(ageMs) {
  if (ageMs == null) return 'never'
  const min = Math.round(ageMs / 60000)
  if (min < 1) return 'just now'
  if (min === 1) return '1 minute ago'
  if (min < 60) return `${min} minutes ago`
  const hr = Math.round(min / 60)
  return hr === 1 ? '1 hour ago' : `${hr} hours ago`
}

export default function StatusPage() {
  const [view, setView] = useState(null)      // computeStatusView result
  const [connection, setConnection] = useState('checking') // independent CDN probe
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = useCallback(async () => {
    setRefreshing(true)
    // 1) Authoritative status doc (Vigil). A failed read → null → UNKNOWN.
    let docData = null
    let readFailed = false
    try {
      const snap = await getDoc(doc(db, 'publicStatus', 'current'))
      docData = snap.exists() ? snap.data() : null
    } catch (err) {
      console.warn('[status] publicStatus read failed:', err)
      readFailed = true
    }
    setLoadError(readFailed)
    setView(computeStatusView(docData, Date.now()))

    // 2) Independent connectivity probe — does NOT touch Firestore, so it still
    // reports even when the data plane (and the doc read) is down.
    // See utils/connectionProbe.js for why the web and the Android app differ.
    setConnection(await probeConnection())
    setRefreshing(false)
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(t)
  }, [refresh])

  const overall = view ? view.overall : STATUS.UNKNOWN
  const stale = view ? view.stale : true
  const headline = view ? overallHeadline(overall) : 'Checking…'

  return (
    <>
      <SeoHelmet
        title="Is ZedExams working?"
        description="See if ZedExams is working right now: the website, saving your work, quizzes, pictures, Today's Quiz and payments in the Android app."
        path="/status"
      />
      <LegalLayout title={headline}>
        <p className="theme-text-muted text-sm">
          {!view
            ? 'Looking for the latest check…'
            : stale
              ? 'Our last check is too old, so we can’t say how things are now. If something is not working, write to us below.'
              : overall === STATUS.OPERATIONAL
                ? 'ZedExams is working normally.'
                : 'Something is not working as it should. Our team can see it.'}
        </p>

        <ul className="theme-card theme-border rounded-radius-md border divide-y divide-[color:var(--border)] shadow-elev-sm">
          {(view ? view.components : []).map((c) => (
            <ComponentRow
              key={c.key}
              label={PLAIN[c.key]?.[0] || c.label}
              status={c.status}
              recovering={c.recovering}
              hint={PLAIN[c.key]?.[1]}
            />
          ))}
          {/* Independent second signal: not from Firestore. */}
          <ComponentRow
            label="Your internet"
            status={connection === 'ok' ? STATUS.OPERATIONAL : connection === 'down' ? STATUS.MAJOR_OUTAGE : STATUS.UNKNOWN}
            hint="Can your phone or computer reach ZedExams right now?"
          />
        </ul>

        <div className="text-center">
          <p className="theme-text-muted text-xs">
            {view && view.generatedAt
              ? `Last checked ${ageLabel(view.ageMs)}.`
              : loadError
                ? 'We could not load the last check.'
                : 'No check to show yet.'}
          </p>
          <Button type="button" variant="secondary" onClick={refresh} disabled={refreshing} className="mt-3 min-h-[44px]">
            {refreshing ? 'Checking…' : 'Check again'}
          </Button>
          <p className="theme-text-muted text-sm mt-6 leading-relaxed [overflow-wrap:anywhere]">
            Need help? Email <a className="theme-accent-text font-bold underline" href="mailto:support@zedexams.com">support@zedexams.com</a> or WhatsApp <a className="theme-accent-text font-bold underline" href="https://wa.me/260977740465" target="_blank" rel="noopener noreferrer">+260 977 740 465</a>.
          </p>
        </div>
      </LegalLayout>
    </>
  )
}
