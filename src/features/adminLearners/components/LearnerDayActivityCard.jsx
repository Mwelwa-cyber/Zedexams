import { useMemo, useState } from 'react'
import Card from '../../../shared/components/Card'
import {
  KIND, groupByDay, summarizeDays, dayLabel, timeLabel,
} from '../lib/learnerDayActivityCore'

export const DAYS_PER_PAGE = 14

const KIND_META = {
  [KIND.TEST]:  { icon: '📝', label: 'Test' },
  [KIND.DAILY]: { icon: '☀️', label: 'Daily Quiz' },
  [KIND.GAME]:  { icon: '🎮', label: 'Game' },
  [KIND.NOTE]:  { icon: '📖', label: 'Note' },
}

const NOTE_STEP = { started: 'Opened for the first time', opened: 'Opened', finished: 'Finished' }

function pctTone(p) {
  if (p == null) return 'theme-text-muted'
  if (p >= 70) return 'text-green-700'
  if (p >= 50) return 'text-yellow-700'
  return 'text-red-600'
}

function duration(s) {
  if (s == null || s <= 0) return null
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

/** The one line under an event's title: what came of it. */
function outcome(e) {
  switch (e.kind) {
    case KIND.TEST: {
      const parts = [
        e.subject,
        e.mode === 'exam' ? 'Exam mode' : 'Practice',
        duration(e.timeSpent),
      ].filter(Boolean)
      return parts.join(' · ')
    }
    case KIND.DAILY:
      return e.finished
        ? `${e.correct ?? 0}/${e.total ?? 0} correct${e.points != null ? ` · ${e.points} points` : ''}`
        : `Started, not finished${e.answered != null ? ` (${e.answered}/${e.total ?? 0} answered)` : ''}`
    case KIND.GAME:
      return [
        e.subject,
        e.score != null ? `Score ${e.score}` : null,
        e.accuracy != null ? `${Math.round(e.accuracy)}% accuracy` : null,
        duration(e.timeSpent),
      ].filter(Boolean).join(' · ')
    case KIND.NOTE:
      return [
        e.subject,
        NOTE_STEP[e.step],
        e.step !== 'finished' && e.percent != null ? `${Math.round(e.percent)}% read so far` : null,
      ].filter(Boolean).join(' · ')
    default:
      return ''
  }
}

function DaySummary({ counts, testAverage }) {
  const bits = []
  if (counts.tests) bits.push(`${plural(counts.tests, 'test')}${testAverage != null ? `, avg ${testAverage}%` : ''}`)
  if (counts.daily) bits.push('Daily Quiz')
  if (counts.games) bits.push(plural(counts.games, 'game'))
  if (counts.notes) bits.push(plural(counts.notes, 'note'))
  return <span className="text-xs theme-text-muted">{bits.join(' · ')}</span>
}

function Stat({ label, value }) {
  return (
    <div>
      <dt className="text-xs theme-text-muted">{label}</dt>
      <dd className="font-black theme-text text-lg leading-tight">{value}</dd>
    </div>
  )
}

/**
 * Admin view of what one learner did, day by day: tests and past papers,
 * the Daily Quiz, games and notes, each under the Lusaka day it happened.
 * Read-only, and built only from records the app already keeps — see
 * ../lib/learnerDayActivityCore.js.
 *
 * `sources` holds the page's already-loaded rows. Each is `null` while
 * loading, `{ error: true }` when it failed, or `{ rows }`. `now` is for tests.
 */
export default function LearnerDayActivityCard({ sources, now: nowProp }) {
  const [shown, setShown] = useState(DAYS_PER_PAGE)
  // Fixed for the card's life so the memo below does not rerun every render.
  const [now] = useState(() => nowProp || new Date())
  const { results, daily, games, notes } = sources || {}
  const all = [results, daily, games, notes]
  const loading = all.some((s) => s == null)
  const failed = [
    ['tests', results], ['Daily Quiz', daily], ['games', games], ['notes', notes],
  ].filter(([, s]) => s?.error).map(([name]) => name)

  const days = useMemo(() => groupByDay({
    results: results?.rows,
    daily: daily?.rows,
    games: games?.rows,
    notes: notes?.rows,
  }), [results, daily, games, notes])
  const summary = useMemo(() => summarizeDays(days, now), [days, now])

  return (
    <Card variant="flat" size="md" className="!p-0 overflow-hidden" data-testid="learner-day-activity">
      <div className="px-5 py-3 border-b theme-border flex items-center justify-between gap-3">
        <h3 className="font-black theme-text">Day by day</h3>
        {!loading && (
          <span className="text-xs font-bold theme-text-muted" data-testid="learner-day-last-active">
            {summary.lastActiveDay ? `Last active: ${dayLabel(summary.lastActiveDay, summary.today)}` : 'No activity on record yet'}
          </span>
        )}
      </div>

      {loading ? (
        <p className="px-5 py-4 text-sm theme-text-muted">Loading activity…</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-4 px-5 py-4 border-b theme-border">
            <Stat label="Active days, last 7" value={summary.activeLast7} />
            <Stat label="Active days, last 30" value={summary.activeLast30} />
            <Stat label="Active days on record" value={summary.activeDays} />
          </dl>

          {failed.length > 0 && (
            <p role="alert" className="px-5 py-2 text-xs font-bold text-red-600 border-b theme-border">
              Could not load {failed.join(', ')}, so some days may be missing them. Reload the page to try again.
            </p>
          )}

          {days.length === 0 ? (
            <p className="px-5 py-4 text-sm theme-text-muted">
              Nothing on record yet: no tests, Daily Quiz, games or notes.
            </p>
          ) : (
            <ol>
              {days.slice(0, shown).map((d) => (
                <li key={d.day} className="border-b theme-border last:border-b-0" data-testid="learner-day">
                  <div className="px-5 py-2 theme-bg-subtle flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-black theme-text text-sm">{dayLabel(d.day, summary.today)}</span>
                    <DaySummary counts={d.counts} testAverage={d.testAverage} />
                  </div>
                  <ul>
                    {d.events.map((e) => (
                      <li key={e.id} className="px-5 py-2 flex items-start gap-3">
                        <span className="text-xs theme-text-muted w-10 pt-0.5 tabular-nums">{timeLabel(e.at)}</span>
                        <span aria-hidden="true">{KIND_META[e.kind].icon}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold theme-text truncate">
                            <span className="sr-only">{KIND_META[e.kind].label}: </span>{e.title}
                          </p>
                          <p className="text-xs theme-text-muted truncate">{outcome(e)}</p>
                        </div>
                        {e.kind === KIND.TEST && e.percentage != null && (
                          <span className={`text-sm font-black whitespace-nowrap ${pctTone(e.percentage)}`}>
                            {Math.round(e.percentage)}%
                            {e.score != null && e.total != null && (
                              <span className="block text-[11px] font-bold theme-text-muted text-right">{e.score}/{e.total}</span>
                            )}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}

          {days.length > shown && (
            <div className="px-5 py-3 border-t theme-border">
              <button
                type="button"
                onClick={() => setShown((n) => n + DAYS_PER_PAGE)}
                className="text-xs font-black text-green-700 hover:underline"
              >
                Show older days ({days.length - shown} more)
              </button>
            </div>
          )}
        </>
      )}

      <p className="px-5 py-2 text-[11px] theme-text-muted border-t theme-border">
        Times are Lusaka time. Covers the latest 200 tests, 60 Daily Quizzes and 60 games.
        Notes show the day first opened, the day finished and the last day opened, not every visit.
        Page views, downloads and time spent outside tests and games are not recorded.
      </p>
    </Card>
  )
}
