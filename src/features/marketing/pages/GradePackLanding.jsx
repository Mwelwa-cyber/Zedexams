import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { PLANS, PAYMENT_DETAILS } from '../../../engines/payment-engine/subscriptionConfig'
import { captureReferralFromUrl } from '../../../utils/referrals'
import { isNativePlatform } from '../../../utils/runtime'
import { rememberSignupPlan } from '../../../utils/signupPlan'
import Logo from '../../../shared/components/Logo'
import Button from '../../../shared/components/Button'
import SeoHelmet from '../../../shared/components/SeoHelmet'

const UpgradeModal = lazy(() => import('../../subscription').then(m => ({ default: m.UpgradeModal })))

// One row per grade we have a product for. Keys match the URL slug
// (/grade-7, /grade-12) and each gets an explicit <Route> in App.jsx.
// When a grade's content isn't ready we set `available: false` to show
// a "coming soon" page that still collects WhatsApp signups.
//
// Grade 9 was phased out of the Zambian curriculum (ECZ no longer runs
// the Grade 9 exam), so there is no Grade 9 pack — /grade-9 404s, which
// is correct. ECZ exam grades are now Grade 7 and Grade 12.
const GRADE_PACKS = {
  '7': {
    grade: 7,
    title: 'Grade 7 ECZ Exam Pack',
    eyebrow: 'Composite exam · End of Primary',
    monthlyPlanId: 'grade7_monthly',
    termlyPlanId: 'grade7_termly',
    subjects: [
      'English',
      'Mathematics',
      'Integrated Science',
      'Social Studies',
      'Zambian Languages',
    ],
    examMonth: 'October–November',
    available: true,
  },
  '12': {
    grade: 12,
    title: 'Grade 12 ECZ Exam Pack',
    eyebrow: 'School-leaver exam',
    monthlyPlanId: 'grade12_monthly',
    termlyPlanId: null,
    subjects: [
      'English',
      'Mathematics',
      'Sciences (Biology, Chemistry, Physics)',
      'Geography',
      'History',
      'Civic Education',
    ],
    examMonth: 'October–November',
    available: false,
  },
}

const WHAT_YOU_GET = [
  {
    icon: '📖',
    title: 'Topic-by-topic revision notes',
    body: 'Condensed "must know" notes per syllabus topic. Mobile-readable — short paragraphs, clear headers, key definitions highlighted.',
  },
  {
    icon: '📑',
    title: 'Past papers with solutions',
    body: 'Every ECZ past paper from the last 5 years, with step-by-step worked solutions — not just the answer, but how to get there.',
  },
  {
    icon: '✏️',
    title: 'Auto-marked practice quizzes',
    body: '20 questions per topic, three difficulty levels (Recall · Apply · Stretch). Instant marking with explanations on every answer.',
  },
  {
    icon: '🎯',
    title: 'Exam strategy guide',
    body: 'Time management, common traps, paper structure, and a day-before checklist for parents and learners — the practical stuff schools skip.',
  },
]

const FAQ = [
  {
    q: 'How do I pay?',
    a: 'Pick a plan and pay through our secure checkout with Airtel Money, MTN MoMo, Zamtel or a card. Approve the prompt on your phone and your account unlocks instantly — no sending money to a number, no waiting. In the Android app, payment goes through Google Play.',
  },
  {
    q: 'Is this all the subjects?',
    a: 'Yes — every ECZ composite-exam subject is included. English, Maths, Science, Social Studies, and Zambian Languages are all in the pack at no extra cost.',
  },
  {
    q: 'What happens after 30 days?',
    a: 'Your access expires unless you renew. We send a WhatsApp reminder before that happens, and you can renew from your account to keep going. There\'s no auto-renewal — you only pay for the periods you actually want.',
  },
  {
    q: 'Can multiple children share one account?',
    a: 'For now each account is one learner. We\'re working on a Family pack (one payment, multiple learners) — message us on WhatsApp if you want first access when it launches.',
  },
  {
    q: 'My child uses a phone, not a laptop. Does it work?',
    a: 'Yes — ZedExams is built mobile-first. Notes, quizzes, and past papers all work on any smartphone. Save the site to your home screen for one-tap access.',
  },
]

// Android (Google Play) build: payment answers become Play equivalents —
// the app must not describe mobile-money/WhatsApp payment flows (Play policy).
const FAQ_NATIVE = FAQ.map((item) => {
  if (item.q === 'How do I pay?') {
    return {
      q: 'How do I pay in the app?',
      a: 'Pick a plan and confirm in the Google Play purchase sheet — your account unlocks instantly. Manage or cancel anytime from the Play Store.',
    }
  }
  if (item.q === 'What happens after 30 days?') {
    return {
      ...item,
      a: 'Your subscription renews through Google Play unless you cancel. You can manage or cancel it anytime in the Play Store and keep access until the end of the period you paid for.',
    }
  }
  return item
})

function Section({ children, className = '' }) {
  return (
    <section className={`mx-auto w-full max-w-4xl px-5 sm:px-8 ${className}`}>
      {children}
    </section>
  )
}

function ComingSoon({ pack }) {
  return (
    <div className="marketing-page min-h-screen theme-bg theme-text font-body">
      <SeoHelmet
        title={`${pack.title} — Coming soon`}
        description={`The ${pack.title} is in production — message us on WhatsApp to be first in line when it launches.`}
        path={`/grade-${pack.grade}`}
      />
      <Section className="py-16">
        <Link to="/" aria-label="ZedExams home" className="inline-block mb-10"><Logo size="sm" /></Link>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-black uppercase tracking-wider">
          ✦ Coming soon
        </span>
        <h1 className="font-display font-black text-4xl sm:text-5xl mt-4 mb-3">{pack.title}</h1>
        <p className="text-lg theme-text-muted max-w-xl">
          The {pack.title.toLowerCase()} is in production. Message us on WhatsApp and we'll let
          you know the moment it launches — usually a 50% early-bird discount for the first
          week.
        </p>
        <a
          href={`https://wa.me/${PAYMENT_DETAILS.contact.whatsapp.replace(/[^\d]/g, '')}?text=${encodeURIComponent(`Hi! Please let me know when the ${pack.title} launches.`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 mt-6 bg-[#25D366] hover:bg-[#1FBE5C] text-white font-bold px-6 py-3 rounded-2xl"
        >
          💬 Notify me on WhatsApp
        </a>
      </Section>
    </div>
  )
}

// `gradeSlug` is passed explicitly by the per-grade routes in App.jsx
// (React Router v6 can't match a partial dynamic segment like
// `/grade-:slug`). The useParams() fallback keeps the component usable
// from a conventional `:gradeSlug` route too.
export default function GradePackLanding({ gradeSlug: gradeSlugProp } = {}) {
  const params = useParams()
  const gradeSlug = gradeSlugProp ?? params.gradeSlug
  const pack = GRADE_PACKS[gradeSlug]
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Back from sign-up with the pack they had chosen: the checkout opens on it.
  const chosenPlanId = useLocation().state?.planId
  const [showUpgrade, setShowUpgrade] = useState(() => (
    currentUser && pack && [pack.monthlyPlanId, pack.termlyPlanId].includes(chosenPlanId) ? chosenPlanId : false
  ))
  // Android shell: grade packs have no Google Play product (v1) — the CTA
  // opens the Play subscription panel (learner weekly/monthly fallback), so
  // ZMW pack prices and the mobile-money/WhatsApp flow stay off-screen.
  const native = isNativePlatform()

  // Capture ?ref=ABC12345 → localStorage so the eventual /register
  // flow writes user.referredBy. Same helper the /register page
  // uses, so a learner who lands here via a friend's share link and
  // signs up later still triggers the referral credit when their
  // grant lands. Runs once per mount; no-op if no ref or already
  // signed in (existing users can't re-attribute).
  useEffect(() => {
    if (currentUser) return
    captureReferralFromUrl(searchParams)
  }, [currentUser, searchParams])

  if (!pack) return <Navigate to="/pricing" replace />
  if (!pack.available) return <ComingSoon pack={pack} />

  const monthly = PLANS[pack.monthlyPlanId]
  const termly = pack.termlyPlanId ? PLANS[pack.termlyPlanId] : null

  function handleStart(planId) {
    if (!currentUser) {
      rememberSignupPlan({ role: 'learner', planId })
      navigate(`/register?intent=upgrade&plan=${planId}`)
      return
    }
    setShowUpgrade(planId)
  }

  return (
    <>
      <SeoHelmet
        title={`${pack.title} — K${monthly.priceZMW}/month`}
        description={`Grade ${pack.grade} ECZ revision pack — notes, past papers, practice quizzes & exam strategy. Pay K${monthly.priceZMW} by Mobile Money or card — unlocks instantly.`}
        path={`/grade-${pack.grade}`}
      />
      <div className="marketing-page min-h-screen theme-bg theme-text font-body">
        {/* Nav */}
        <header className="sticky top-0 z-30 backdrop-blur-md bg-[color:var(--bg)]/85 border-b theme-border">
          <Section className="flex items-center justify-between py-3">
            <Link to="/" aria-label="ZedExams home"><Logo size="sm" /></Link>
            <nav className="flex items-center gap-2">
              <Button as={Link} to="/pricing" variant="ghost" size="sm">All plans</Button>
              {!currentUser && <Button as={Link} to="/login" variant="ghost" size="sm">Sign in</Button>}
            </nav>
          </Section>
        </header>

        {/* Hero */}
        <Section className="pt-12 pb-10 sm:pt-16">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8860B] text-white px-3 py-1 text-xs font-black uppercase tracking-wider">
            ✦ {pack.eyebrow}
          </span>
          <h1 className="font-display font-black tracking-tight text-4xl sm:text-5xl lg:text-6xl leading-[1.05] mt-5 mb-4">
            {pack.title}
          </h1>
          <p className="text-lg theme-text-muted max-w-2xl mb-8">
            Everything your Grade {pack.grade} needs to walk into the {pack.examMonth} ECZ exam ready:
            condensed notes, past papers with worked solutions, auto-marked quizzes, and an exam
            strategy guide. Built by Zambian teachers, syllabus-aligned, mobile-first.
          </p>

          {/* Price cards */}
          {native ? (
            // Android: one CTA card, priced by Google Play at checkout.
            <div className="theme-card rounded-2xl border-2 theme-border p-6">
              <p className="text-xs uppercase tracking-wider theme-text-muted font-bold">Premium access</p>
              <p className="text-2xl font-black theme-text mt-1">Billed through Google Play</p>
              <p className="text-sm theme-text-muted mt-2">Choose a plan on the next screen — manage or cancel anytime in the Play Store.</p>
              <Button variant="primary" size="lg" fullWidth className="mt-4" onClick={() => handleStart(pack.monthlyPlanId)}>
                Get started
              </Button>
            </div>
          ) : (
            <>
              <div className={`grid gap-4 ${termly ? 'sm:grid-cols-2' : ''}`}>
                <div className="theme-card rounded-2xl border-2 theme-border p-6 hover:border-[#B8860B] transition-colors">
                  <p className="text-xs uppercase tracking-wider theme-text-muted font-bold">{monthly.tagline}</p>
                  <p className="text-4xl font-black theme-text mt-1">K{monthly.priceZMW}<span className="text-base font-bold theme-text-muted"> / 30 days</span></p>
                  <p className="text-sm theme-text-muted mt-2">Pay once. No auto-renewal. Cancel just by not topping up.</p>
                  <Button variant="primary" size="lg" fullWidth className="mt-4" onClick={() => handleStart(pack.monthlyPlanId)}>
                    Get the pack · K{monthly.priceZMW}
                  </Button>
                </div>
                {termly && (
                  <div className="bg-gradient-to-br from-[#0B1A2C] to-[#1F3A5F] text-white rounded-2xl p-6 relative">
                    <span className="absolute -top-2 right-4 bg-[#F4E4BC] text-[#0B1A2C] text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-full">
                      Save K{(monthly.priceZMW * 3) - termly.priceZMW}
                    </span>
                    <p className="text-xs uppercase tracking-wider text-white/70 font-bold">{termly.tagline}</p>
                    <p className="text-4xl font-black mt-1">K{termly.priceZMW}<span className="text-base font-bold text-white/70"> / 90 days</span></p>
                    <p className="text-sm text-white/80 mt-2">Locks in the full exam run-up. Best for parents who want to pay once and forget.</p>
                    <Button variant="primary" size="lg" fullWidth className="mt-4 bg-white !text-[#0B1A2C] hover:bg-white" onClick={() => handleStart(pack.termlyPlanId)}>
                      Get the term · K{termly.priceZMW}
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-xs theme-text-muted mt-4 text-center">
                Airtel Money, MTN MoMo, Zamtel or card · Approve on your phone · Unlocks instantly
              </p>
            </>
          )}
        </Section>

        {/* What's inside */}
        <Section className="py-12">
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-2">What's inside</h2>
          <p className="theme-text-muted mb-8 max-w-xl">
            {native
              ? 'Four things, all included — no add-ons, no upsells.'
              : `Four things, all included at the K${monthly.priceZMW} price — no add-ons, no upsells.`}
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            {WHAT_YOU_GET.map((item) => (
              <div key={item.title} className="theme-card border theme-border rounded-2xl p-5">
                <div className="text-3xl mb-3" aria-hidden="true">{item.icon}</div>
                <h3 className="font-display font-bold text-lg mb-1">{item.title}</h3>
                <p className="text-sm theme-text-muted leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </Section>

        {/* Subjects covered */}
        <Section className="py-12">
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-2">Every subject covered</h2>
          <p className="theme-text-muted mb-6">All {pack.subjects.length} ECZ composite-exam subjects in one pack.</p>
          <div className="flex flex-wrap gap-2">
            {pack.subjects.map((subject) => (
              <span key={subject} className="inline-flex items-center gap-1.5 theme-card border-2 theme-border rounded-full px-4 py-2 text-sm font-bold theme-text">
                ✓ {subject}
              </span>
            ))}
          </div>
        </Section>

        {/* How it works */}
        <Section className="py-12">
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-6">How it works</h2>
          <div className="space-y-4">
            {(native
              ? [
                  { n: 1, h: 'Pick a plan', b: 'Choose the plan that fits — Google Play shows the price before you confirm.' },
                  { n: 2, h: 'Subscribe with Google Play', b: 'Confirm in the Google Play purchase sheet. Secure, instant, no forms.' },
                  { n: 3, h: 'Start studying', b: 'Your account unlocks immediately — notes, quizzes and past papers are ready.' },
                ]
              : [
                  { n: 1, h: 'Pick a plan', b: termly ? `K${monthly.priceZMW} monthly or K${termly.priceZMW} for a whole term.` : `K${monthly.priceZMW} for 30 days.` },
                  { n: 2, h: 'Enter your number', b: 'Pay in our secure checkout with Airtel Money, MTN MoMo or Zamtel, or use a card.' },
                  { n: 3, h: 'Approve on your phone', b: 'Enter your PIN on the prompt your network sends. There is no number to send money to.' },
                  { n: 4, h: 'Start studying', b: 'The pack unlocks as soon as the payment goes through.' },
                ]
            ).map((step) => (
              <div key={step.n} className="theme-card border theme-border rounded-2xl p-4 flex gap-4 items-start">
                <span className="flex-shrink-0 grid place-items-center w-10 h-10 rounded-full bg-[#B8860B] text-white font-black">
                  {step.n}
                </span>
                <div>
                  <h3 className="font-bold theme-text">{step.h}</h3>
                  <p className="text-sm theme-text-muted">{step.b}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* FAQ */}
        <Section className="py-12">
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-6">Common questions</h2>
          <div className="space-y-3">
            {(native ? FAQ_NATIVE : FAQ).map((item) => (
              <details key={item.q} className="theme-card border theme-border rounded-2xl px-5 py-4 [&[open]]:border-[#B8860B]">
                <summary className="cursor-pointer list-none font-bold text-base flex items-center justify-between gap-4">
                  <span>{item.q}</span>
                  <span className="text-2xl theme-text-muted leading-none">
                    <span className="group-open:hidden">+</span>
                  </span>
                </summary>
                <p className="mt-3 text-sm theme-text-muted leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* Footer CTA */}
        <Section className="py-12">
          <div className="bg-gradient-to-br from-[#0B1A2C] to-[#1F3A5F] text-white rounded-3xl p-8 text-center">
            <h3 className="font-display font-black text-3xl mb-2">Ready to start?</h3>
            <p className="text-white/80 mb-6 max-w-md mx-auto">
              {native
                ? 'Unlimited access while you’re subscribed — billed securely through Google Play.'
                : `K${monthly.priceZMW}, paid once, 30 days of unlimited access. No card needed.`}
            </p>
            <Button variant="primary" size="lg" className="bg-[#F4E4BC] !text-[#0B1A2C] hover:bg-white" onClick={() => handleStart(pack.monthlyPlanId)}>
              {native ? 'Get started' : `Get the ${pack.title} → K${monthly.priceZMW}`}
            </Button>
          </div>
        </Section>

        {/* Footer */}
        <footer className="border-t theme-border mt-6">
          <Section className="py-6 text-xs theme-text-muted flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
            <span>© 2026 ZedExams · Made in Lusaka 🇿🇲</span>
            <span className="flex items-center gap-4">
              <Link to="/terms" className="hover:theme-text">Terms</Link>
              <Link to="/privacy" className="hover:theme-text">Privacy</Link>
              <Link to="/pricing" className="hover:theme-text">All plans</Link>
            </span>
          </Section>
        </footer>
      </div>

      {showUpgrade && (
        <Suspense fallback={null}>
          <UpgradeModal
            portal="learner"
            planIds={[pack.monthlyPlanId, pack.termlyPlanId].filter(Boolean)}
            defaultPlanId={showUpgrade}
            onClose={() => setShowUpgrade(false)}
          />
        </Suspense>
      )}
    </>
  )
}
