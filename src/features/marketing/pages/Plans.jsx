import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import PublicFooter from '../../../shared/components/PublicFooter'
import PublicHeader from '../../../shared/components/PublicHeader'
import Button from '../../../shared/components/Button'
import Card from '../../../shared/components/Card'
import SeoHelmet from '../../../shared/components/SeoHelmet'
// Prices live in src/config/teacherPlanPricing.js so /pricing and the
// /teachers landing can never drift apart on the numbers.
import { PLAN_PRICES } from '../../../config/teacherPlanPricing'
// Learner prices come from the LADDER (src/config/plans.js) rather than being
// typed again here. That module is joined to the checkout catalogue by
// `checkoutPlanId`, so a rung this page advertises is provably one Lenco can
// charge for — a hard-coded "K15" on a marketing page is a number nobody
// reconciles until a learner taps it and pays the wrong amount.
import { getPlan } from '../../../config/plans'
import { isPendingLearnerGrade } from '../../../config/curriculum'
// The free lesson-plan allowance is read from the catalogue the server meters
// against, so the card and the comparison table cannot print two different
// numbers again (they did: 8 on the card, 2 in the table, 8 enforced).
import { PLAN_LIMITS, STARTER_DOWNLOAD_DAYS, STARTER_PAPERS } from '../../../engines/payment-engine/teacherPlans'
import { FREE_TEACHER_PAPERS } from '../lib/freeTeacherPlan'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import { resolveSubscriptionStatus, runningPlanNote } from '../../../engines/payment-engine/subscriptionStatus'
import { LEARNER_TRIAL_DAYS } from '../../../services/entitlements/learnerTrial'
import { isNativePlatform } from '../../../utils/runtime'
import { clearSignupPlan, rememberSignupPlan } from '../../../utils/signupPlan'
import usePlayPrices from '../lib/usePlayPrices'

const UpgradeModal = lazy(() => import('../../subscription').then(m => ({ default: m.UpgradeModal })))

const FAQ = [
  {
    q: 'What happens when I hit my monthly limit?',
    a: "Your plan keeps everything you've already made — nothing gets locked. You can either wait for the reset on the 1st of next month, upgrade for instant unlock, or pay K25 for one extra document if you only need one more.",
  },
  {
    q: 'Can I pay with Mobile Money?',
    a: "Yes — Airtel Money, MTN MoMo and Zamtel Money all work on the ZedExams website. Choose your plan, pay securely through our checkout, and your account unlocks instantly — no sending money to a number, no waiting. There's no auto-renewal either: you only pay for the period you choose. In the Android app, payment goes through Google Play instead.",
  },
  {
    q: 'Can I cancel anytime?',
    a: "There's nothing to cancel on the website: plans are paid in advance and don't renew by themselves. When your period ends you fall back to Free — your saved work stays.",
  },
  {
    q: 'Can I try it free first?',
    a: `Yes. Teachers can make ${FREE_TEACHER_PAPERS} with AI before paying, once per teacher. That is in total: no days are counted, and the downloads stay open until ${STARTER_DOWNLOAD_DAYS} days after the last one. Learners who have never had a paid plan can start a free ${LEARNER_TRIAL_DAYS}-day trial that unlocks everything. Either one starts only when you tap to start it, and nothing is charged. After it you go back to Free and keep what you made.`,
  },
  {
    q: 'Is there a school plan?',
    a: 'Yes — coming soon. School plans bundle 10+ teacher seats with HoD oversight, shared schemes of work, and one consolidated invoice. Email schools@zedexams.com to be the first in line.',
  },
  {
    q: 'Why daily limits — even on Max?',
    a: "Each document made with AI costs us money to make. Daily caps stop runaway scripts and shared accounts from breaking the maths for everyone else. Max's 30/day is well above what any single teacher will ever hit.",
  },
]

const PAYMENT_METHODS = [
  { label: 'Airtel Money', swatch: '#E60012' },
  { label: 'MTN MoMo',     swatch: '#FFCC00' },
  { label: 'Zamtel Money', swatch: '#00A651' },
]

// Android (Google Play) build: billing runs through Google Play only, so the
// mobile-money/K25 answers are swapped for Play equivalents. Play policy —
// the app must not describe or point at alternative payment methods.
const FAQ_NATIVE = FAQ.map((item) => {
  if (item.q === 'What happens when I hit my monthly limit?') {
    return {
      ...item,
      a: "Your plan keeps everything you've already made — nothing gets locked. You can either wait for the reset on the 1st of next month, or upgrade for instant unlock.",
    }
  }
  if (item.q === 'Can I pay with Mobile Money?') {
    return {
      q: 'How do I pay in the app?',
      a: 'Subscriptions in the Android app are billed securely through Google Play. Choose a plan, confirm in the Google Play purchase sheet, and your account unlocks instantly.',
    }
  }
  if (item.q === 'Can I cancel anytime?') {
    return {
      ...item,
      a: 'Anytime. Manage or cancel from the Play Store and you keep Pro access until the end of your billing period. After that you fall back to Free — your saved work stays.',
    }
  }
  return item
})

// What a signed-in learner reads instead of the teacher answers above. No
// prices here: the cards carry them, and the Android build prints none.
const LEARNER_TRIAL_WORDS = `${LEARNER_TRIAL_DAYS} free day${LEARNER_TRIAL_DAYS === 1 ? '' : 's'}`
const LEARNER_FAQ_SHARED = [
  {
    q: 'What is free?',
    a: 'Today’s Quiz every day, the start of every note, free questions in every past paper quiz, and your scores, weak topics and progress.',
  },
  {
    q: 'Can I try Premium first?',
    a: `If you have never had a paid plan or a trial, you get ${LEARNER_TRIAL_WORDS} with everything open. It starts only when you tap Start free trial. It costs nothing and ends by itself.`,
  },
  {
    q: 'What happens when my plan ends?',
    a: 'You go back to the free plan. Your scores and progress stay.',
  },
]
// A learner whose grade is still "coming soon": what they can use, and no plan
// or free trial, because neither would open their notes, quizzes or games.
const CLOSED_GRADE_FAQ = [
  {
    q: 'What can I use now?',
    a: 'The Grade 7 past papers. You can read every paper, and every past paper quiz has free questions.',
  },
  {
    q: 'When will my grade open?',
    a: 'When its notes and quizzes are ready. Your account and your grade stay as they are.',
  },
]
const LEARNER_FAQ = [
  {
    q: 'How do I pay?',
    a: 'Ask your parent or guardian. They type their Airtel Money, MTN MoMo or Zamtel number and approve the payment with their PIN on their own phone. Everything opens when the payment goes through.',
  },
  ...LEARNER_FAQ_SHARED,
  { q: 'Will it take money again by itself?', a: 'No. You pay for the days you choose, and then it stops.' },
]
const LEARNER_FAQ_NATIVE = [
  {
    q: 'How do I pay in the app?',
    a: 'Ask your parent or guardian. Pick a plan and Google Play shows the price and asks for the payment. Everything opens when it goes through.',
  },
  ...LEARNER_FAQ_SHARED,
  { q: 'Will it take money again by itself?', a: 'Google Play renews the plan until someone cancels it in the Play Store.' },
]

function Section({ children, className = '', innerRef, id }) {
  return (
    <section ref={innerRef} id={id} className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>
      {children}
    </section>
  )
}

// Android: Google Play sets the price, so only Google's own words are printed.
function PlayPrice({ playPrice }) {
  if (!playPrice) return <div className="mb-1.5 text-base font-bold">See the price in Google Play</div>
  return (
    <div className="mb-1.5 flex flex-wrap items-baseline gap-x-1.5">
      <span className="whitespace-nowrap font-display font-black text-3xl tracking-tight leading-none">{playPrice.price}</span>
      <span className="text-sm">{playPrice.every}</span>
    </div>
  )
}

function Price({ planKey, billing, onDark, native, playPrice }) {
  const value = PLAN_PRICES[planKey][billing]
  const muted = onDark ? 'text-white/70' : 'theme-text-muted'
  if (native) {
    return value > 0
      ? <PlayPrice playPrice={playPrice} />
      : <div className="mb-1.5 font-display font-black text-3xl tracking-tight leading-none">Free</div>
  }
  return (
    <div className="flex items-baseline gap-1.5 mb-1.5">
      <span className={`text-base font-bold ${muted}`}>K</span>
      <span className="font-display font-black text-5xl tracking-tight leading-none">{value}</span>
      <span className={`text-sm ${muted}`}>
        {billing === 'annual' && value > 0 ? '/ month, billed yearly' : '/ month'}
      </span>
    </div>
  )
}

function Feat({ children, onDark }) {
  return (
    <div className={`flex gap-2.5 text-sm leading-snug ${onDark ? 'text-white/85' : 'theme-text'}`}>
      <span
        className={`flex-shrink-0 grid place-items-center w-[18px] h-[18px] rounded-full mt-0.5 text-[11px] font-black ${
          onDark
            ? 'bg-white/20 text-white'
            : 'bg-[color:var(--accent-bg)] theme-accent-text'
        }`}
        aria-hidden="true"
      >✓</span>
      <span>{children}</span>
    </div>
  )
}

function Row({ label, cells }) {
  return (
    <tr className="border-b theme-border last:border-b-0">
      <td className="px-3 py-3 text-[13px] font-bold leading-snug theme-text sm:px-5 sm:py-3.5 sm:text-sm">{label}</td>
      {cells.map((cell, i) => (
        <td key={i} className="px-1.5 py-3 text-center text-[13px] leading-snug theme-text-muted sm:px-5 sm:py-3.5 sm:text-sm">
          {cell === true ? (
            <span className="inline-grid place-items-center w-5 h-5 rounded-full bg-[color:var(--accent-bg)] theme-accent-text text-xs">✓</span>
          ) : cell === null ? (
            <span className="theme-text-muted">—</span>
          ) : (
            cell
          )}
        </td>
      ))}
    </tr>
  )
}

function GroupRow({ children }) {
  return (
    <tr>
      <td colSpan={4} className="bg-[color:var(--bg-subtle)] px-3 py-2.5 text-xs font-black uppercase tracking-wider theme-accent-text sm:px-5">
        {children}
      </td>
    </tr>
  )
}

// A studio is in the Free column only when the free papers include it.
const freeStudio = (tool) => (PLAN_LIMITS.trial[tool] > 0 ? true : null)

function PlanCard({ plan, billing, popular = false, onCta, native, playPrice }) {
  // Native: the "Or K590 / year, two months free" notes are about our prices.
  const note = native && plan.key !== 'free'
    ? (billing === 'annual' ? '' : 'You can also pay by the year.')
    : plan.note
  return (
    <Card
      variant={popular ? 'hero' : 'elevated'}
      size="lg"
      className={`relative flex flex-col ${popular ? '' : 'theme-text'}`}
    >
      {popular && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-[color:var(--hero-cta-bg)] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[color:var(--hero-cta-text)] shadow-elev-sm ring-1 ring-black/5">
          Most popular
        </span>
      )}
      <div
        className={`grid place-items-center w-14 h-14 rounded-2xl text-3xl ${
          popular ? 'bg-white/15' : 'bg-[color:var(--bg-subtle)]'
        }`}
        aria-hidden="true"
      >{plan.mascot}</div>
      <div className="font-display font-black text-2xl mt-4">{plan.name}</div>
      <div className={`text-sm mt-1 mb-5 ${popular ? 'text-white/70' : 'theme-text-muted'}`}>{plan.meta}</div>
      <Price planKey={plan.key} billing={billing} onDark={popular} native={native} playPrice={playPrice} />
      {note && <div className={`text-xs min-h-[18px] ${popular ? 'text-white/70' : 'theme-text-muted'}`}>{note}</div>}
      <div className="mb-6" />
      {onCta && <Button
        variant={popular ? 'primary' : 'secondary'}
        size="lg"
        fullWidth
        onClick={onCta}
        className={popular ? '!bg-[color:var(--hero-cta-bg)] !text-[color:var(--hero-cta-text)] hover:!bg-[color:var(--hero-cta-bg)]' : ''}
      >
        {plan.cta}
      </Button>}
      <div
        className={`mt-6 pt-6 border-t border-dashed flex flex-col gap-3 ${
          popular ? 'border-white/20' : 'theme-border'
        }`}
      >
        {plan.feats.map((f, i) => (
          <Feat key={i} onDark={popular}>{f}</Feat>
        ))}
      </div>
    </Card>
  )
}

const PLANS = [
  {
    key: 'free', name: 'Free', mascot: '🐢', meta: 'For trying things out',
    note: 'No card required.', cta: 'Start free',
    feats: [
      <><strong>{STARTER_PAPERS.lesson_plan}</strong> lesson plans, in total</>,
      <><strong>{STARTER_PAPERS.scheme_of_work}</strong> scheme of work for a full term</>,
      <><strong>{STARTER_PAPERS.assessment}</strong> test paper with its marking key</>,
      'Word and PDF downloads of these',
      'Write your own test papers and preview them',
      'Full syllabi access',
    ],
  },
  {
    key: 'pro', name: 'Pro', mascot: '🦊', meta: 'For the everyday teacher',
    note: 'Or K590 / year — two months free.', cta: 'Go Pro', popular: true,
    feats: [
      <><strong>40</strong> lesson plans / month</>,
      <><strong>6</strong> schemes of work / month</>,
      <><strong>3</strong> assessment papers / month</>,
      <>Up to <strong>10</strong> made with AI a day</>,
      'Word and PDF downloads',
    ],
  },
  {
    key: 'max', name: 'Max', mascot: '🦅', meta: 'For heavy users',
    note: 'Or K1,490 / year — two months free.', cta: 'Go Max',
    feats: [
      <><strong>Unlimited</strong> assessment papers — tests &amp; examinations*</>,
      <><strong>Unlimited</strong> lesson plans &amp; schemes of work*</>,
      <>Up to <strong>30</strong> made with AI a day</>,
      'Word and PDF downloads',
      'Email support, 24h reply',
      <><em>*Fair use ~200/month</em></>,
    ],
  },
]

// The learner rungs /pricing advertises. `day`, `week` and `month` are ladder
// ids; their prices and the checkout products behind them live in
// src/config/plans.js, which is why nothing below states a figure.
//
// Not the whole ladder: the Term and seasonal Exam passes stay contextual
// offers. The day pass is web-only (see its rung in src/config/plans.js), so
// the Android build drops it here the same way `availablePlans` does.
//
// Every rung opens the same things (LEARNER_BENEFITS), listed once above the
// cards; a rung differs only in how long it lasts and what it costs.
const LEARNER_RUNGS = [
  { ladderId: 'day', mascot: '\u{1F319}', meta: 'For tonight\u2019s revision' },
  { ladderId: 'week', mascot: '⚡', meta: 'For this week\u2019s test' },
  { ladderId: 'month', mascot: '\u2b50', meta: 'For keeping the habit', popular: true },
]

function LearnerPlanCard({ rung, onCta, native, playPrice, forLearnersOnly }) {
  const plan = getPlan(rung.ladderId)
  // A rung the ladder no longer offers renders nothing rather than a card with
  // a blank price — the ladder is allowed to change without this page breaking.
  if (!plan) return null
  return (
    <Card
      variant={rung.popular ? 'hero' : 'elevated'}
      size="lg"
      className={`relative flex flex-col ${rung.popular ? '' : 'theme-text'}`}
    >
      {rung.popular && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-[color:var(--hero-cta-bg)] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[color:var(--hero-cta-text)] shadow-elev-sm ring-1 ring-black/5">
          Best value
        </span>
      )}
      <div
        className={`grid place-items-center w-14 h-14 rounded-2xl text-3xl ${
          rung.popular ? 'bg-white/15' : 'bg-[color:var(--bg-subtle)]'
        }`}
        aria-hidden="true"
      >{rung.mascot}</div>
      <div className="font-display font-black text-2xl mt-4">{plan.label}</div>
      <div className={`text-sm mt-1 mb-5 ${rung.popular ? 'text-white/70' : 'theme-text-muted'}`}>{rung.meta}</div>
      {/* Android: the ZMW figure stays off-screen for the same reason it does
          on the teacher cards — the learner rungs are real Play products
          (learner_premium_weekly / _monthly), so Google Play's price is shown. */}
      {native ? (
        <PlayPrice playPrice={playPrice} />
      ) : (
        <div className="flex items-baseline gap-1.5 mb-1.5">
          <span className={`text-base font-bold ${rung.popular ? 'text-white/70' : 'theme-text-muted'}`}>K</span>
          <span className="font-display font-black text-5xl tracking-tight leading-none">{plan.price}</span>
          <span className={`text-sm ${rung.popular ? 'text-white/70' : 'theme-text-muted'}`}>{plan.period}</span>
        </div>
      )}
      <div className={`text-xs mb-6 min-h-[18px] ${rung.popular ? 'text-white/70' : 'theme-text-muted'}`}>
        {native ? plan.blurb : `${plan.blurb} \u00b7 no auto-renewal`}
      </div>
      {forLearnersOnly ? (
        <p className={`text-sm font-bold ${rung.popular ? 'text-white/85' : 'theme-text-muted'}`}>
          Learners buy this from their own account.
        </p>
      ) : onCta && <Button
        variant={rung.popular ? 'primary' : 'secondary'}
        size="lg"
        fullWidth
        onClick={onCta}
        className={rung.popular ? '!bg-[color:var(--hero-cta-bg)] !text-[color:var(--hero-cta-text)] hover:!bg-[color:var(--hero-cta-bg)]' : ''}
      >
        {`Get ${plan.label}`}
      </Button>}
    </Card>
  )
}

function SectionTag({ children }) {
  return (
    <div className="flex items-center gap-2.5 mb-4">
      <span className="w-6 h-0.5 bg-[color:var(--accent)]" aria-hidden="true" />
      <span className="text-xs font-black uppercase tracking-wider theme-text-muted">{children}</span>
    </div>
  )
}

export default function Plans() {
  const { currentUser, isTeacher, userProfile } = useAuth()
  const navigate = useNavigate()
  const [billing, setBilling] = useState('monthly')
  const [showUpgrade, setShowUpgrade] = useState(null) // 'pro' | 'max' | null
  // Android shell: Google Play Billing only — no mobile-money copy, no ZMW
  // price literals, no payment-method badges (Play policy).
  const native = isNativePlatform()

  const learnerRungs = LEARNER_RUNGS.filter((rung) => !(native && getPlan(rung.ladderId)?.webOnly))

  // In the app a running plan cannot be changed for another: Google Play would
  // charge both. So the page says what they have and offers no button to buy.
  const plan = resolveSubscriptionStatus(userProfile)
  const running = native && currentUser && plan.isPro && plan.planType !== 'admin' ? plan : null
  const runningUntil = running?.expiry?.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const cta = (fn) => (running ? null : fn)
  const playBilling = billing === 'annual' ? 'yearly' : 'monthly'

  function handleFreeCta() {
    if (!currentUser) clearSignupPlan() // they looked at a paid plan, then chose free
    navigate(currentUser ? '/' : '/register')
  }

  function handlePaidCta(tier) {
    if (!currentUser) {
      // Kept until the new account can buy it (SignupPlanReturn opens it).
      rememberSignupPlan({ role: 'teacher', planId: `${tier}_${billing === 'annual' ? 'yearly' : 'monthly'}` })
      navigate(`/register?role=teacher&intent=upgrade&tier=${tier}`)
      return
    }
    setShowUpgrade(tier)
  }

  function ctaFor(key) {
    if (key !== 'free') return () => handlePaidCta(key)
    if (currentUser) return handleFreeCta
    return () => { clearSignupPlan(); navigate('/register?role=teacher') }
  }

  /**
   * Where a learner rung's CTA goes: the learner's own subscription page, for
   * adults and under-18 learners alike. On the web its checkout asks for a
   * parent's mobile-money number; inside the Android build it opens Google
   * Play's purchase sheet. Anonymous visitors register first, which is where an
   * age is captured at all.
   */
  function handleLearnerCta(rung) {
    // Carry the chosen rung so the checkout opens on it, not on the default.
    const planId = rung?.ladderId ? getPlan(rung.ladderId)?.checkoutPlanId : null
    if (currentUser) {
      navigate('/my-subscription', planId ? { state: { planId } } : undefined)
      return
    }
    rememberSignupPlan({ role: 'learner', planId })
    navigate('/register?intent=upgrade&tier=learner')
  }

  // A signed-in learner is not shopping for the teacher tiers, and the server
  // applies a teacher plan to whoever buys it, so those cards are not offered
  // to them. Signed-out visitors, teachers and admins still see them.
  const showTeacherPlans = !currentUser || isTeacher
  // A visitor may be either, so they get a switch to each half.
  const learnerRef = useRef(null)
  const teacherRef = useRef(null)
  const jumpTo = (ref) => ref.current?.scrollIntoView?.({ block: 'start' })
  // The home page's parents part links straight to the learner plans.
  const { hash } = useLocation()
  useEffect(() => { if (hash === '#learner-plans') jumpTo(learnerRef) }, [hash])

  // A learner whose grade has not opened is sold nothing here: their notes,
  // quizzes and games would stay closed after paying, and the server refuses
  // them the free trial. My subscription says the same.
  const closedGrade = !showTeacherPlans && isPendingLearnerGrade(userProfile?.grade)
    ? Number(userProfile.grade)
    : null

  const playPrices = usePlayPrices([
    ...(showTeacherPlans ? ['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly'] : []),
    ...(closedGrade ? [] : ['weekly', 'monthly']),
  ])

  const learnerFaq = native ? LEARNER_FAQ_NATIVE : LEARNER_FAQ
  const teacherFaq = native ? FAQ_NATIVE : FAQ
  // A visitor may be either, so they get both sets, each under its own name.
  const faqGroups = !currentUser
    ? [{ title: 'For teachers', items: teacherFaq }, { title: 'For learners and parents', items: learnerFaq }]
    : [{ items: showTeacherPlans ? teacherFaq : closedGrade ? CLOSED_GRADE_FAQ : learnerFaq }]

  const upgradePlanIds = showUpgrade
    ? [`${showUpgrade}_monthly`, `${showUpgrade}_yearly`]
    : []
  const upgradeDefaultId = showUpgrade
    ? `${showUpgrade}_${billing === 'annual' ? 'yearly' : 'monthly'}`
    : null

  return (
    <>
      <SeoHelmet
        title="Pricing — Free, Pro and Max plans"
        description="ZedExams plans for Zambian teachers (Pro and Max) and for learners and families. Pay with Airtel Money, MTN MoMo or Zamtel — your account unlocks instantly."
        path="/pricing"
      />
      <div className="marketing-page min-h-screen theme-bg theme-text font-body">
        <PublicHeader />

        {/* Hero */}
        <Section className="pt-10 pb-8 sm:pt-14">
          <Card variant="hero" size="lg" className="relative overflow-hidden px-7 py-12 sm:px-12 sm:py-14">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-white">
              ✦ Plans
            </span>
            <h1 className="font-display font-black tracking-tight text-4xl sm:text-5xl lg:text-6xl leading-[1.05] mt-5 mb-4 max-w-2xl">
              {!currentUser
                ? 'Plans for learners and teachers.'
                : showTeacherPlans
                  ? 'Plans that grow with your classroom.'
                  : closedGrade ? `Grade ${closedGrade} is not open yet.` : 'Open everything for your grade.'}
            </h1>
            <p className="text-lg text-white/80 max-w-xl">
              {closedGrade ? 'There is nothing to pay for now. You can use the Grade 7 past papers today.' : showTeacherPlans
                ? (native
                  ? 'Start free and upgrade when you need more. Paid through Google Play.'
                  : 'Start free and upgrade when you need more. Pay with Airtel Money, MTN MoMo or Zamtel.')
                : (native
                  ? 'A lot of ZedExams is free. Premium opens the rest. Paid through Google Play.'
                  : 'A lot of ZedExams is free. Premium opens the rest. Your parent or guardian pays with mobile money.')}
            </p>
            {!currentUser && (
              <div className="mt-7 flex flex-wrap gap-3" role="group" aria-label="Which plans do you want to see?">
                {[['Learner plans', learnerRef], ['Teacher plans', teacherRef]].map(([label, ref]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => jumpTo(ref)}
                    className="min-h-[44px] rounded-full bg-white px-5 py-2.5 text-sm font-black text-[#0B1A2C] shadow-elev-sm"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </Card>
        </Section>

        {running && (
          <Section className="pb-8">
            <Card variant="flat" size="md">
              <h2 className="font-display text-xl font-black">Your plan: {running.planLabel}</h2>
              <p className="mt-1 text-base theme-text-muted">{runningPlanNote(userProfile, runningUntil)}</p>
            </Card>
          </Section>
        )}

        {/* Billing toggle: teacher tiers only, so only where they are shown */}
        {showTeacherPlans && <Section innerRef={teacherRef} className="flex justify-center pb-8 scroll-mt-24">
          <div className="inline-flex flex-wrap justify-center gap-1 rounded-[28px] theme-card border theme-border p-1.5 shadow-elev-sm" role="group" aria-label="Billing period">
            <button
              type="button"
              aria-pressed={billing === 'monthly'}
              onClick={() => setBilling('monthly')}
              className={`min-h-[44px] rounded-full px-5 py-2 text-sm font-black transition-all ${
                billing === 'monthly' ? 'theme-accent-fill theme-on-accent' : 'theme-text-muted hover:theme-text'
              }`}
            >Monthly</button>
            <button
              type="button"
              aria-pressed={billing === 'annual'}
              onClick={() => setBilling('annual')}
              className={`inline-flex items-center gap-2 min-h-[44px] rounded-full px-5 py-2 text-sm font-black transition-all ${
                billing === 'annual' ? 'theme-accent-fill theme-on-accent' : 'theme-text-muted hover:theme-text'
              }`}
            >
              Annual
              {/* Our own saving; Google Play's prices are its own. */}
              {!native && <span
                className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded font-black ${
                  billing === 'annual' ? 'bg-white/20 text-white' : 'bg-[color:var(--accent-bg)] theme-accent-text'
                }`}
              >Save 17%</span>}
            </button>
          </div>
        </Section>}

        {/* Plan cards */}
        {showTeacherPlans && (
          <Section className="pb-16 sm:pb-20">
            <div className="grid gap-5 md:grid-cols-3 items-start">
              {PLANS.map((plan) => (
                <PlanCard
                  key={plan.key}
                  plan={plan}
                  billing={billing}
                  popular={plan.popular}
                  onCta={cta(ctaFor(plan.key))}
                  native={native}
                  playPrice={playPrices[`${plan.key}_${playBilling}`]}
                />
              ))}
            </div>
          </Section>
        )}

        {closedGrade && (
          <Section className="pb-16 sm:pb-20">
            <Button as={Link} to="/papers?grade=7" variant="primary" size="lg">Open the past papers</Button>
          </Section>
        )}

        {/* Learner plans. /pricing was teacher-only, so a learner (or the
            parent paying for one) who landed here found three teacher tiers
            and no way to buy what they actually came for. */}
        {!closedGrade && <Section innerRef={learnerRef} id="learner-plans" className="pb-16 sm:pb-20 scroll-mt-24">
          <SectionTag>For learners</SectionTag>
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-3 max-w-xl">
            Studying for an exam? Start here.
          </h2>
          <p className="theme-text-muted mb-5 max-w-xl">
            {native
              ? 'Every plan opens the same things. Pay by the week or by the month.'
              : 'Every plan opens the same things. Pay for a day, a week or a month. It does not renew by itself.'}
          </p>
          <div className="mb-9 grid max-w-3xl gap-3 sm:grid-cols-2">
            {LEARNER_BENEFITS.map((line) => <Feat key={line}>{line}</Feat>)}
          </div>
          <div className={`grid gap-5 items-start ${learnerRungs.length === 3 ? 'md:grid-cols-3 max-w-5xl' : 'md:grid-cols-2 max-w-3xl'}`}>
            {learnerRungs.map((rung) => (
              <LearnerPlanCard
                key={rung.ladderId}
                rung={rung}
                onCta={cta(() => handleLearnerCta(rung))}
                native={native}
                playPrice={playPrices[getPlan(rung.ladderId)?.checkoutPlanId]}
                forLearnersOnly={!!currentUser && isTeacher}
              />
            ))}
          </div>
        </Section>}

        {/* Comparison: teacher tiers only */}
        {showTeacherPlans && <Section className="pb-16 sm:pb-20">
          <SectionTag>Compare</SectionTag>
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-3 max-w-xl">
            Every feature, side by side.
          </h2>
          <p className="theme-text-muted mb-9 max-w-xl">
            The Free, Pro and Max teacher plans.
          </p>
          <Card variant="flat" size="md" className="!p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[color:var(--bg-subtle)]">
                    <th className="px-3 py-3 text-left text-xs sm:px-5 sm:py-4 font-black uppercase tracking-wider theme-text-muted">Feature</th>
                    <th className="px-1.5 py-3 text-center sm:px-5 sm:py-4 font-display font-black text-base theme-text">Free</th>
                    <th className="px-1.5 py-3 text-center sm:px-5 sm:py-4 font-display font-black text-base theme-accent-text">Pro</th>
                    <th className="px-1.5 py-3 text-center sm:px-5 sm:py-4 font-display font-black text-base theme-text">Max</th>
                  </tr>
                </thead>
                <tbody>
                  <GroupRow>Made with AI (Pro and Max: each month)</GroupRow>
                  <Row label="Lesson plans" cells={[`${STARTER_PAPERS.lesson_plan} in total`, '40', 'Unlimited']} />
                  <Row label="Schemes of work" cells={[`${STARTER_PAPERS.scheme_of_work} in total`, '6', 'Unlimited']} />

                  <GroupRow>Assessment papers (Pro and Max: each month)</GroupRow>
                  <Row label="Tests & examinations" cells={[`${STARTER_PAPERS.assessment} in total, or by hand`, '3', 'Unlimited']} />

                  <GroupRow>Other studios</GroupRow>
                  <Row label="Weekly Forecast" cells={[freeStudio('weekly_forecast'), true, true]} />
                  <Row label="Record of Work" cells={[freeStudio('record_of_work'), true, true]} />
                  <Row label="Class Timetable" cells={[freeStudio('class_timetable'), true, true]} />
                  <Row label="Mark Schedule" cells={[freeStudio('mark_schedule'), true, true]} />
                  <Row label="SBA" cells={[freeStudio('sba_task'), true, true]} />
                  <Row label="Class Register" cells={[true, true, true]} />

                  <GroupRow>Limits</GroupRow>
                  <Row label="Made with AI in a day" cells={['Any day', '10', '30']} />

                  <GroupRow>Export</GroupRow>
                  <Row label="Word and PDF downloads" cells={['Free papers', true, true]} />

                  <GroupRow>Support</GroupRow>
                  <Row label="Help centre" cells={[true, true, true]} />
                  <Row label="Email support" cells={[null, '48h', '24h']} />
                </tbody>
              </table>
            </div>
          </Card>
        </Section>}

        {/* Payment methods — web only; the Android app bills through Google
            Play and must not advertise other payment methods. */}
        {!closedGrade && <>
          {!native && <Section className="pb-16">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <span className="text-sm theme-text-muted">We accept</span>
              {PAYMENT_METHODS.map((m) => (
                <span
                  key={m.label}
                  className="inline-flex items-center gap-2 rounded-xl theme-card border theme-border px-3.5 py-2 text-sm font-bold theme-text"
                >
                  <span
                    className="inline-block w-[18px] h-[18px] rounded"
                    style={{ background: m.swatch }}
                    aria-hidden="true"
                  />
                  {m.label}
                </span>
              ))}
            </div>
          </Section>}
        </>}

        {/* FAQ */}
        <Section className="pb-16 sm:pb-20">
          <SectionTag>FAQ</SectionTag>
          <h2 className="font-display font-black text-3xl sm:text-4xl mb-9 max-w-xl">
            The honest answers.
          </h2>
          {faqGroups.map(({ title, items }) => (
            <div key={title || 'faq'} className="mb-10 last:mb-0">
              {title && <h3 className="mb-4 font-display text-xl font-black">{title}</h3>}
              <div className="grid gap-3.5 md:grid-cols-2">
                {items.map((item) => (
                  <details
                    key={item.q}
                    className="group theme-card border theme-border rounded-2xl px-5 py-3 [&[open]]:border-[color:var(--accent)] transition-colors"
                  >
                    <summary className="flex min-h-[44px] items-center justify-between gap-3.5 cursor-pointer list-none font-display font-bold text-lg [&::-webkit-details-marker]:hidden">
                      <span>{item.q}</span>
                      <span className="text-2xl theme-text-muted group-open:theme-accent-text leading-none">
                        <span className="group-open:hidden">+</span>
                        <span className="hidden group-open:inline">–</span>
                      </span>
                    </summary>
                    <p className="mt-3 text-sm theme-text-muted leading-relaxed">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </Section>

        {/* Footer CTA */}
        <Section className="pb-14">
          <Card variant="hero" size="lg" className="relative overflow-hidden text-center px-7 py-12 sm:px-12">
            <h3 className="font-display font-black text-3xl sm:text-4xl mb-3">{showTeacherPlans ? 'Still on the fence?' : 'Not ready yet?'}</h3>
            <p className="text-white/80 mb-7 max-w-md mx-auto">
              {!currentUser
                ? 'The Free plan stays free. You only need an account.'
                : showTeacherPlans
                  ? 'No days are counted on your free papers. You can plan your first lesson in under a minute.'
                  : closedGrade
                    ? 'The past papers are free to read.'
                    : 'Today’s Quiz, the start of every note and your scores stay free.'}
            </p>
            <Button
              variant="primary"
              size="lg"
              onClick={handleFreeCta}
              className="!bg-[color:var(--hero-cta-bg)] !text-[color:var(--hero-cta-text)] hover:!bg-[color:var(--hero-cta-bg)]"
            >
              {showTeacherPlans ? '▶ Start with Free' : 'Back to Home'}
            </Button>
          </Card>
        </Section>

        <PublicFooter />
      </div>
      {showUpgrade && (
        <Suspense fallback={null}>
          <UpgradeModal
            portal="teacher"
            planIds={upgradePlanIds}
            defaultPlanId={upgradeDefaultId}
            onClose={() => setShowUpgrade(null)}
          />
        </Suspense>
      )}
    </>
  )
}
