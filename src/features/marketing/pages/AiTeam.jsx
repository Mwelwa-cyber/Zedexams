import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import PublicFooter from '../../../shared/components/PublicFooter'
import PublicHeader from '../../../shared/components/PublicHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Button from '../../../shared/components/Button'
import Card from '../../../shared/components/Card'
import Icon from '../../../shared/components/Icon'
import {
  Sparkles,
  ShieldCheck,
  CheckCircleIcon,
  BookOpen,
  Users,
  Target,
  Clock,
  PencilLine,
} from '../../../shared/components/icons'

// Public, finance-free presentation of the ZedExams AI company. Everything
// here is hand-written marketing copy — it never reads the treasury, live
// agent state, or any internal data. (The operational view lives behind
// auth at /admin/company.)

function Section({ children, className = '' }) {
  return (
    <section className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>
      {children}
    </section>
  )
}

// How our notes, lessons and quizzes are made. Claims here are read by
// scripts/test-plan-claims.mjs: say only what the code does. AI explanations go
// straight to a learner, so the page must never promise a person sees everything.
const PIPELINE = [
  { icon: PencilLine, name: 'AI', step: 'Helps draft it', body: 'Helps write the lesson, notes or quiz from the Zambian CBC syllabus.' },
  { icon: Target, name: 'Vex', step: 'Checks the quizzes', body: 'On quizzes, helps find wrong answers, grammar mistakes and questions that do not fit the grade.' },
  { icon: CheckCircleIcon, name: 'A human', step: 'Approves it', body: 'A person approves our notes, lessons and quizzes before learners see them.' },
]

const TEAM = [
  {
    label: 'Checking questions',
    icon: Sparkles,
    members: [
      { name: 'Vex', role: 'Quiz checker', body: 'Helps the person making a quiz find wrong answers and grammar mistakes.' },
      { name: 'Qix', role: 'Question checker', body: 'Checks each new question before it can reach our shared question bank.' },
    ],
  },
  {
    label: 'Keeping the site working',
    icon: ShieldCheck,
    members: [
      { name: 'Vigil', role: 'Site monitor', body: 'Checks the site every hour and tells our team when something breaks.' },
      { name: 'Marshal', role: 'Supervisor', body: 'Checks every hour that the other scheduled helpers did their job.' },
    ],
  },
  {
    label: 'Looking after you',
    icon: Users,
    members: [
      { name: 'Echo', role: 'Support', body: 'Sorts the messages you send us and drafts a reply for our team.' },
      { name: 'Posta', role: 'Emails', body: 'Drafts our welcome emails and the ones to people we have not seen for a while.' },
      { name: 'Till', role: 'Payments', body: 'Makes sure every payment is captured and your access is switched on.' },
    ],
  },
]

const TRUST = [
  { icon: BookOpen, title: 'Built on the Zambian CBC', body: 'Our notes, lessons and quizzes follow the official Zambian curriculum.' },
  { icon: CheckCircleIcon, title: 'A person approves', body: 'A person approves our notes, lessons and quizzes before learners see them.' },
  { icon: Sparkles, title: 'When AI answers at once', body: 'When a learner taps Explain this answer, AI writes the answer at once.' },
  { icon: Clock, title: 'Watched 24/7', body: 'Automatic monitors keep the platform healthy day and night.' },
]

export default function AiTeam() {
  const { currentUser } = useAuth()
  return (
    <div className="marketing-page min-h-screen theme-bg theme-text font-body">
      <SeoHelmet
        title="Meet the AI team behind ZedExams"
        description="ZedExams uses a small team of AI helpers, each with one job. A person approves our notes, lessons and quizzes before learners see them."
        path="/company"
      />

      <PublicHeader />

      {/* ── Hero ───────────────────────────────────────────── */}
      <Section className="pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="max-w-3xl">
          <p className="mb-5 inline-flex rounded-full border px-3 py-1.5 text-xs font-extrabold theme-card theme-border theme-text-muted">
            The team behind your CBC content
          </p>
          <h1 className="marketing-hero-title">
            Meet the AI team that helps us make ZedExams.
          </h1>
          <p className="mb-8 mt-6 max-w-2xl text-lg leading-relaxed theme-text-muted">
            Each AI helper has one job. A person approves our notes, lessons and quizzes before
            learners see them. When a learner taps Explain this answer, AI writes the answer at
            once.
          </p>
          <div className="flex flex-wrap gap-3">
            {!currentUser && (
              <Button as={Link} to="/register" variant="primary" size="lg">
                Create a free account
              </Button>
            )}
            <Button as={Link} to="/pricing" variant="secondary" size="lg">
              See pricing
            </Button>
          </div>
        </div>
      </Section>

      {/* ── The pipeline (trust centrepiece) ───────────────── */}
      <Section className="py-12 sm:py-16">
        <div className="mb-10 text-center">
          <p className="theme-accent-text mb-2 text-sm font-black uppercase tracking-wider">How our content is made</p>
          <h2 className="font-display mb-3 text-3xl font-black sm:text-4xl">Three steps.</h2>
          <p className="theme-text-muted mx-auto max-w-2xl text-lg">
            This is how our notes, lessons and quizzes are made.
          </p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-3">
          {PIPELINE.map((s, i) => (
            <li key={s.name}>
              <Card variant="elevated" size="lg" className="flex h-full flex-col">
                <div className="mb-3 flex items-center justify-between">
                  <span
                    className="inline-flex h-11 w-11 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-fg)' }}
                  >
                    <Icon as={s.icon} size="lg" />
                  </span>
                  <span className="theme-text-muted text-xs font-black uppercase tracking-wider">Step {i + 1}</span>
                </div>
                <h3 className="font-display text-lg font-black">{s.step}</h3>
                <p className="theme-accent-text text-sm font-black">{s.name}</p>
                <p className="theme-text-muted mt-1.5 text-sm">{s.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      {/* ── The team ───────────────────────────────────────── */}
      <Section className="py-12 sm:py-16">
        <div className="mb-10 text-center">
          <p className="theme-accent-text mb-2 text-sm font-black uppercase tracking-wider">The roster</p>
          <h2 className="font-display mb-3 text-3xl font-black sm:text-4xl">A specialist for every job.</h2>
          <p className="theme-text-muted mx-auto max-w-2xl text-lg">
            Each helper does one thing, and a person makes the decisions.
          </p>
        </div>
        <div className="space-y-10">
          {TEAM.map((group) => (
            <div key={group.label}>
              <div className="mb-4 flex items-center gap-2.5">
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-fg)' }}
                >
                  <Icon as={group.icon} size="md" />
                </span>
                <h3 className="font-display text-xl font-black">{group.label}</h3>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.members.map((m) => (
                  <Card key={m.name} variant="flat" size="lg" className="h-full">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-lg font-black">{m.name}</h4>
                      <span className="theme-text-muted text-[11px] font-black uppercase tracking-wide">{m.role}</span>
                    </div>
                    <p className="theme-text-muted mt-1.5 text-sm">{m.body}</p>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* ── Why it matters ─────────────────────────────────── */}
      <Section className="py-12 sm:py-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((b) => (
            <Card key={b.title} variant="elevated" size="lg" className="h-full">
              <span
                className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-fg)' }}
              >
                <Icon as={b.icon} size="lg" />
              </span>
              <h3 className="font-display text-base font-black">{b.title}</h3>
              <p className="theme-text-muted mt-1.5 text-sm">{b.body}</p>
            </Card>
          ))}
        </div>
        <p className="theme-text-muted mx-auto mt-8 max-w-2xl text-center text-sm">
          Our agents are powered by Anthropic’s Claude models and a lot of careful Zambian
          engineering. They do the repetitive work, and a person approves our notes, lessons and quizzes.
        </p>
      </Section>

      {/* ── CTA band ───────────────────────────────────────── */}
      <Section className="py-12 sm:py-16">
        <Card variant="hero" size="lg" className="text-center">
          <h2 className="font-display text-2xl font-black text-white sm:text-3xl">Ready to start learning?</h2>
          <p className="mx-auto mt-2 max-w-xl text-white/85">
            Today’s Quiz, past papers, notes and games for Grade 7.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {!currentUser && (
              <Button as={Link} to="/register" variant="primary" size="lg" className="!bg-[color:var(--hero-cta-bg)] !text-[color:var(--hero-cta-text)] hover:!bg-[color:var(--hero-cta-bg)]">
                Create a free account
              </Button>
            )}
            <Button as={Link} to="/teachers" variant="ghost" size="lg" className="border-2 border-white/70 !text-white hover:!bg-white/10">
              For teachers
            </Button>
          </div>
        </Card>
      </Section>

      <PublicFooter />
    </div>
  )
}
