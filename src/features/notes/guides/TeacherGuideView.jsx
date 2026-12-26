/**
 * TeacherGuideView — one Teacher's Guide, as shown on /teacher/notes-guides
 * (Books & Guides), where only admins see the guides since 2026-12-26.
 *
 * Layout, top to bottom: what learners can do by the end and the big ideas;
 * a plan for each period (chosen with the Period chips, plus an All answers
 * view); Zambian examples and common mix-ups. The "At a glance" card sits
 * beside the plan on a wide screen and after it on a phone, so a teacher in
 * class meets the lesson first.
 *
 * `paper` is the page picked on Books & Guides (plain, lines or squares,
 * the learner reader's ids). On lines and squares the guide's cards become
 * exercise-book sheets and each line of their text sits on a rule
 * (teacherGuides.css, `.tng-guide[data-paper]`); plain is the page as it was.
 *
 * Learner notes and their quizzes are on the learner side only, so a guide has
 * no button to either; it keeps its own list of the quiz's answers.
 * `learnerReady` is false for a held guide (guideIndex.js HELD_KEYS): its note
 * is not open to learners yet, so the quiz line does not offer a quiz learners
 * have. `onOpenNote` is given on a held guide only, and adds a button to the
 * first version of the note.
 *
 * Read-only: the guide is handed in by the page and nothing is written.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { lessonPlanLink } from '../../../shared/utils/lessonPlanLink'
import { guideTiming } from './guideCore'

function Lines({ items, className }) {
  return (
    <ul className={className}>
      {(items || []).map((line, i) => <li key={i}>{line}</li>)}
    </ul>
  )
}

function Period({ period }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="tng-muted text-xs font-bold uppercase tracking-wider">{period.label}</div>
        <h3 className="text-xl font-bold">{period.title}</h3>
      </div>

      <div className="tng-box tng-box-info">
        <div className="tng-box-head">Background for you <span className="tng-muted font-medium">· read before the lesson</span></div>
        <Lines items={period.background} className="mt-1 text-[14.5px]" />
      </div>

      <ol className="flex flex-col gap-2.5" style={{ listStyle: 'none', padding: 0 }}>
        {(period.steps || []).map((step, i) => (
          <li key={i} className="tng-step" style={{ margin: 0 }}>
            <div className="tng-step-when">
              <div className="font-bold">{step.when}</div>
              {step.mins ? <div className="tng-muted text-[12.5px]">{step.mins}</div> : null}
            </div>
            <div>{step.what}</div>
          </li>
        ))}
      </ol>

      <div className="tng-two">
        <div className="tng-box">
          <div className="tng-box-head">What to say</div>
          {(period.say || []).map((line, i) => <p key={i} className="tng-say text-[14.5px]">“{line}”</p>)}
        </div>
        <div className="tng-box">
          <div className="tng-box-head">Questions to ask, with answers</div>
          {(period.ask || []).map((item, i) => (
            <p key={i} className="mt-2 text-[14.5px]">
              <b>{item.q}</b><br />
              <span className="tng-answer" style={{ fontWeight: 500 }}>{item.a}</span>
            </p>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-[14px]" style={{ border: '1px solid var(--zt-line)' }}>
        <div className="tng-activity-head">
          Activity: {period.activity?.title} <span className="tng-muted font-medium">· answers beside each one</span>
        </div>
        <table className="tng-table">
          <tbody>
            {(period.activity?.rows || []).map((row, i) => (
              <tr key={i}><td>{row.q}</td><td className="tng-answer">{row.a}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="tng-two">
        <div className="tng-box tng-box-good">
          <div className="tng-box-head">Exit question</div>
          <p>{period.exit?.q}</p>
          <p className="mt-1.5 text-sm"><b>A good answer:</b> {period.exit?.a}</p>
        </div>
        <div className="tng-box tng-box-warn">
          <div className="tng-box-head">If most get it wrong</div>
          <p>{period.reteach}</p>
        </div>
        <div className="tng-box">
          <div className="tng-box-head">Help: for learners who are behind</div>
          <p>{period.help}</p>
        </div>
        <div className="tng-box">
          <div className="tng-box-head">Stretch: for fast finishers</div>
          <p>{period.stretch}</p>
        </div>
      </div>

      {Array.isArray(period.care) && period.care.length ? (
        <div className="tng-box tng-box-care">
          <div className="tng-box-head">Teach this part with care</div>
          <Lines items={period.care} className="mt-1" />
        </div>
      ) : null}
    </div>
  )
}

function Answers({ answers }) {
  const quiz = answers?.quiz || []
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="text-base font-bold">Practice quiz ({quiz.length} questions)</h3>
        <div className="mt-2 grid gap-x-5 gap-y-1.5 text-[14.5px] sm:grid-cols-2 lg:grid-cols-3">
          {quiz.map((q, i) => <div key={i}><b>{i + 1}. {q.letter}</b> {q.text}</div>)}
        </div>
      </div>
      {answers?.sectionChecks?.length ? (
        <div>
          <h3 className="text-base font-bold">Check yourself (in the note)</h3>
          <ol className="tng-columns mt-1.5 text-[14.5px]">
            {answers.sectionChecks.map((line, i) => <li key={i}>{line}</li>)}
          </ol>
        </div>
      ) : null}
      {answers?.quickChecks?.length ? (
        <div>
          <h3 className="text-base font-bold">Quick check (in the note)</h3>
          <ol className="tng-columns mt-1.5 text-[14.5px]">
            {answers.quickChecks.map((line, i) => <li key={i}>{line}</li>)}
          </ol>
        </div>
      ) : null}
    </div>
  )
}

const PAPERS = ['plain', 'lines', 'squares']

export default function TeacherGuideView({ guide, onOpenNote = null, paper = 'plain', learnerReady = true, curriculum = '' }) {
  const [view, setView] = useState(0) // a period index, or 'answers'
  const { periods, minutes } = guideTiming(guide)
  const plan = guide?.periods || []
  const current = view === 'answers' ? null : plan[view] || plan[0]
  const quizCount = guide?.answers?.quiz?.length || 0

  return (
    <div
      className="tng-guide flex flex-col gap-5 xl:flex-row xl:items-start"
      data-paper={PAPERS.includes(paper) ? paper : 'plain'}
      data-testid="guide-paper"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <section className="tng-card tng-two p-5">
          <div>
            <h2 className="mb-2 text-base font-bold">By the end, learners can</h2>
            <Lines items={guide.outcomes} />
          </div>
          <div>
            <h2 className="mb-2 text-base font-bold">Big ideas for you</h2>
            <Lines items={guide.bigIdeas} />
          </div>
        </section>

        <section className="tng-card p-5" aria-label="Lesson plan">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Lesson plan, period by period</h2>
            <div role="tablist" aria-label="Choose a period" className="flex flex-wrap gap-1.5">
              {plan.map((p, i) => (
                <button
                  key={i} type="button" role="tab" className="tng-chip"
                  aria-selected={view === i} onClick={() => setView(i)}
                >
                  {p.label || `Period ${i + 1}`}
                </button>
              ))}
              <button
                type="button" role="tab" className="tng-chip"
                aria-selected={view === 'answers'} onClick={() => setView('answers')}
              >
                All answers
              </button>
            </div>
          </div>
          <div className="mt-4" role="tabpanel">
            {current ? <Period period={current} /> : <Answers answers={guide.answers} />}
          </div>
        </section>

        <section className="tng-two" style={{ gap: 18 }}>
          <div className="tng-card p-5">
            <h2 className="text-base font-bold">Zambian examples to use</h2>
            <Lines items={guide.examples} className="mt-1.5" />
          </div>
          <div className="tng-card p-5">
            <h2 className="text-base font-bold">Watch for these mix-ups</h2>
            {(guide.mixups || []).map((m, i) => (
              <p key={i} className="mt-2 text-[14.5px]">
                <span className="tng-wrong">“{m.wrong}”</span><br />{m.right}
              </p>
            ))}
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 xl:w-[320px] xl:flex-none">
        <div className="tng-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">At a glance</h2>
            <span className="tng-badge">Teachers only</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="tng-stat"><b>{periods}</b><span>periods</span></div>
            <div className="tng-stat"><b>{minutes}</b><span>min each</span></div>
            <div className="tng-stat"><b>{quizCount}</b><span>quiz Qs</span></div>
          </div>
          <div className="mt-4 text-sm font-bold">Key words</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(guide.keyWords || []).map((w) => <span key={w} className="tng-word">{w}</span>)}
          </div>
          <div className="mt-4 text-sm font-bold">You'll need</div>
          <Lines items={guide.needs} className="mt-1 text-sm" />
        </div>

        <div className="tng-card flex flex-col gap-2.5 p-5">
          <h2 className="text-base font-bold">On ZedExams</h2>
          {onOpenNote ? (
            <button type="button" className="tng-btn" onClick={onOpenNote}>Read the first version of the note</button>
          ) : null}
          <Link
            to={lessonPlanLink({
              grade: guide.grade, subject: guide.subject, topic: guide.title.replace(/^\d+(\.\d+)*\s+/, ''), curriculum,
            })}
            className="tng-btn tng-btn-primary"
          >
            Make a lesson plan
          </Link>
          <p className="tng-muted text-[13px]">
            {learnerReady
              ? `Learners have a practice quiz of ${quizCount} questions on this topic. Its answers are under All answers.`
              : `Learners can't take this topic's practice quiz on ZedExams yet. Its ${quizCount} answers are under All answers.`}
          </p>
        </div>
      </aside>
    </div>
  )
}
