import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where, Timestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { countLearners, getWeekOnWeek } from '../../../hooks/firestore/adminData'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import { cleanSubjectName } from '../../../shared/utils/subjectName'
import Skeleton from '../../../shared/components/Skeleton'

const RECENT_DAYS = 14

// A calendar-day key in the VIEWER's time zone. `toISOString()` is UTC, and
// local midnight in Lusaka (UTC+2) is still the previous day there — so the
// chart's last bar was labelled yesterday and today's results matched no bar.
function localDayKey(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function startOfDay(daysAgo) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - daysAgo)
  return d
}

// "integrated_science" → "Integrated Science"
function subjectWords(key) {
  if (key === 'unknown') return 'No subject'
  return cleanSubjectName(String(key).replace(/[_-]+/g, ' ')).replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

export default function AdminAnalytics() {
  const [stats, setStats] = useState({
    totalLearners: 0, totalTeachers: 0, totalAdmins: 0,
    publishedQuizzes: 0, publishedLessons: 0,
    examsLast7: 0, resultsLast7: 0,
  })
  const [bySubject, setBySubject] = useState([])
  const [topQuizzes, setTopQuizzes] = useState([])
  const [weakTopics, setWeakTopics] = useState([])
  const [trend, setTrend] = useState([])
  const [loading, setLoading] = useState(true)
  const [week, setWeek] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [partial, setPartial] = useState(false)
  const [chartsFailed, setChartsFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const since7 = Timestamp.fromDate(startOfDay(6)) // today and the six days before
        const since14 = Timestamp.fromDate(startOfDay(RECENT_DAYS - 1))
        const [
          learners, teachersAgg, adminsAgg,
          publishedQuizAgg, publishedLessonAgg,
          examsAgg, resultsAgg, publicStatsSnap, weekNumbers, dayAggs,
        ] = await Promise.all([
          countLearners().catch(() => null),
          getCountFromServer(query(collection(db, 'users'), where('role', '==', 'teacher'))).catch(() => null),
          getCountFromServer(query(collection(db, 'users'), where('role', 'in', ['admin', 'superAdmin']))).catch(() => null),
          getCountFromServer(query(collection(db, 'quizzes'), where('status', '==', 'published'))).catch(() => null),
          getCountFromServer(query(collection(db, 'lessons'), where('status', '==', 'published'))).catch(() => null),
          getCountFromServer(query(collection(db, 'dailyAttempts'), where('submittedAt', '>=', since7))).catch(() => null),
          getCountFromServer(query(collection(db, 'results'), where('completedAt', '>=', since7))).catch(() => null),
          getDoc(doc(db, 'publicStats', 'global')).catch(() => null),
          getWeekOnWeek(),
          // A count for each day: the newest 200 results do not reach back
          // fourteen days in a busy week.
          Promise.all(Array.from({ length: RECENT_DAYS }, (_, i) => getCountFromServer(query(
            collection(db, 'results'),
            where('completedAt', '>=', Timestamp.fromDate(startOfDay(RECENT_DAYS - 1 - i))),
            where('completedAt', '<', Timestamp.fromDate(startOfDay(RECENT_DAYS - 2 - i))),
          )).catch(() => null))),
        ])
        if (cancelled) return
        // A count that could not be read is `null` and renders as "—". It
        // used to become 0, which reads as "there are no teachers".
        const n = (agg) => (agg ? agg.data().count : null)
        const failed = [teachersAgg, adminsAgg, publishedQuizAgg, publishedLessonAgg, examsAgg, resultsAgg]
          .filter(a => !a).length + (learners === null ? 1 : 0) + weekNumbers.accounts.concat(weekNumbers.payments).filter(v => v === null).length
        setStats({
          totalLearners: learners,
          totalTeachers: n(teachersAgg),
          totalAdmins: n(adminsAgg),
          publishedQuizzes: n(publishedQuizAgg),
          publishedLessons: n(publishedLessonAgg),
          examsLast7: n(examsAgg),
          resultsLast7: n(resultsAgg),
          publicStats: publicStatsSnap?.exists() ? publicStatsSnap.data() : null,
        })
        setPartial(failed > 0)
        setWeek(weekNumbers)
        setTrend(dayAggs.map((agg, i) => ({ day: localDayKey(startOfDay(RECENT_DAYS - 1 - i)).slice(5), count: n(agg) })))

        // Performance per subject + top quizzes + weak topics — read the
        // most recent 200 results which is enough for trend signal.
        const recentResults = await getDocs(query(
          collection(db, 'results'),
          where('completedAt', '>=', since14),
          orderBy('completedAt', 'desc'),
          limit(200),
        )).then(seenOrThrow).catch(() => null)
        if (cancelled) return
        setChartsFailed(!recentResults)
        const rows = recentResults?.docs?.map(d => d.data()) || []

        const subjectMap = {}
        const quizMap = {}
        const topicMap = {}
        rows.forEach(r => {
          const subject = r.subject || 'unknown'
          if (!subjectMap[subject]) subjectMap[subject] = { count: 0, sum: 0 }
          subjectMap[subject].count++
          subjectMap[subject].sum += typeof r.percentage === 'number' ? r.percentage : 0

          const quizKey = r.quizId || r.quizTitle || 'unknown'
          if (!quizMap[quizKey]) quizMap[quizKey] = { quizId: r.quizId || '', title: r.quizTitle || 'A quiz with no name', attempts: 0, sum: 0 }
          quizMap[quizKey].attempts++
          quizMap[quizKey].sum += typeof r.percentage === 'number' ? r.percentage : 0

          if (r.topicScores && typeof r.topicScores === 'object') {
            for (const [topic, data] of Object.entries(r.topicScores)) {
              if (!topicMap[topic]) topicMap[topic] = { correct: 0, total: 0 }
              topicMap[topic].correct += data?.correct ?? 0
              topicMap[topic].total += data?.total ?? 0
            }
          }
        })

        setBySubject(
          Object.entries(subjectMap)
            .map(([subject, { count, sum }]) => ({ subject, attempts: count, avg: count ? Math.round(sum / count) : 0 }))
            .sort((a, b) => b.attempts - a.attempts)
            .slice(0, 8),
        )

        setTopQuizzes(
          Object.entries(quizMap)
            .map(([id, v]) => ({ id, quizId: v.quizId, title: v.title, attempts: v.attempts, avg: v.attempts ? Math.round(v.sum / v.attempts) : 0 }))
            .sort((a, b) => b.attempts - a.attempts)
            .slice(0, 8),
        )

        setWeakTopics(
          Object.entries(topicMap)
            .filter(([, d]) => d.total >= 5)
            .map(([topic, d]) => ({ topic, accuracy: d.total ? Math.round((d.correct / d.total) * 100) : 0, total: d.total }))
            .sort((a, b) => a.accuracy - b.accuracy)
            .slice(0, 8),
        )
      } catch (e) {
        console.error('analytics load:', e)
        if (!cancelled) setChartsFailed(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [attempt])

  const maxTrend = Math.max(1, ...trend.map(t => t.count || 0))
  const none = (text) => (loading ? 'Loading…' : chartsFailed ? 'Could not load.' : text)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Reports"
        title="Analytics overview"
        description="How many people use ZedExams, and what they do on it."
      />

      {(partial || chartsFailed) && !loading && (
        <ContentLoadError
          title="Some numbers could not be loaded"
          message="They show as a dash. Check your connection and try again."
          onRetry={() => setAttempt((v) => v + 1)}
        />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <WeekTile label="New accounts, last 7 days" pair={week?.accounts} loading={loading} />
        <WeekTile label="Payments, last 7 days" pair={week?.payments} loading={loading} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile label="Learners" value={stats.totalLearners ?? '—'} loading={loading} />
        <Tile label="Teachers" value={stats.totalTeachers ?? '—'} loading={loading} />
        <Tile label="Admins" value={stats.totalAdmins ?? '—'} loading={loading} />
        <Tile label="Published quizzes" value={stats.publishedQuizzes ?? '—'} loading={loading} />
        <Tile label="Published notes" value={stats.publishedLessons ?? '—'} loading={loading} />
        <Tile label="Daily Quiz plays, 7 days" value={stats.examsLast7 ?? '—'} loading={loading} />
        <Tile label="Quiz results, 7 days" value={stats.resultsLast7 ?? '—'} loading={loading} />
        <Tile label="Total quizzes taken" value={stats.publicStats?.quizzesTakenAllTime ?? '—'} loading={loading} />
      </div>

      <Card variant="elevated" size="md">
        <h3 className="font-black theme-text mb-3">Quiz results, last {RECENT_DAYS} days</h3>
        <div className="flex items-end gap-1.5 h-32">
          {trend.map(t => (
            <div key={t.day} className="h-full flex-1 flex flex-col items-center gap-1">
              {/* The track has a definite height, so the bar's % resolves. */}
              <div className="w-full flex-1 min-h-0 flex items-end">
                <div
                  className="w-full theme-accent-fill rounded-t"
                  style={{ height: `${((t.count || 0) / maxTrend) * 100}%`, minHeight: 2 }}
                  title={`${t.day}: ${t.count ?? 'could not load'}`}
                />
              </div>
              <span className="text-[10px] font-bold theme-text">{t.count ?? '—'}</span>
              <span className="text-[10px] theme-text-muted">{t.day.slice(3)}</span>
            </div>
          ))}
        </div>
      </Card>

      <p className="text-sm font-bold theme-text">From the latest 200 results:</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card variant="elevated" size="md">
          <h3 className="font-black theme-text mb-3">Average mark by subject</h3>
          {bySubject.length === 0 ? <p className="text-sm theme-text-muted">{none('No results in the last 14 days.')}</p> : (
            <div className="space-y-2">
              {bySubject.map(s => (
                <div key={s.subject} className="flex items-center gap-3">
                  <span className="w-28 truncate text-sm font-bold theme-text">{subjectWords(s.subject)}</span>
                  <div className="flex-1 h-2 rounded-full bg-black/5 overflow-hidden">
                    <div className="h-full theme-accent-fill" style={{ width: `${s.avg}%` }} />
                  </div>
                  <span className="w-20 text-right text-xs font-bold theme-text">{s.avg}% · {s.attempts}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card variant="elevated" size="md">
          <h3 className="font-black theme-text mb-3">Quizzes taken most</h3>
          {topQuizzes.length === 0 ? <p className="text-sm theme-text-muted">{none('No results in the last 14 days.')}</p> : (
            <ol className="space-y-1.5 text-sm">
              {topQuizzes.map((q, i) => (
                <li key={q.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words theme-text"><span className="theme-text-muted mr-2">{i + 1}.</span>{q.quizId ? <Link to={`/admin/quizzes/${q.quizId}/edit`} className="font-bold underline">{q.title}</Link> : q.title}</span>
                  <span className="shrink-0 text-xs theme-text-muted">{q.attempts} times, average {q.avg}%</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card variant="elevated" size="md">
        <h3 className="font-black theme-text mb-3">Weakest topics</h3>
        {weakTopics.length === 0 ? <p className="text-sm theme-text-muted">{none('Not enough answers yet.')}</p> : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
            {weakTopics.map(t => (
              <li key={t.topic} className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl theme-bg-subtle">
                <span className="truncate theme-text">{t.topic}</span>
                <span className="text-xs font-bold text-red-600">{t.accuracy}% of {t.total} marks</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Tile({ label, value, loading }) {
  return (
    <Card variant="elevated" size="sm" className="!p-4">
      <p className="text-xs font-black theme-text-muted">{label}</p>
      <p className="text-2xl font-black theme-text mt-1">{loading ? <Skeleton height={28} width={50} /> : value}</p>
    </Card>
  )
}

function WeekTile({ label, pair, loading }) {
  const [now, before] = pair || [null, null]
  return (
    <Card variant="elevated" size="sm" className="!p-4">
      <p className="text-xs font-black theme-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-black theme-text">{loading ? <Skeleton height={28} width={50} /> : now ?? '—'}</p>
      {!loading && before !== null && <p className="text-sm theme-text-muted">{before} in the 7 days before</p>}
    </Card>
  )
}
