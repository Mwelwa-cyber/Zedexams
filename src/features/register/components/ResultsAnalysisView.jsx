/**
 * ResultsAnalysisView — the results analysis for one test in the Class
 * Register: how many sat, the pass rate and average, boys against girls,
 * grade bands, the questions most learners got wrong (when the test was
 * marked one column per question) and the learners who need help, each
 * with the question numbers they failed. Prints, and downloads as a Word
 * file with a school cover for the head teacher.
 *
 * All the numbers come from analyseRecord (../lib/resultsAnalysis.js); this
 * component only lays them out. `marks` may be the grid's live, unsaved
 * marks so the analysis matches what the teacher is looking at.
 */

import { useMemo, useState } from 'react'
import { analyseRecord, RETEACH_THRESHOLD } from '../lib/resultsAnalysis'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'

function safeName(s) {
  return String(s || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class'
}

function Stat({ label, value, tone = '' }) {
  return (
    <div className="theme-card border theme-border rounded-radius-md px-3 py-2 text-center">
      <p className={`font-display font-black text-xl leading-none ${tone || 'theme-text'}`}>{value}</p>
      <p className="theme-text-muted text-[10px] uppercase tracking-wider mt-1">{label}</p>
    </div>
  )
}

function Section({ title, children, hint = null }) {
  return (
    <section className="theme-card border theme-border rounded-radius-md p-4 space-y-3 break-inside-avoid">
      <div>
        <h4 className="theme-text font-black">{title}</h4>
        {hint && <p className="theme-text-muted text-xs mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Bar({ percent, tone }) {
  const width = Math.max(0, Math.min(100, Number(percent) || 0))
  return (
    <div className="h-2.5 rounded-full bg-black/10 overflow-hidden" aria-hidden="true">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
    </div>
  )
}

const BAND_TONE = {
  Excellent: 'bg-emerald-500',
  'Very Good': 'bg-emerald-400',
  Good: 'bg-blue-500',
  Developing: 'bg-amber-500',
  'Needs Improvement': 'bg-red-500',
}

function failTone(rate) {
  if (rate >= RETEACH_THRESHOLD) return 'bg-red-500'
  if (rate >= 30) return 'bg-amber-500'
  return 'bg-emerald-500'
}

export default function ResultsAnalysisView({ record, register = {}, marks = null, onBack }) {
  const toast = useToast()
  const [downloading, setDownloading] = useState(false)
  const [questionOrder, setQuestionOrder] = useState('paper')

  const analysis = useMemo(() => analyseRecord({
    snapshot: record.rosterSnapshot || [],
    columns: record.columns || [],
    marks: marks || record.marks || {},
  }), [record, marks])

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

  async function handleDownload() {
    setDownloading(true)
    try {
      const { downloadResultsAnalysisDocx } = await import('../../../engines/export-engine/resultsAnalysisToDocx')
      await downloadResultsAnalysisDocx(
        analysis,
        meta,
        `${safeName(register.className)}-${safeName(record.title)}-results-analysis.docx`,
      )
    } catch (err) {
      toast.error(`Could not make the Word file: ${err.message || 'unexpected error'}`)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text"
            >
              ← Back
            </button>
          )}
          <h3 className="theme-text font-display font-black text-xl mt-1">Results analysis</h3>
          <p className="theme-text-muted text-sm">
            {[record.title, meta.subject, [meta.className, gradeLabel].filter(Boolean).join(' · '), [meta.term, meta.year].filter(Boolean).join(' ')]
              .filter(Boolean).join(' — ')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>Print</Button>
          <Button size="sm" onClick={handleDownload} loading={downloading} disabled={o.sat === 0}>Download Word</Button>
        </div>
      </div>

      {o.sat === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-6 text-center">
          <p className="theme-text font-black">No marks yet</p>
          <p className="theme-text-muted text-sm mt-1">Enter at least one learner&apos;s marks to see the analysis.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <Stat label="Sat" value={`${o.sat}/${o.enrolled}`} />
            <Stat label="Pass rate" value={`${o.passRate}%`} tone={o.passRate >= 50 ? 'text-emerald-600' : 'text-red-500'} />
            <Stat label="Average" value={`${o.average}%`} />
            <Stat label="Highest" value={`${o.highestPercent}%`} />
            <Stat label="Lowest" value={`${o.lowestPercent}%`} />
            <Stat label="Absent" value={o.absent} />
          </div>
          <p className="theme-text-muted text-sm">
            {o.passed} of {o.sat} learners passed (50% and above). The class average is {o.averageMark} out of {analysis.maxTotal}.
          </p>

          <Section title="Boys and girls">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="theme-text-muted text-[11px] uppercase tracking-wider text-left border-b theme-border">
                    <th className="py-1.5 pr-2" />
                    <th className="py-1.5 px-2 text-center">Sat</th>
                    <th className="py-1.5 px-2 text-center">Passed</th>
                    <th className="py-1.5 px-2 text-center">Pass rate</th>
                    <th className="py-1.5 px-2 text-center">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {[['Boys', g.boys], ['Girls', g.girls], ...(g.unknown.sat ? [['Not recorded', g.unknown]] : [])].map(([label, s]) => (
                    <tr key={label} className="border-b theme-border last:border-0">
                      <td className="py-1.5 pr-2 theme-text font-bold">{label}</td>
                      <td className="py-1.5 px-2 text-center theme-text">{s.sat}</td>
                      <td className="py-1.5 px-2 text-center theme-text">{s.passed}</td>
                      <td className="py-1.5 px-2 text-center theme-text font-black">{s.passRate}%</td>
                      <td className="py-1.5 px-2 text-center theme-text">{s.average}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Grades">
            <ul className="space-y-2">
              {analysis.bands.map((b) => (
                <li key={b.label} className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-2 text-sm">
                  <span className="theme-text">{b.label}</span>
                  <Bar percent={b.percent} tone={BAND_TONE[b.label] || 'bg-gray-400'} />
                  <span className="theme-text-muted text-right">{b.count}</span>
                </li>
              ))}
            </ul>
          </Section>

          {analysis.perQuestion ? (
            <>
              <Section
                title="Re-teach these questions"
                hint={`Questions that ${RETEACH_THRESHOLD}% or more of the learners failed (scored less than half its marks).`}
              >
                {analysis.reteach.length === 0 ? (
                  <p className="theme-text-muted text-sm">No question was failed by half the class or more.</p>
                ) : (
                  <ul className="space-y-2">
                    {analysis.reteach.map((q) => (
                      <li key={q.key} className="flex items-start gap-3 text-sm">
                        <span className="shrink-0 rounded-radius-md bg-red-500 text-white font-black px-2 py-0.5">{q.name}</span>
                        <span className="theme-text">
                          {q.topic ? <strong>{q.topic}. </strong> : null}
                          {q.failedCount} of {o.sat} learners failed ({q.failRate}%).
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="Every question" hint="How many learners failed each question.">
                <div className="flex gap-2 print:hidden">
                  {[['paper', 'Paper order'], ['worst', 'Most failed first']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setQuestionOrder(value)}
                      aria-pressed={questionOrder === value}
                      className={`text-xs font-black px-2.5 py-1 rounded-full border theme-border ${questionOrder === value ? 'theme-accent-text' : 'theme-text-muted'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <ul className="space-y-1.5">
                  {questions.map((q) => (
                    <li key={q.key} className="grid grid-cols-[3rem_1fr_5.5rem] items-center gap-2 text-sm">
                      <span className="theme-text font-black">{q.name}</span>
                      <div className="min-w-0">
                        <Bar percent={q.failRate} tone={failTone(q.failRate)} />
                        {q.topic && <p className="theme-text-muted text-[11px] truncate mt-0.5">{q.topic}</p>}
                      </div>
                      <span className="theme-text-muted text-right text-xs">{q.failedCount} failed</span>
                    </li>
                  ))}
                </ul>
              </Section>

              {analysis.topics.length > 0 && (
                <Section title="Topics, weakest first">
                  <ul className="space-y-2">
                    {analysis.topics.map((t) => (
                      <li key={t.topic} className="text-sm">
                        <div className="flex justify-between gap-2">
                          <span className="theme-text font-bold">{t.topic}</span>
                          <span className="theme-text-muted">{t.averagePercent}% average</span>
                        </div>
                        <p className="theme-text-muted text-xs">{t.questions.join(', ')}</p>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          ) : (
            <div className="theme-card border theme-border rounded-radius-md p-4 text-sm theme-text-muted">
              This test was marked as one total. To see which questions learners got wrong, create the next
              result with one column per question.
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Section title="Best learners">
              <ol className="space-y-1.5 text-sm">
                {analysis.best.map((r) => (
                  <li key={r.rosterId} className="flex justify-between gap-2">
                    <span className="theme-text"><span className="theme-text-muted mr-2">{r.position}.</span>{r.fullName}</span>
                    <span className="theme-text font-black">{r.percentage}%</span>
                  </li>
                ))}
              </ol>
            </Section>

            <Section
              title="Learners who need help"
              hint={analysis.perQuestion ? 'Below 50%, with the questions each one failed.' : 'Below 50%.'}
            >
              {analysis.needHelp.length === 0 ? (
                <p className="theme-text-muted text-sm">Every learner who sat passed.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {analysis.needHelp.map((r) => (
                    <li key={r.rosterId}>
                      <div className="flex justify-between gap-2">
                        <span className="theme-text font-bold">{r.fullName}</span>
                        <span className="text-red-500 font-black">{r.percentage}%</span>
                      </div>
                      {r.failedQuestions.length > 0 && (
                        <p className="theme-text-muted text-xs">Failed {r.failedQuestions.join(', ')}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          {analysis.absentLearners.length > 0 && (
            <p className="theme-text-muted text-sm">
              Absent: {analysis.absentLearners.map((a) => a.fullName).join(', ')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
