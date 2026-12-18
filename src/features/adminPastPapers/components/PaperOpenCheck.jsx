/**
 * "Check papers and quizzes" — a button on /admin/papers that goes through
 * every published paper and its quiz and lists the ones a learner could not
 * open, with the reason.
 *
 * It runs only when pressed (nothing is scheduled) and it only reads: it never
 * publishes, re-saves, repairs or deletes anything. Each row links to the
 * Studio, where a person makes the fix.
 *
 * Rules: lib/paperOpenCheckCore.js. Reads: services/paperOpenCheckService.js.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { checkPapersOpen } from '../services/paperOpenCheckService'
import {
  SEVERITY,
  formatCheckedAt,
  publishedPapersOnly,
  summarisePaperOpenCheck,
} from '../lib/paperOpenCheckCore.js'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function ResultGroup({ heading, note, results, severities, tone }) {
  if (results.length === 0) return null
  return (
    <section className="mt-4" aria-label={heading}>
      <h3 className={`text-sm font-black ${tone}`}>{heading}</h3>
      {note && <p className="theme-text-muted text-xs mt-0.5">{note}</p>}
      <ul className="mt-2 divide-y theme-border border-2 theme-border rounded-xl">
        {results.map((r) => (
          <li key={r.paperId} className="px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-start gap-3">
            <div className="flex-1 min-w-0">
              <p className="theme-text font-black text-sm">{r.title}</p>
              <ul className="mt-1 space-y-1">
                {r.findings
                  .filter((f) => severities.includes(f.severity))
                  .map((f) => (
                    <li key={`${f.code}:${f.reason}`} className="theme-text-muted text-xs">
                      <span className="font-black theme-text">{f.about === 'paper' ? 'Paper' : 'Quiz'}:</span>{' '}
                      {f.reason}
                    </li>
                  ))}
              </ul>
            </div>
            <Link
              to={`/admin/papers/${r.paperId}/edit`}
              className="shrink-0 rounded-full border-2 theme-border theme-text px-3 py-1 text-xs font-black hover:opacity-80"
            >
              Open in Studio
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * @param {object} props
 * @param {Array<object>} props.papers  the admin list already loaded by the page
 * @param {boolean} [props.disabled]    true while that list is still loading
 */
export default function PaperOpenCheck({ papers, disabled = false }) {
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(null)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')

  const publishedCount = publishedPapersOnly(papers).length

  async function run() {
    if (running) return
    setRunning(true)
    setError('')
    setProgress({ done: 0, total: publishedCount })
    try {
      const results = await checkPapersOpen(papers, setProgress)
      setReport({ summary: summarisePaperOpenCheck(results), at: new Date() })
    } catch {
      setError('The check could not finish. Nothing was changed. Try again in a moment.')
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  const summary = report?.summary

  return (
    <div className="theme-card border-2 theme-border rounded-2xl px-4 py-3" data-testid="paper-open-check">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="theme-text font-black text-sm">Do the papers and quizzes open?</p>
          <p className="theme-text-muted text-xs mt-0.5">
            Goes through every published paper and its quiz and lists any a learner could not open.
            It only looks. It changes nothing.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={disabled || running || publishedCount === 0}
          className="rounded-full border-2 theme-border theme-text px-3 py-2 text-xs font-black hover:opacity-80 disabled:opacity-50"
        >
          {running ? 'Checking…' : report ? 'Check again' : 'Check papers and quizzes'}
        </button>
      </div>

      {running && progress && (
        <p className="theme-text-muted text-xs mt-3" role="status">
          Checking {progress.done} of {progress.total}
        </p>
      )}

      {error && (
        <p className="text-xs font-bold mt-3 text-red-700" role="alert">{error}</p>
      )}

      {!running && summary && (
        <div className="mt-3" role="status">
          <p className="theme-text text-sm font-black">
            {summary.failing.length === 0
              ? `${plural(summary.checked, 'published paper', 'published papers')} checked at ${formatCheckedAt(report.at)}. Nothing found that would stop a learner.`
              : `${summary.failing.length} of ${plural(summary.checked, 'published paper', 'published papers')} will not open properly. Checked at ${formatCheckedAt(report.at)}.`}
          </p>
          {summary.quizPending > 0 && (
            <p className="theme-text-muted text-xs mt-1">
              {plural(summary.quizPending, 'paper has', 'papers have')} no quiz yet and
              {' '}show “Quiz coming soon”. That is expected, so they are not listed.
            </p>
          )}

          <ResultGroup
            heading={`Will not open (${summary.failing.length})`}
            results={summary.failing}
            severities={[SEVERITY.FAIL, SEVERITY.UNKNOWN, SEVERITY.WARN]}
            tone="text-red-700"
          />
          <ResultGroup
            heading={`Could not be checked (${summary.unsure.length})`}
            note="Nothing wrong was found, but part of the check could not be read. Try again, or open the paper yourself."
            results={summary.unsure}
            severities={[SEVERITY.UNKNOWN, SEVERITY.WARN]}
            tone="text-amber-700"
          />
          <ResultGroup
            heading={`Opens now, worth fixing (${summary.warnings.length})`}
            note="These open today. Each has something that could break it or mislead a learner later."
            results={summary.warnings}
            severities={[SEVERITY.WARN]}
            tone="theme-text"
          />
        </div>
      )}
    </div>
  )
}
