import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { searchTemplates } from '../services/templateBankService'
import { SYLLABUS_OPTIONS } from '../../../config/library'
import { formatDate } from '../../../utils/teacherLibraryService'
import { EMPTY_FILTERS, filtersForClass, gradeOptions, subjectOptions } from '../lib/templateFilters'
import { useTeacherClass } from '../lib/useTeacherClass'

const FIELD = 'mt-1 min-h-[44px] w-full rounded-lg border px-3 py-2 text-base sm:text-sm disabled:opacity-60'
const FIELD_STYLE = { background: 'var(--zt-card)', borderColor: 'var(--zt-line)', color: 'var(--zt-text)' }
const LABEL = 'flex flex-col text-sm font-medium'

function QualityBadge({ score }) {
  const tone = score >= 80 ? 'bg-emerald-100 text-emerald-700'
    : score >= 60 ? 'bg-amber-100 text-amber-700'
      : 'bg-rose-100 text-rose-700'
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
      ★ {score}
    </span>
  )
}

function Stars({ value }) {
  const full = Math.round(value)
  return (
    <span className="text-amber-500" aria-label={`${value} out of 5`}>
      {'★'.repeat(full)}<span className="text-gray-300">{'★'.repeat(5 - full)}</span>
    </span>
  )
}

function TemplateCard({ t }) {
  return (
    <Link
      to={`/teacher/templates/${t.id}`}
      className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition hover:border-accent hover:shadow-md"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <h3 className="line-clamp-2 text-sm font-semibold text-gray-900 group-hover:text-accent-text">
          {t.title}
        </h3>
        <QualityBadge score={t.qualityScore} />
      </div>
      <div className="mb-2 flex flex-wrap gap-1">
        {[t.grade, t.subject, t.topic].filter(Boolean).map((chip) => (
          <span key={chip} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
            {chip}
          </span>
        ))}
      </div>
      {t.subtopic ? (
        <p className="mb-1 text-xs font-medium text-gray-500">{t.subtopic}</p>
      ) : null}
      <p className="mb-3 line-clamp-3 flex-1 text-xs text-gray-600">{t.preview}</p>
      <div className="mt-auto flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-2">
          {t.ratingCount > 0 ? (
            <span className="flex items-center gap-1"><Stars value={t.ratingAvg} />({t.ratingCount})</span>
          ) : <span>No ratings yet</span>}
        </span>
        <span>{t.usageCount} {t.usageCount === 1 ? 'use' : 'uses'}</span>
      </div>
      <div className="mt-1 text-xs text-gray-500">
        <span>{t.updatedAt ? `Updated ${formatDate(t.updatedAt)}` : ''}</span>
      </div>
    </Link>
  )
}

export default function TemplateBank() {
  const { currentUser } = useAuth()
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const { loading: classLoading, teacherClass } = useTeacherClass()

  // Start on the teacher's own class, unless they have already chosen.
  const [started, setStarted] = useState(false)
  useEffect(() => {
    if (started || classLoading) return
    setFilters((f) => ({ ...f, ...filtersForClass(teacherClass) }))
    setStarted(true)
  }, [started, classLoading, teacherClass])

  const grades = useMemo(() => gradeOptions(filters.curriculum), [filters.curriculum])
  const subjects = useMemo(
    () => (filters.grade ? subjectOptions(filters.curriculum, filters.grade) : []),
    [filters.curriculum, filters.grade],
  )
  const filtered = Object.values(filters).some(Boolean)

  // Re-run the (cached, instant) search whenever a filter changes — debounced
  // lightly so typing in the keyword box stays smooth.
  useEffect(() => {
    if (!started) return undefined
    let alive = true
    setLoading(true)
    const handle = setTimeout(() => {
      searchTemplates(filters)
        .then((res) => { if (alive) { setRows(res); setError(null) } })
        .catch((err) => { if (alive) setError(err.message || String(err)) })
        .finally(() => { if (alive) setLoading(false) })
    }, 120)
    return () => { alive = false; clearTimeout(handle) }
  }, [filters, started])

  const update = (patch) => {
    setStarted(true)
    setFilters((f) => {
      const next = { ...f, ...patch }
      // Keep a grade or subject the new choice still has.
      if (!gradeOptions(next.curriculum).includes(next.grade)) next.grade = ''
      if (!next.grade || !subjectOptions(next.curriculum, next.grade).includes(next.subject)) next.subject = ''
      return next
    })
  }
  const showAll = () => { setStarted(true); setFilters(EMPTY_FILTERS) }

  if (!currentUser) return null

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <SeoHelmet title="Template Bank" noIndex />

      <header className="mb-5">
        <h1 className="text-2xl font-bold text-gray-900">Template Bank</h1>
        <p className="mt-1 text-sm text-gray-600">
          Find, copy, and customise professionally structured lesson plan templates.
          They come from the plans teachers save, with names, schools and private notes left out.
        </p>
      </header>

      {/* Filters */}
      <div className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border p-4 sm:grid-cols-4" style={{ background: 'var(--zt-surface)', borderColor: 'var(--zt-line)' }}>
        <label className={`${LABEL} col-span-2`}>
          Search
          <input
            type="search"
            className={FIELD}
            style={FIELD_STYLE}
            value={filters.keywords}
            placeholder="A topic, for example Fractions"
            onChange={(e) => update({ keywords: e.target.value })}
          />
        </label>
        <label className={LABEL}>
          Grade
          <select className={FIELD} style={FIELD_STYLE} value={filters.grade} onChange={(e) => update({ grade: e.target.value })}>
            <option value="">All grades</option>
            {grades.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Subject
          <select className={FIELD} style={FIELD_STYLE} value={filters.subject} disabled={!filters.grade} onChange={(e) => update({ subject: e.target.value })}>
            <option value="">{filters.grade ? 'All subjects' : 'Pick a grade first'}</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        {moreOpen && (
          <>
            <label className={LABEL}>
              Curriculum
              <select className={FIELD} style={FIELD_STYLE} value={filters.curriculum} onChange={(e) => update({ curriculum: e.target.value })}>
                <option value="">Both</option>
                {SYLLABUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.value}</option>)}
              </select>
            </label>
            {[['topic', 'Topic'], ['subtopic', 'Subtopic'], ['competency', 'Competency']].map(([key, label]) => (
              <label key={key} className={LABEL}>
                {label}
                <input className={FIELD} style={FIELD_STYLE} value={filters[key]} onChange={(e) => update({ [key]: e.target.value })} />
              </label>
            ))}
          </>
        )}

        <div className="col-span-full flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm" role="status" style={{ color: 'var(--zt-text-muted)' }}>
            {loading ? 'Searching…' : error ? '' : `${rows.length} template${rows.length === 1 ? '' : 's'}`}
          </span>
          <span className="flex flex-wrap gap-2">
            <button type="button" className="studio-btn-ghost min-h-[44px] px-3 text-sm" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
              {moreOpen ? 'Fewer filters' : 'More filters'}
            </button>
            {filtered && (
              <button type="button" className="studio-btn-ghost min-h-[44px] px-3 text-sm" onClick={showAll}>Show all</button>
            )}
          </span>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
      ) : null}

      {!error && !loading && rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">
          {filtered ? (
            <>
              <p>
                No templates yet{filters.grade && ` for ${filters.grade}`}{filters.subject && ` ${filters.subject}`}
                {(filters.keywords || filters.topic || filters.subtopic || filters.competency) && ' with those words'}.
              </p>
              <button type="button" className="studio-btn-ghost mt-3 min-h-[44px] px-4" onClick={showAll}>Show all templates</button>
            </>
          ) : 'No templates yet. As teachers create lesson plans, the bank fills automatically.'}
        </div>
      ) : null}

      <div data-puff-place="templates" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((t) => <TemplateCard key={t.id} t={t} />)}
      </div>
    </div>
  )
}
