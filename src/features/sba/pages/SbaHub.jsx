/**
 * SBA Hub — /teacher/sba
 *
 * A single landing page that groups the three School Based Assessment tools
 * (Create tasks → Record marks → Track coverage) behind one dashboard entry.
 * The individual tools still live at their own routes
 * (/teacher/generate/sba, /sba-tracker, /sba-planner); this hub just gives
 * teachers one place to start and orients them on the ECZ workflow.
 *
 * The workflow steps are sourced from SbaWorkflowNote's SBA_WORKFLOW_STEPS so
 * the order and copy stay in sync with the in-tool "You're here" banner.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardCheck } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { SBA_WORKFLOW_STEPS } from '../components/SbaWorkflowNote'
import SbaCurriculumSwitch from '../components/SbaCurriculumSwitch'
import { useSbaCurriculum, withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { SBA_CURRICULUM_CBC } from '../../../config/sbaCurriculum'
import { useSbaClass } from '../lib/useSbaClass'
import {
  SEC_SUBJECTS,
  secondaryWeightingLabel,
  secondaryCodeFor,
} from '../../../config/sbaSecondary'

const LEVELS = [
  { id: 'primary', label: 'Primary · Grades 4–7' },
  { id: 'secondary', label: 'Secondary · Forms 2–3' },
]

export default function SbaHub() {
  const { teacherClass, classes } = useSbaClass()
  const formsOnly = classes.length > 0
    ? classes.every((c) => c.level === 'secondary')
    : teacherClass?.level === 'secondary'
  const [picked, setLevel] = useState('')
  const level = picked || (formsOnly ? 'secondary' : 'primary')
  const { curriculum, setCurriculum, autoOld } = useSbaCurriculum()
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  return (
    <div className="studio-page">
      <SeoHelmet title="SBA Studio" noIndex />
      <StudioPageHeader
        eyebrow="Primary and secondary"
        title="SBA Studio"
        subtitle="ECZ School Based Assessment — choose your level, then create tasks and (for primary) record marks and track coverage."
        icon={ClipboardCheck}
      />

      <div role="tablist" aria-label="School level" className="flex flex-wrap gap-2 mb-5">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={level === l.id}
            onClick={() => setLevel(l.id)}
            className={level === l.id ? 'studio-btn-primary' : 'studio-btn-ghost'}
          >
            {l.label}
          </button>
        ))}
      </div>

      {level === 'primary' && (
      <>

      <SbaCurriculumSwitch curriculum={curriculum} onChange={setCurriculum} autoOld={autoOld} />

      <section
        aria-label="How School Based Assessment works"
        className="studio-card p-4 sm:p-5 mb-5 border-l-4"
        style={{ borderLeftColor: '#0e7490' }}
      >
        <h2 className="text-sm font-black theme-text">How primary SBA works</h2>
        <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
          {isCbc ? (
            <>School Based Assessment runs in <strong>Grades 4 and 5 only</strong> and is{' '}
              <strong>30% of the final mark</strong>.</>
          ) : (
            <>School Based Assessment runs across <strong>Grades 5–7</strong> and is{' '}
              <strong>30% of the final Grade 7 mark</strong> — 10% banked per grade.</>
          )}{' '}Tasks come from the
          syllabus, are <strong>never multiple-choice</strong>, and the marked evidence must be kept
          for ECZ verification.
        </p>
        <p className="text-sm mt-2">
          <Link to="/teacher/register" className="sba-accent-link font-bold underline" style={{ color: '#0e7490' }}>
            Keep SBA marks in your Class List →
          </Link>{' '}
          <span style={{ color: 'var(--zt-text-muted)' }}>
            Open a class, then its SBA tab. The Mark Tracker here can also load the names from a class.
          </span>
        </p>
      </section>

      <ol className="grid sm:grid-cols-3 gap-3">
        {SBA_WORKFLOW_STEPS.map((step, i) => (
          <li key={step.id}>
            <Link
              to={withSbaCurriculum(step.to, curriculum)}
              className="block h-full rounded-2xl border theme-border p-4 no-underline"
              style={{ background: 'var(--zt-card)' }}
            >
              <div className="flex items-center gap-2">
                <span aria-hidden="true" style={{ fontSize: 20 }}>{step.emoji}</span>
                <span className="text-sm font-black theme-text">{i + 1}. {step.title}</span>
              </div>
              <p className="text-xs mt-2 leading-snug" style={{ color: 'var(--zt-text-muted)' }}>{step.desc}</p>
            </Link>
          </li>
        ))}
      </ol>

      {/* Per-tool instructions — the "how do I actually use this?" answer that
          teachers were missing. Kept in sync with the workflow cards above via
          the shared SBA_WORKFLOW_STEPS. */}
      <section aria-label="How to use each SBA tool" className="mt-6">
        <h2 className="text-sm font-black theme-text mb-3">How to use each tool</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          {SBA_WORKFLOW_STEPS.map((step) => (
            <div key={step.id} className="rounded-2xl border theme-border p-4" style={{ background: 'var(--zt-card)' }}>
              <div className="flex items-center gap-2 mb-2">
                <span aria-hidden="true" style={{ fontSize: 18 }}>{step.emoji}</span>
                <span className="text-sm font-black theme-text">
                  {step.tool || step.title}
                </span>
              </div>
              <ol className="space-y-2">
                {step.how.map((line, j) => (
                  <li key={j} className="flex gap-2 text-xs leading-snug" style={{ color: 'var(--zt-text-muted)' }}>
                    <span
                      aria-hidden="true"
                      className="sba-accent-chip flex-none grid place-items-center rounded-full text-xs font-black"
                      style={{ width: 20, height: 20, background: '#e0f2f7', color: '#0e7490' }}
                    >
                      {j + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
              <Link
                to={withSbaCurriculum(step.to, curriculum)}
                className="sba-accent-link mt-3 inline-block text-xs font-black no-underline"
                style={{ color: '#0e7490' }}
              >
                Open {step.tool || step.title} →
              </Link>
            </div>
          ))}
        </div>
      </section>

      </>
      )}

      {/* Secondary: a separate studio over the same output shape. Honest about
          what exists — tasks are generated; the planner and mark tracker are
          still primary only. */}
      {level === 'secondary' && (
      <section aria-label="Secondary School Based Assessment">
        <h2 className="text-sm font-black theme-text">Secondary — Forms 2 and 3</h2>
        <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
          For the ECSEOL <strong>language subjects</strong>, from the ECZ Assessment Schemes for 2026. Pick a
          task from the form's plan and generate it with its marking scheme. The year planner and mark
          tracker are on the Primary tab and cover primary grades only — they are not built for Forms yet.
        </p>
        <Link
          to="/teacher/generate/sba-secondary"
          className="mt-3 inline-block studio-btn-primary no-underline"
        >
          🏫 Open the Secondary SBA Studio →
        </Link>
        <div className="overflow-x-auto mt-4 rounded-2xl border theme-border" style={{ background: 'var(--zt-card)' }}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: 'var(--zt-text-muted)' }}>
                <th className="p-3">Subject</th><th className="p-3">Code</th>
                <th className="p-3">Form 2</th><th className="p-3">Form 3</th><th className="p-3">SBA : Exam</th>
              </tr>
            </thead>
            <tbody>
              {SEC_SUBJECTS.map((s) => (
                <tr key={s.value} className="border-t theme-border">
                  <td className="p-3 font-bold theme-text">{s.label}</td>
                  <td className="p-3">{s.variants ? `${s.variants[0].code}–${s.variants[s.variants.length - 1].code}` : secondaryCodeFor(s)}</td>
                  <td className="p-3">{s.forms.F2.tasks} tasks · {s.forms.F2.marks} marks</td>
                  <td className="p-3">{s.forms.F3.tasks} tasks · {s.forms.F3.marks} marks</td>
                  <td className="p-3">{secondaryWeightingLabel(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  )
}
