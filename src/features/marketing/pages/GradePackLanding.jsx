import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getGradeSubjects } from '../../../config/curriculum'
import { PLANS, daysUntilExpiry } from '../../../engines/payment-engine/subscriptionConfig'
import { LEARNER_TRIAL_DAYS, learnerTrialState } from '../../../services/entitlements/learnerTrial'
import { toDate } from '../../../services/entitlements/planState'
import { whatsAppHelpUrl } from '../../../shared/utils/whatsAppHelpCore'
import { captureReferralFromUrl } from '../../../utils/referrals'
import { isNativePlatform } from '../../../utils/runtime'
import { rememberSignupPlan } from '../../../utils/signupPlan'
import PublicFooter from '../../../shared/components/PublicFooter'
import PublicHeader from '../../../shared/components/PublicHeader'
import Button from '../../../shared/components/Button'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { hasGrade7Notes } from '../lib/gradeNotes'

const UpgradeModal = lazy(() => import('../../subscription').then(m => ({ default: m.UpgradeModal })))

// One row per grade page. Grade 7 sells Premium Monthly, the plan sold
// everywhere else; its own dearer pack left sale on 2026-12-24 (owner).
// Keys match the URL slug (/grade-7, /grade-12) and each gets an explicit <Route> in App.jsx.
// When a grade's content isn't ready we set `available: false` to show
// a "coming soon" page that still collects WhatsApp signups.
//
// Grade 9 was phased out of the Zambian curriculum (ECZ no longer runs
// the Grade 9 exam), so there is no Grade 9 page — /grade-9 404s, which
// is correct. ECZ exam grades are now Grade 7 and Grade 12.
const GRADE_PACKS = {
  '7': {
    grade: 7,
    title: 'Grade 7 ECZ exam revision',
    eyebrow: 'Composite exam · End of Primary',
    planId: 'monthly',
    // The subjects a Grade 7 learner really finds in the app.
    subjects: getGradeSubjects(7).map((s) => s.label),
    examMonth: 'October–November',
    available: true,
  },
  '12': {
    grade: 12,
    title: 'Grade 12 ECZ Exam Pack',
    eyebrow: 'School-leaver exam',
    planId: 'grade12_monthly',
    examMonth: 'October–November',
    available: false,
  },
}

// Only what is really there. scripts/test-plan-claims.mjs reads this page.
const WHAT_YOU_GET = [
  {
    icon: '📖',
    title: 'Notes, right to the end',
    body: 'Short notes for each topic, with pictures and quick checks. They read well on a phone.',
  },
  {
    icon: '🔊',
    title: 'Listen to notes',
    body: 'Hear a note read aloud and follow the words on the screen.',
  },
  {
    icon: '📑',
    title: 'Past paper quizzes',
    body: 'Real ECZ past papers turned into quizzes. Answer every question in each one and see what you got right and wrong.',
  },
  {
    icon: '⏱️',
    title: 'Exam mode',
    body: 'Do a whole paper against the clock, then see your score and the topics to work on.',
  },
]

const FAQ = [
  {
    q: 'How do I pay?',
    a: 'Press Get Premium and pay through our secure checkout with Airtel Money, MTN MoMo or Zamtel. Approve the prompt on your phone and your account unlocks instantly — no sending money to a number, no waiting. In the Android app, payment goes through Google Play.',
  },
  {
    q: 'Is this all the subjects?',
    a: `One price opens every Grade 7 subject we have: ${getGradeSubjects(7).map((s) => s.label).join(', ')}. We are still adding notes and papers, so some subjects have more than others. Zambian Languages are not on ZedExams yet.`,
  },
  {
    q: 'What happens after 30 days?',
    a: 'Your access ends unless you renew. ZedExams reminds you in the app before that happens. There is no auto-renewal, so you only pay for the time you want. Your scores and progress stay in your account.',
  },
  {
    q: 'Can multiple children share one account?',
    a: 'No. Each account is for one learner, so the scores and weak topics on it are really theirs.',
  },
  {
    q: 'My child uses a phone, not a laptop. Does it work?',
    a: 'Yes. Notes, quizzes and past papers all work on a phone. Save the site to the home screen to open it with one tap.',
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
        description={`The ${pack.title} is not open yet. Message us on WhatsApp and we will tell you when it is.`}
        path={`/grade-${pack.grade}`}
        noIndex
      />
      <PublicHeader />
      <Section className="py-16">
        <span className="flex w-fit items-center gap-1.5 rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-black uppercase tracking-wider">
          ✦ Coming soon
        </span>
        <h1 className="font-display font-black text-4xl sm:text-5xl mt-4 mb-3">{pack.title}</h1>
        <p className="text-lg theme-text-muted max-w-xl">
          We have not finished the {pack.title} yet. Message us on WhatsApp and we will tell
          you when it opens.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href={whatsAppHelpUrl(`Hi! Please let me know when the ${pack.title} opens.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#0B7A3E] px-6 py-3 font-bold text-white hover:bg-[#096333]"
          >
            💬 Tell me on WhatsApp
          </a>
          <Button as={Link} to="/papers" variant="secondary" size="lg">
            See our past papers
          </Button>
        </div>
      </Section>
      <PublicFooter />
    </div>
  )
}

/** What this account can do here: buy, add days, or nothing on this page. */
function buyingState({ currentUser, userProfile, isAdmin }) {
  if (isAdmin) return { kind: 'admin' }
  if (userProfile?.role === 'teacher') return { kind: 'teacher' }
  if (currentUser && daysUntilExpiry(userProfile)) {
    const until = toDate(userProfile.subscriptionExpiry)
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    return { kind: 'running', until }
  }
  return { kind: 'buy' }
}

// `gradeSlug` is passed explicitly by the per-grade routes in App.jsx
// (React Router v6 can't match a partial dynamic segment like
// `/grade-:slug`). The useParams() fallback keeps the component usable
// from a conventional `:gradeSlug` route too.
export default function GradePackLanding({ gradeSlug: gradeSlugProp } = {}) {
  const params = useParams()
  const gradeSlug = gradeSlugProp ?? params.gradeSlug
  const pack = GRADE_PACKS[gradeSlug]
  const { currentUser, userProfile, isAdmin } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [showUpgrade, setShowUpgrade] = useState(false)
  // Android shell: the CTA opens the Play subscription panel, so ZMW prices
  // and the mobile-money flow stay off-screen.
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

  const plan = PLANS[pack.planId]
  const buying = buyingState({ currentUser, userProfile, isAdmin })
  const canBuy = buying.kind === 'buy' || buying.kind === 'running'
  const showTrial = buying.kind === 'buy' && (!currentUser || learnerTrialState(userProfile)?.state === 'offer')
  const buyLabel = native
    ? (buying.kind === 'running' ? 'See plans' : 'Get started')
    : (buying.kind === 'running' ? `Add 30 days · K${plan.priceZMW}` : `Get Premium · K${plan.priceZMW}`)

  // Signed out, the choice waits through sign-up and SignupPlanReturn opens the
  // checkout on it.
  function handleStart() {
    if (!currentUser) {
      rememberSignupPlan({ role: 'learner', planId: pack.planId })
      navigate(`/register?intent=upgrade&plan=${pack.planId}`)
      return
    }
    setShowUpgrade(true)
  }

  return (
    <>
      <SeoHelmet
        title={`${pack.title} — K${plan.priceZMW}/month`}
        description={`Grade ${pack.grade} ECZ exam revision: notes, past paper quizzes, exam mode and practice quizzes. Pay K${plan.priceZMW} by mobile money and it opens straight away.`}
        path={`/grade-${pack.grade}`}
      />
      <div className="marketing-page min-h-screen theme-bg theme-text font-body">
        <PublicHeader />

        {/* Hero */}
        <Section className="pt-12 pb-10 sm:pt-16">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8A6508] text-white px-3 py-1 text-xs font-black uppercase tracking-wider">
            ✦ {pack.eyebrow}
          </span>
          <h1 className="font-display font-black tracking-tight text-4xl sm:text-5xl lg:text-6xl leading-[1.05] mt-5 mb-4">
            {pack.title}
          </h1>
          <p className="text-lg theme-text-muted max-w-2xl mb-8">
            Get ready for the {pack.examMonth} ECZ exam: notes for each topic, past papers you can
            take as quizzes, and exam mode with a clock. It all works on a phone.
          </p>

          {/* Price cards. A learner plan opens nothing on a teacher or admin
              account, so neither is offered one (the server refuses it too). */}
          {!canBuy ? (
            <div className="max-w-xl theme-card rounded-2xl border-2 theme-border p-6">
              <p className="text-xl font-black theme-text">
                {buying.kind === 'teacher' ? 'You are signed in as a teacher.' : 'You are signed in as an admin.'}
              </p>
              <p className="mt-2 text-sm theme-text-muted">
                This plan is for learners. A learner buys it from their own account.
              </p>
              {buying.kind === 'teacher' && (
                <Button as={Link} to="/teacher/subscription" variant="primary" size="lg" fullWidth className="mt-4">
                  See teacher plans
                </Button>
              )}
            </div>
          ) : native ? (
            // Android: one CTA card, priced by Google Play at checkout.
            <div className="theme-card rounded-2xl border-2 theme-border p-6">
              <p className="text-xs uppercase tracking-wider theme-text-muted font-bold">Premium access</p>
              <p className="text-2xl font-black theme-text mt-1">Billed through Google Play</p>
              {buying.until && <p className="mt-2 font-bold theme-text">You have Premium until {buying.until}.</p>}
              <p className="text-sm theme-text-muted mt-2">Choose a plan on the next screen — manage or cancel anytime in the Play Store.</p>
              <Button variant="primary" size="lg" fullWidth className="mt-4" onClick={handleStart}>
                {buyLabel}
              </Button>
            </div>
          ) : (
            <div className="max-w-xl">
              <div className="theme-card rounded-2xl border-2 theme-border p-6 hover:border-[#B8860B] transition-colors">
                <p className="text-xs uppercase tracking-wider theme-text-muted font-bold">Premium Monthly</p>
                <p className="text-4xl font-black theme-text mt-1">K{plan.priceZMW}<span className="text-base font-bold theme-text-muted"> / 30 days</span></p>
                {buying.until && <p className="mt-2 font-bold theme-text">You have Premium until {buying.until}.</p>}
                <p className="text-sm theme-text-muted mt-2">Pay once. No auto-renewal. Cancel just by not topping up.</p>
                <Button variant="primary" size="lg" fullWidth className="mt-4" onClick={handleStart}>
                  {buyLabel}
                </Button>
              </div>
              <p className="text-xs theme-text-muted mt-4 text-center">
                Airtel Money, MTN MoMo or Zamtel · Approve on your phone · Unlocks instantly
              </p>
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button as={Link} to="/papers" variant="secondary" size="lg">Try a past paper free</Button>
            {showTrial && (
              <p className="text-sm theme-text-muted">
                You can also try {LEARNER_TRIAL_DAYS === 1 ? 'one free day' : `${LEARNER_TRIAL_DAYS} free days`} first.
              </p>
            )}
          </div>
        </Section>

        {/* What's inside */}
        <Section className="py-12">
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-2">What's inside</h2>
          <p className="theme-text-muted mb-8 max-w-xl">
            {native
              ? 'One plan opens all of this, and every quiz and game too.'
              : `K${plan.priceZMW} opens all of this, and every quiz and game too.`}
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
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-2">Grade {pack.grade} subjects</h2>
          <p className="theme-text-muted mb-6">One plan opens them all. We keep adding notes and papers.</p>
          <div className="flex flex-wrap gap-2">
            {pack.subjects.map((subject) => (
              <span key={subject} className="inline-flex flex-wrap items-center gap-x-1.5 theme-card border-2 theme-border rounded-3xl px-4 py-2 text-sm font-bold theme-text">
                {hasGrade7Notes(subject)
                  ? <>✓ {subject}</>
                  : <>{subject} <span className="font-normal theme-text-muted">past papers now, notes coming</span></>}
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
                  { n: 1, h: 'Get Premium', b: `Premium Monthly is K${plan.priceZMW} for 30 days.` },
                  { n: 2, h: 'Enter your number', b: 'Pay in our secure checkout with Airtel Money, MTN MoMo or Zamtel.' },
                  { n: 3, h: 'Approve on your phone', b: 'Enter your PIN on the prompt your network sends. There is no number to send money to.' },
                  { n: 4, h: 'Start studying', b: 'Everything unlocks as soon as the payment goes through.' },
                ]
            ).map((step) => (
              <div key={step.n} className="theme-card border theme-border rounded-2xl p-4 flex gap-4 items-start">
                <span className="flex-shrink-0 grid place-items-center w-10 h-10 rounded-full bg-[#8A6508] text-white font-black">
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
              <details key={item.q} className="group theme-card border theme-border rounded-2xl px-5 py-4 [&[open]]:border-[#B8860B]">
                <summary className="cursor-pointer list-none font-bold text-base flex items-center justify-between gap-4">
                  <span>{item.q}</span>
                  <span className="text-2xl theme-text-muted leading-none">
                    <span className="group-open:hidden">+</span>
                    <span className="hidden group-open:inline">–</span>
                  </span>
                </summary>
                <p className="mt-3 text-sm theme-text-muted leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* Footer CTA */}
        {canBuy && <Section className="py-12">
          <div className="bg-gradient-to-br from-[#0B1A2C] to-[#1F3A5F] text-white rounded-3xl p-8 text-center">
            <h3 className="font-display font-black text-3xl mb-2">Ready to start?</h3>
            <p className="text-white/80 mb-6 max-w-md mx-auto">
              {native
                ? 'Everything stays open while you’re subscribed — billed securely through Google Play.'
                : `K${plan.priceZMW}, paid once, 30 days with everything open. Pay by mobile money.`}
            </p>
            <Button variant="primary" size="lg" onClick={handleStart}>
              {buyLabel}
            </Button>
          </div>
        </Section>}

        <PublicFooter />
      </div>

      {showUpgrade && (
        <Suspense fallback={null}>
          <UpgradeModal
            portal="learner"
            planIds={native ? ['weekly', 'monthly'] : [pack.planId]}
            defaultPlanId={pack.planId}
            onClose={() => setShowUpgrade(false)}
          />
        </Suspense>
      )}
    </>
  )
}
