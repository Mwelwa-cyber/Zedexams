/**
 * ResultsAnalysisView — the results analysis for one test in the Class
 * Register: how many sat, the pass rate and average, boys against girls,
 * grade bands, the questions most learners got wrong (when the test was
 * marked one column per question) and the learners who need help, each
 * with the question numbers they failed.
 *
 * Built for a phone first: a pass-rate ring, boys and girls side by side,
 * one coloured tile per question that opens to show who failed it, and the
 * learner lists behind two tabs. Printing does NOT print this screen: Print
 * opens a separate black-and-white A4 report (../lib/resultsAnalysisPrint.js)
 * with tables and signature lines, and Download Word gives the same report
 * as a .docx with a school cover.
 *
 * All the numbers come from analyseRecord (../lib/resultsAnalysis.js); this
 * component only lays them out. `marks` may be the grid's live, unsaved
 * marks so the analysis matches what the teacher is looking at.
 */

import { useMemo, useState } from 'react'
import { analyseRecord, RETEACH_THRESHOLD } from '../lib/resultsAnalysis'
import { printResultsAnalysis } from '../lib/resultsAnalysisPrint'
import { PRINT_WINDOW_BLOCKED, printLabel, printSavesPdf } from '../../../utils/printDocument'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import { useAuth } from '../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

function safeName(s) {
  return String(s || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class'
}

function clamp(p) {
  return Math.max(0, Math.min(100, Number(p) || 0))
}

/** A ring that fills to `percent`, with whatever is passed in its middle. */
function Ring({ percent, size = 116, stroke = 12, tone, children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-current opacity-15 theme-text" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          className={`stroke-current ${tone}`}
          strokeDasharray={c} strokeDashoffset={c * (1 - clamp(percent) / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

function Bar({ percent, tone, thick = false }) {
  return (
    <div className={`${thick ? 'h-3' : 'h-2'} rounded-full bg-black/10 overflow-hidden`} aria-hidden="true">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${clamp(percent)}%` }} />
    </div>
  )
}

function Card({ title, hint = null, children, className = '' }) {
  return (
    <section className={`theme-card border theme-border rounded-radius-lg p-4 space-y-3 ${className}`}>
      {title && (
        <div>
          <h4 className="theme-text font-display font-black text-base">{title}</h4>
          {hint && <p className="theme-text-muted text-xs mt-0.5">{hint}</p>}
        </div>
      )}
      {children}
    </section>
  )
}

const BAND_TONE = {
  Excellent: 'bg-emerald-500',
  'Very Good': 'bg-teal-500',
  Good: 'bg-sky-500',
  Developing: 'bg-amber-500',
  'Needs Improvement': 'bg-red-500',
}

/** Colour for "how many failed this": green under 30%, amber to 49%, red from half. */
function failLevel(rate) {
  if (rate >= RETEACH_THRESHOLD) return 'red'
  if (rate >= 30) return 'amber'
  return 'green'
}
const TILE = {
  red: 'bg-red-500/15 border-red-500 text-red-700',
  amber: 'bg-amber-500/15 border-amber-500 text-amber-700',
  green: 'bg-emerald-500/15 border-emerald-500 text-emerald-700',
}
const SOLID = { red: 'bg-red-500', amber: 'bg-amber-500', green: 'bg-emerald-500' }

function verdictFor(passRate) {
  if (passRate >= 75) return 'A strong result'
  if (passRate >= 50) return 'Most of the class passed'
  if (passRate >= 30) return 'Fewer than half passed'
  return 'Most of the class found this hard'
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

function GenderCard({ label, s, tone, bar }) {
  return (
    <div className={`rounded-radius-md border p-3 ${tone}`}>
      <p className="text-[11px] font-black uppercase tracking-wider">{label}</p>
      <p className="theme-text font-display font-black text-3xl leading-tight mt-1">{s.passRate}%</p>
      <p className="theme-text-muted text-xs">passed · {s.passed} of {s.sat}</p>
      <div className="mt-2"><Bar percent={s.passRate} tone={bar} /></div>
      <p className="theme-text-muted text-xs mt-1.5">Average {s.average}%</p>
    </div>
  )
}

function genderSentence(g) {
  if (!g.boys.sat || !g.girls.sat) return ''
  const gap = g.boys.passRate - g.girls.passRate
  if (Math.abs(gap) < 5) return 'Boys and girls did about the same.'
  return gap > 0
    ? `Boys passed more than girls: ${g.boys.passRate}% against ${g.girls.passRate}%.`
    : `Girls passed more than boys: ${g.girls.passRate}% against ${g.boys.passRate}%.`
}

export default function ResultsAnalysisView({ record, register = {}, marks = null, onBack }) {
  const { userProfile, isAdmin } = useAuth()
  const toast = useToast()
  const [downloading, setDownloading] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [questionOrder, setQuestionOrder] = useState('paper')
  const [openQuestion, setOpenQuestion] = useState(null)
  const [learnerTab, setLearnerTab] = useState('help')

  const analysis = useMemo(() => analyseRecord({
    snapshot: record.rosterSnapshot || [],
    columns: record.columns || [],
    marks: marks || record.marks || {},
  }), [record, marks])

  const fileStem = `${safeName(register.className)}-${safeName(record.title)}-results-analysis`
  const o = analysis.overall
  const g = analysis.byGender
  const gradeLabel = register.grade ? formatClassGrade(register.grade) : ''
  const meta = {
    school: register.school || '',
    className: register.className || '',
    gradeLabel,
    subject: record.subject || register.subject || '',
    title: record.title || '',
    term: record.term || register.term || '',
    year: record.year || register.year || '',
  }
  const questions = questionOrder === 'worst'
    ? [...analysis.questions].sort((a, b) => b.failRate - a.failRate)
    : analysis.questions
  const picked = analysis.questions.find((q) => q.key === openQuestion) || null

  async function handlePrint() {
    // Downloads and print are for trial, Pro and Max teachers (teacherDownloads.js).
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'register' })) return
    setPrinting(printSavesPdf())
    try {
      await printResultsAnalysis(analysis, meta, { filename: `${fileStem}.pdf` })
    } catch (err) {
      toast.error(err.message === PRINT_WINDOW_BLOCKED
        ? 'Your browser blocked the print page. Allow pop-ups for ZedExams, or use Download Word.'
        : err.message)
    } finally {
      setPrinting(false)
    }
  }

  async function handleDownload() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'register' })) return
    setDownloading(true)
    try {
      const { downloadResultsAnalysisDocx } = await import('../../../engines/export-engine/resultsAnalysisToDocx')
      await downloadResultsAnalysisDocx(
        analysis,
        meta,
        `${fileStem}.docx`,
      )
    } catch (err) {
      toast.error(`Could not make the Word file: ${err.message || 'unexpected error'}`)
    } finally {
      setDownloading(false)
    }
  }

  const passTone = o.passRate >= 50 ? 'text-emerald-500' : 'text-red-500'
  const learnerList = learnerTab === 'help' ? analysis.needHelp : analysis.best

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text"
          >
            ← Back
          </button>
        )}
        <div>
          <p className="theme-text-muted text-[11px] font-black uppercase tracking-wider">Results analysis</p>
          <h3 className="theme-text font-display font-black text-xl leading-tight">{record.title || 'Results analysis'}</h3>
          <p className="theme-text-muted text-sm">
            {[meta.subject, [meta.className, gradeLabel].filter(Boolean).join(' · '), [meta.term, meta.year].filter(Boolean).join(' ')]
              .filter(Boolean).join(' — ')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" className="max-sm:min-h-[44px]" onClick={handlePrint} loading={printing} disabled={o.sat === 0}>{printLabel('Print report')}</Button>
          <Button size="sm" className="max-sm:min-h-[44px]" onClick={handleDownload} loading={downloading} disabled={o.sat === 0}>Download Word</Button>
        </div>
      </div>

      {o.sat === 0 ? (
        <Card>
          <div className="text-center py-2">
            <p className="theme-text font-black">No marks yet</p>
            <p className="theme-text-muted text-sm mt-1">Enter at least one learner&apos;s marks to see the analysis.</p>
          </div>
        </Card>
      ) : (
        <>
          <section className="theme-card border theme-border rounded-radius-lg overflow-hidden" aria-label="Summary">
            <div className="p-4 flex items-center gap-4">
              <Ring percent={o.passRate} tone={passTone}>
                <span className="theme-text font-display font-black text-2xl leading-none">{o.passRate}%</span>
                <span className="theme-text-muted text-[10px] uppercase tracking-wider mt-1">Pass rate</span>
              </Ring>
              <div className="min-w-0">
                <p className="theme-text font-display font-black text-lg leading-tight">{verdictFor(o.passRate)}</p>
                <p className="theme-text-muted text-sm mt-1">
                  {o.passed} of {o.sat} learners scored 50% or more.
                  {o.absent > 0 && ` ${o.absent} absent.`}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-4 border-t theme-border text-center">
              {[
                ['Average', `${o.average}%`],
                ['Highest', `${o.highestPercent}%`],
                ['Lowest', `${o.lowestPercent}%`],
                ['Sat', `${o.sat}/${o.enrolled}`],
              ].map(([label, value], i) => (
                <div key={label} className={`py-2.5 flex flex-col-reverse ${i ? 'border-l theme-border' : ''}`}>
                  <dt className="theme-text-muted text-[10px] uppercase tracking-wider mt-1">{label}</dt>
                  <dd className="theme-text font-display font-black text-lg leading-none">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <Card title="Boys and girls" hint={genderSentence(g)}>
            <div className="grid grid-cols-2 gap-3">
              <GenderCard label="Boys" s={g.boys} tone="border-sky-500/40 bg-sky-500/10 text-sky-700" bar="bg-sky-500" />
              <GenderCard label="Girls" s={g.girls} tone="border-pink-500/40 bg-pink-500/10 text-pink-700" bar="bg-pink-500" />
            </div>
            {g.unknown.sat > 0 && (
              <p className="theme-text-muted text-xs">
                {g.unknown.sat} learner{g.unknown.sat === 1 ? ' has' : 's have'} no sex on the class list.
              </p>
            )}
          </Card>

          <Card title="Grades">
            <div className="flex h-4 rounded-full overflow-hidden bg-black/10" aria-hidden="true">
              {analysis.bands.filter((b) => b.count > 0).map((b) => (
                <div key={b.label} className={BAND_TONE[b.label] || 'bg-gray-400'} style={{ width: `${b.percent}%` }} />
              ))}
            </div>
            <ul className="grid grid-cols-1 gap-1.5 text-sm">
              {analysis.bands.map((b) => (
                <li key={b.label} className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full shrink-0 ${BAND_TONE[b.label] || 'bg-gray-400'}`} aria-hidden="true" />
                  <span className="theme-text flex-1">{b.label}</span>
                  <span className="theme-text font-black">{b.count}</span>
                  <span className="theme-text-muted text-xs w-10 text-right">{b.percent}%</span>
                </li>
              ))}
            </ul>
          </Card>

          {analysis.perQuestion ? (
            <>
              {analysis.reteach.length > 0 ? (
                <Card
                  title={analysis.reteach.length === 1 ? 'Re-teach this question' : `Re-teach these ${analysis.reteach.length} questions`}
                  hint="Half the class or more scored less than half its marks."
                  className="border-red-500/40"
                >
                  <ul className="space-y-2">
                    {analysis.reteach.map((q) => (
                      <li key={q.key} className="flex items-center gap-3 rounded-radius-md bg-red-500/10 p-2.5">
                        <span className="shrink-0 w-11 h-11 rounded-full bg-red-500 text-white font-black flex items-center justify-center">{q.name}</span>
                        <div className="min-w-0 text-sm">
                          {q.topic && <p className="theme-text font-bold truncate">{q.topic}</p>}
                          <p className="theme-text-muted text-xs">{q.failedCount} of {o.sat} failed ({q.failRate}%)</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : (
                <Card title="No question to re-teach">
                  <p className="theme-text-muted text-sm">No question was failed by half the class or more.</p>
                </Card>
              )}

              <Card title="Every question" hint="Each tile shows the share of learners who failed it. Tap one to see who.">
                <div className="flex flex-wrap items-center gap-2">
                  {[['paper', 'Paper order'], ['worst', 'Most failed first']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setQuestionOrder(value)}
                      aria-pressed={questionOrder === value}
                      className={`text-xs font-black px-3 py-1.5 rounded-full border theme-border ${questionOrder === value ? 'theme-accent-text' : 'theme-text-muted'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {questions.map((q) => {
                    const level = failLevel(q.failRate)
                    const active = openQuestion === q.key
                    return (
                      <button
                        key={q.key}
                        type="button"
                        onClick={() => setOpenQuestion(active ? null : q.key)}
                        aria-pressed={active}
                        aria-label={`${q.name}: ${q.failRate}% failed`}
                        className={`rounded-radius-md border-2 py-2 text-center ${TILE[level]} ${active ? 'ring-2 ring-offset-1 ring-current' : ''}`}
                      >
                        <span className="block font-black text-sm leading-none">{q.name}</span>
                        <span className="block text-[11px] font-bold mt-1">{q.failRate}%</span>
                      </button>
                    )
                  })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] theme-text-muted">
                  <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 mr-1" />Under 30% failed</span>
                  <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 mr-1" />30 to 49%</span>
                  <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 mr-1" />Half or more</span>
                </div>
                {picked && (
                  <div className="rounded-radius-md border theme-border p-3 space-y-1.5" aria-live="polite">
                    <p className="theme-text font-black">
                      {picked.name}{picked.topic ? ` · ${picked.topic}` : ''}
                    </p>
                    <p className="theme-text-muted text-xs">
                      {picked.failedCount} of {o.sat} failed · average {picked.averageMark} out of {picked.max}
                    </p>
                    <Bar percent={picked.failRate} tone={SOLID[failLevel(picked.failRate)]} />
                    {picked.failedLearners.length > 0 && (
                      <p className="theme-text text-sm">
                        <span className="theme-text-muted text-xs">Failed: </span>{picked.failedLearners.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </Card>

              {analysis.topics.length > 0 && (
                <Card title="Topics, weakest first">
                  <ul className="space-y-3">
                    {analysis.topics.map((t) => (
                      <li key={t.topic} className="text-sm space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="theme-text font-bold">{t.topic}</span>
                          <span className="theme-text font-black">{t.averagePercent}%</span>
                        </div>
                        <Bar
                          percent={t.averagePercent}
                          tone={t.averagePercent < 50 ? 'bg-red-500' : t.averagePercent < 70 ? 'bg-amber-500' : 'bg-emerald-500'}
                          thick
                        />
                        <p className="theme-text-muted text-[11px]">{t.questions.join(', ')}</p>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <p className="text-sm theme-text-muted">
                This test was marked as one total. To see which questions learners got wrong, create the next
                result with one column per question.
              </p>
            </Card>
          )}

          <Card title="Learners">
            <div className="grid grid-cols-2 gap-1 rounded-full border theme-border p-1" role="tablist">
              {[['help', `Need help (${analysis.needHelp.length})`], ['best', 'Best learners']].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={learnerTab === value}
                  onClick={() => setLearnerTab(value)}
                  className={`text-xs font-black py-2 rounded-full ${learnerTab === value ? 'theme-accent-text bg-black/5' : 'theme-text-muted'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {learnerList.length === 0 ? (
              <p className="theme-text-muted text-sm">Every learner who sat passed.</p>
            ) : (
              <ul className="space-y-2.5">
                {learnerList.map((r) => (
                  <li key={r.rosterId} className="flex items-start gap-3">
                    <span
                      className={`shrink-0 w-9 h-9 rounded-full text-white text-xs font-black flex items-center justify-center ${r.gender === 'F' ? 'bg-pink-500' : r.gender === 'M' ? 'bg-sky-500' : 'bg-gray-400'}`}
                      aria-hidden="true"
                    >
                      {learnerTab === 'best' ? r.position : initials(r.fullName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <span className="theme-text font-bold text-sm truncate">{r.fullName}</span>
                        <span className={`font-black text-sm ${r.passed ? 'text-emerald-600' : 'text-red-500'}`}>{r.percentage}%</span>
                      </div>
                      {learnerTab === 'help' && r.failedQuestions.length > 0 && (
                        <p className="flex flex-wrap gap-1 mt-1">
                          <span className="sr-only">Failed {r.failedQuestions.join(', ')}</span>
                          {r.failedQuestions.map((name) => (
                            <span key={name} aria-hidden="true" className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-500/15 text-red-700">{name}</span>
                          ))}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {analysis.absentLearners.length > 0 && (
            <Card title={`Absent (${analysis.absentLearners.length})`}>
              <div className="flex flex-wrap gap-1.5">
                {analysis.absentLearners.map((a) => (
                  <span key={a.rosterId} className="text-xs theme-text px-2.5 py-1 rounded-full border theme-border">{a.fullName}</span>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
