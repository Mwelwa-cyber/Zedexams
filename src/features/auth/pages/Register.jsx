import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { auth, assertAuthAttested, warmAuthAttestation } from '../../../firebase/config'
import { getRoleLandingPath } from '../../../utils/navigation'
import { joinLink, rememberReturnTo, returnPathFromSearch } from '../../../utils/returnTo'
import { captureReferralFromUrl } from '../../../utils/referrals'
import { isNativePlatform } from '../../../utils/runtime'
import { friendlyAuthMessage } from '../../../utils/friendlyErrors'
import { assessAction, shouldBlock } from '../../../utils/recaptcha'
import { validateFields, hasErrors, focusFirstError } from '../../../utils/formValidation'
import { NAME_MAX_LENGTH } from '../../../config/nameLimits'
import { MIN_PASSWORD_LENGTH } from '../../../utils/passwordPolicy'
import { requiresGuardianConsent } from '../../../utils/guardianConsent'
import { DOB_SOURCE, isKnownDobSource } from '../../../utils/ageAnswerCore'
import AuthShell, { AUTH_INPUT_CLASS, AUTH_LABEL_CLASS, AUTH_TEXT_LINK } from '../components/AuthShell'
import Button from '../../../shared/components/Button'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import EyeButton from '../components/EyeButton'
import GoogleSignInButton from '../components/GoogleSignInButton'
import FullScreenLoader from '../../../shared/components/FullScreenLoader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import AgeGateStep from '../components/AgeGateStep'
import EmailOwnerChoice, { EMAIL_OWNER } from '../components/EmailOwnerChoice'
import GuardianConsentStep from '../components/GuardianConsentStep'
import GuardianConsentSent from '../components/GuardianConsentSent'
import {
  STEP,
  SIGNUP_ROLES,
  needsAdultConfirmation,
  needsAgeAnswer,
  resolveStep,
  stepsForRole,
} from '../../../utils/signupFlowCore'
import {
  clearAgeAnswer,
  clearSignupFlow,
  lockAgeAnswer,
  readLockedAgeAnswer,
  readLockedAgeSource,
  readSignupFlow,
  writeSignupFlow,
} from '../../../utils/signupOnboarding'
import { releaseAgeGateDevice, sendGuardianConsentRequest } from '../../../utils/ageGateService'

// Auth-error copy is centralised in src/utils/friendlyErrors.js
// (friendlyAuthMessage with flow: 'signup') so Login + Register share one
// source of truth. The sign-up phrasing of the native Google failures lives
// there too.

// School, subjects and province are no longer asked here (2026-12-20). A
// learner adds their school in Settings > Profile;
// a teacher sets school and province in Settings > School and their subjects
// in the Teaching Profile — the same place the Google route already sent
// them, so the two sign-up methods now ask for exactly the same things.

const STRENGTH_COLORS = ['#E05C4E', '#E8872A', '#F0C040', '#1E9E6B']
const STRENGTH_MSGS   = ['Too short', 'Weak — add numbers', 'Almost there…', 'Strong ✓']

function passwordScore(value) {
  // Scored on the trimmed value: edge whitespace is refused on submit (see
  // src/utils/passwordPolicy.js), so crediting it here would draw a full
  // "Strong" bar for a password the form is about to reject.
  const v = String(value ?? '').trim()
  let sc = 0
  if (v.length >= 6) sc++
  if (v.length >= 8) sc++
  if (/[0-9]/.test(v) && /[a-zA-Z]/.test(v)) sc++
  if (/[^a-zA-Z0-9]/.test(v) && v.length >= 10) sc++
  return sc
}

// Shared with sign in (AuthShell), so the two doors keep one look.
const INPUT_CLASS = AUTH_INPUT_CLASS

/**
 * Sign-up, as a sequence of screens rather than one page.
 *
 *   role select ─┬─ learner ─► age ─► auth ─┬─ 18+ ─► done
 *                │                          └─ <18 ─► guardian ─► done (limited)
 *                └─ teacher ─► auth (18+ confirmation, no date of birth)
 *
 * There is no parent option. A parent does not register: the learner creates
 * the account and a parent pays with their own mobile-money number (see
 * UpgradeModal). Existing parent accounts still sign in at /login.
 *
 * Two things changed and both are structural rather than cosmetic:
 *
 * 1. THE AGE QUESTION MOVED IN FRONT OF EVERY SIGN-UP METHOD. It used to sit
 *    inside the email form while "Sign up with Google" sat above it, so a
 *    learner who tapped Google never saw it. An age screen one button avoids
 *    is, for Play's Families policy, not an age screen. Both methods now live
 *    on a screen that comes after it, and the guard is a rule in
 *    signupFlowCore.resolveStep rather than a conditional here — a deep link,
 *    a refresh and the back button all go through the same check.
 *
 * 2. TEACHERS ARE NOT ASKED THEIR BIRTHDAY. It fed no feature and no
 *    obligation, and a data type we collect is one we have to declare in the
 *    Privacy Policy and the Play Data safety form and defend on request. They
 *    tick a box confirming they are 18+; no date is stored.
 *
 * The URL carries the step (?step=age) so the flow is addressable and the
 * browser's own back button works, but the URL is never trusted — whatever it
 * asks for is passed through resolveStep, which answers with the furthest
 * step the answers on file have actually earned.
 */
/**
 * The learner's account now holds their date of birth, so this device no
 * longer needs to hold anyone to it. Clearing both locks lets the next child
 * on a shared school-lab computer answer for themselves, instead of being
 * shown the previous child's birthday or told they "already answered".
 * Fire-and-forget: it must never slow or break sign-up.
 */
function releaseAgeLockForNextLearner() {
  clearAgeAnswer()
  releaseAgeGateDevice().catch(() => null)
}

/**
 * The form as this visit starts it. `?role=` (the links on /teachers, or
 * a learner's plan) says who is joining; after that, what they picked or typed
 * before a refresh or a look at the Terms. The password is never kept, and the
 * 18+ box is ticked again.
 */
function startForm(searchParams, flow) {
  const asked = searchParams.get('role')
  return {
    displayName: flow.displayName || '',
    email: flow.email || '',
    // Learners under 18 only: 'learner' or 'guardian', and never picked for them.
    emailOwner: flow.emailOwner || '',
    password: '',
    grade: '',
    role: [asked, flow.role].find((r) => SIGNUP_ROLES.includes(r)) || 'learner',
    // Teacher only. Stored as the boolean attestation it is —
    // `ageConfirmed18Plus: true` — never as a date, because a checkbox is not
    // a birthday and recording it as one would put us back where we started.
    ageConfirmed18Plus: false,
  }
}

/** Leave for the email check, saying so if the email did not go out. */
function goToEmailCheck(navigate, sendFailed) {
  navigate('/verify-email', sendFailed
    ? { replace: true, state: { verificationSendFailed: true } }
    : { replace: true })
}

export default function Register() {
  const {
    register, loginWithGoogle, finishGoogleSignUp, ensureUserProfile, logout,
    authReady, currentUser, userProfile, profileIssue, refreshProfile, accountBlocked,
  } = useAuth()
  const navigate     = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // Audit C7 — capture ?ref= once on mount and stash in localStorage.
  // The actual write into users/{uid}.referredBy happens inside
  // register() / loginWithGoogle() because the user doc is created
  // there. localStorage survives the OAuth round-trip if Google sign-in
  // bounces through accounts.google.com.
  const [referralCode, setReferralCode] = useState(null)
  // Start the device check (App Check) in the background once the form has
  // painted, so a real token is usually ready before "Create account" is
  // pressed (see warmAuthAttestation in firebase/config.js).
  useEffect(() => { warmAuthAttestation() }, [])
  useEffect(() => {
    const captured = captureReferralFromUrl(searchParams)
    if (captured) setReferralCode(captured)
  }, [searchParams])
  // The page they were on when they went to join opens once they have.
  const returnPath = returnPathFromSearch(`?${searchParams}`)
  useEffect(() => { rememberReturnTo(returnPath) }, [returnPath])
  // What the flow has established so far. Mirrored into sessionStorage on
  // every change so a Google sign-in that tears the page down (the native
  // Android shell, or any browser that falls back to a redirect) comes back
  // to a page that still knows the learner's answer.
  //   dob            — the captured date of birth (learners only)
  //   isMinor        — derived from it, for routing only; the account's real
  //                    value is recomputed server-side
  //   accountCreated — auth has succeeded; there is no going back
  //   guardianContact — who we messaged, set once the request is away
  //   guardianChannel — whatsapp or email, so a resend goes the same way the
  //                     first message did
  //   displayName, email — what they typed (never the password)
  const [flow, setFlow] = useState(() => readSignupFlow())
  const [form, setForm] = useState(() => startForm(searchParams, flow))
  // A stored flow whose account already exists belongs to whoever made it. With
  // nobody signed in, that person has left: the next one starts at the
  // beginning, not on somebody else's guardian screen. Judged once, on the
  // flow as it was restored, never on an account this visit is creating.
  const restoredAccountRef = useRef(flow.accountCreated === true)
  useEffect(() => {
    if (!restoredAccountRef.current || !authReady) return
    restoredAccountRef.current = false
    if (currentUser) return
    clearSignupFlow()
    setFlow({})
    setForm(startForm(searchParams, {}))
  }, [authReady, currentUser, searchParams])
  // Somebody already signed in with a finished account has nothing to sign up
  // for: send them home, as /login does. Judged once, on how they ARRIVED, so
  // an account this visit is creating is never moved off the page, and neither
  // is a stored sign-up that still has a screen to show (an age answer, or the
  // guardian step).
  const arrivedSignedInRef = useRef(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!authReady) return
    if (arrivedSignedInRef.current === null) {
      arrivedSignedInRef.current = !!currentUser && !flow.accountCreated && !flow.dob
    }
    if (!arrivedSignedInRef.current || !currentUser || !userProfile?.role) return
    setLeaving(true)
    navigate(getRoleLandingPath(userProfile, '/'), { replace: true })
  }, [authReady, currentUser, userProfile, flow.accountCreated, flow.dob, navigate])
  const [lockedDob, setLockedDob] = useState(() => readLockedAgeAnswer())
  const [showPw, setShowPw]           = useState(false)
  const [loading, setLoading]         = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setErrorText]         = useState('')
  // Which button the message is about, so it shows beside that one.
  const [errorAt, setErrorAt]         = useState('form')
  const setError = (text, at = 'form') => { setErrorText(text); setErrorAt(at) }
  // The email they typed already has an account: the way in, not an error.
  const [emailTaken, setEmailTaken]   = useState(false)
  // Per-field validation messages, keyed by field name. Drives the inline
  // errors + the scroll-to-first-invalid behaviour (see handleSubmit).
  const [fieldErrors, setFieldErrors] = useState({})

  const isTeacher = form.role === 'teacher'
  const isLearner = form.role === 'learner'
  const askEmailOwner = isLearner && flow.isMinor === true

  // ── The step machine ────────────────────────────────────────────────
  // The URL proposes; resolveStep decides. Everything downstream reads
  // `step`, so there is exactly one place a screen can be reached from and
  // exactly one rule saying whether it may be.
  const requestedStep = searchParams.get('step')
  // A link that already says "teacher" opens the teacher's form; its Back goes
  // to "who is joining?".
  const linkStep = searchParams.get('role') === 'teacher' ? STEP.AUTH : null
  const step = resolveStep({
    requested: requestedStep || linkStep,
    role: form.role,
    dob: flow.dob,
    isMinor: flow.isMinor,
    accountCreated: flow.accountCreated,
  })

  // The grown-up said no while this screen was open: the account is signed out,
  // so nothing here can be sent or waited for. /login says why.
  const declinedWhileWaiting = step === STEP.GUARDIAN && !!accountBlocked && !currentUser
  useEffect(() => {
    if (!declinedWhileWaiting) return
    clearSignupFlow()
    navigate('/login', { replace: true })
  }, [declinedWhileWaiting, navigate])

  // Where in the flow this is, for the progress bar.
  //
  // Derived from stepsForRole rather than written down, so a step added to
  // the machine cannot leave the bar saying "3 of 4" forever. It is shown
  // because a form of unknown length feels endless to a nine-year-old — and
  // it reveals nothing: the number of screens is the same whatever answer
  // the age question gets, because the guardian screen is counted for every
  // learner. A bar that grew a step once a child answered "2014" would be a
  // hint about what that answer led to.
  //
  // An email sign-up also has to open the link we email before the app lets
  // them in, so that check is counted. A Google account is already checked;
  // the count drops by one as soon as we know that is what they used.
  const flowSteps = stepsForRole(form.role)
    const stepIndex = Math.max(0, flowSteps.indexOf(step))

  // Keep the URL honest about where the user actually is. `replace` so the
  // back button walks the flow rather than bouncing off a redirect.
  useEffect(() => {
    if (requestedStep === step) return
    const next = new URLSearchParams(searchParams)
    next.set('step', step)
    setSearchParams(next, { replace: true })
  }, [step, requestedStep, searchParams, setSearchParams])

  // Every step is the same page, so the browser keeps the old scroll: on a
  // small phone the next question opened half way down, its Back out of sight.
  const lastStep = useRef(step)
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    window.scrollTo(0, 0)
  }, [step])

  const advance = useCallback((patch, nextStep) => {
    setFlow(writeSignupFlow(patch))
    const next = new URLSearchParams(searchParams)
    // Their own choice, now in the flow, stands over the link they came by.
    if (patch.role) next.delete('role')
    next.set('step', nextStep)
    setSearchParams(next, { replace: false })
  }, [searchParams, setSearchParams])

  const score = useMemo(() => passwordScore(form.password), [form.password])
  const strengthHint =
    form.password.length === 0 ? `Enter at least ${MIN_PASSWORD_LENGTH} characters` :
    STRENGTH_MSGS[Math.max(0, score - 1)]

  function set(field) {
    return e => {
      const { value } = e.target
      setForm(f => ({ ...f, [field]: value }))
      // Clear a field's error the moment the user starts fixing it.
      setFieldErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
      if (field !== 'password') writeSignupFlow({ [field]: value })
      if (field === 'email') setEmailTaken(false)
    }
  }

  function pickRole(role) {
    setForm(f => ({ ...f, role }))
    setError('')
    // Role switch changes which fields are required (the adult box) — drop
    // stale field errors so they don't linger.
    setFieldErrors({})
  }

  function continueFromRole() {
    if (!SIGNUP_ROLES.includes(form.role)) return
    // A learner meets the age screen; everyone else goes straight to auth.
    advance({ role: form.role }, needsAgeAnswer(form.role) ? STEP.AGE : STEP.AUTH)
  }

  /**
   * The age screen's one output.
   *
   * `isMinor` is derived here for ROUTING ONLY — it decides which screen comes
   * next and nothing else. The value written to the account is recomputed from
   * the date, server-side, on the user document's creation; a client that
   * could decide its own minor status would make the whole screen decorative.
   */
  function handleAgeAnswer({ dob, dobSource }) {
    // Hold this device to its first answer. lockAgeAnswer ignores a second
    // call while the first is fresh, so backing out and returning re-shows
    // this date rather than accepting a new one.
    lockAgeAnswer(dob, dobSource)
    setLockedDob(readLockedAgeAnswer())
    // `dobSource` travels with the date because a derived date and a typed
    // one are not the same evidence — support needs to be able to tell a
    // learner who guessed from a grade apart from one who read their birth
    // certificate. Nothing ROUTES on it: the account's minor status is
    // derived from the date alone, which is why the derivations themselves
    // land below the consent age rather than raising a flag beside it.
    advance(
      { dob, dobSource: dobSource || DOB_SOURCE.TYPED, isMinor: requiresGuardianConsent(dob) },
      STEP.AUTH,
    )
  }

  // Friendlier field nouns than the humanised defaults ("full name", not
  // "display name"). See src/utils/formValidation.js.
  const VALIDATION_LABELS = { displayName: 'full name' }

  function buildSchema() {
    return {
      displayName: ['required'],
      email: ['required', 'email'],
      ...(askEmailOwner ? { emailOwner: ['required'] } : {}),
      password: ['required', 'passwordPolicy'],
      // A learner's grade is NOT asked here any more — it is the one question on
      // the setup screen (`/setup`), which leads into the first quiz. The account
      // is created without one, and `LearnerSetupGate` routes any learner
      // without a grade to the wizard, so there is no window in which a
      // grade-less learner reaches a screen that needs one.
    }
  }

  // Signed in with Google, and no account yet: they came from the sign-in page,
  // or left in the middle. They answer the same questions, then one button.
  const [finishStarted, setFinishStarted] = useState(false)
  const finishingGoogle = !!currentUser && !flow.accountCreated && (profileIssue === 'join' || finishStarted)

  /** Shared bail-out for both auth methods: no confirmation, no account. */
  function blockedByAdultConfirmation() {
    if (!needsAdultConfirmation(form.role) || form.ageConfirmed18Plus) return false
    setFieldErrors(prev => ({
      ...prev,
      ageConfirmed18Plus: 'Please confirm that you are 18 years or older.',
    }))
    return true
  }

  async function handleGoogleSignUp() {
    setError('')
    if (blockedByAdultConfirmation()) return
    setGoogleLoading(true)
    try {
      // App Check enforcement is ON for Firebase Authentication, and a
      // request carrying only the fail-open placeholder token (a reCAPTCHA
      // timeout/crash — see appCheckResilient.js) is REJECTED, then re-sent
      // unattested for the SDK's whole 6-minute placeholder cache — showing
      // as the generic, unmapped "Google sign-in failed." for up to six
      // minutes at a time. Confirmed live via Firebase Console → App Check →
      // APIs (Auth at a sustained ~40% unverified). assertAuthAttested()
      // spends one forced refresh to recover from a momentary stall before
      // giving up, and never hangs the button — see firebase/config.js.
      await assertAuthAttested()
      const cred = await loginWithGoogle({
        role: form.role,
        onboarding: signupAnswers(),
      })
      const profile = await ensureUserProfile(cred.user)
      if (turnedAway()) return
      afterGoogle(cred.isNewAccount !== false, profile)
    } catch (err) {
      if (err.code === 'auth/cancelled-popup-request') return
      if (err.code === 'permission-denied' && turnedAway()) return
      console.error('[Google sign-up]', err?.code, err?.message)
      setError(friendlyAuthMessage(err.code, { flow: 'signup', online: navigator.onLine, fallback: 'Google sign-in failed. Please try again.' }), 'google')
    } finally { setGoogleLoading(false) }
  }

  /**
   * Their account was already here and is paused, closed or refused, so
   * AuthContext signed them out again. The sign-in page says why.
   */
  function turnedAway() {
    if (auth.currentUser !== null) return false
    navigate('/login', { replace: true })
    return true
  }

  /** What a new Google account is made with. Never written over an old one. */
  function signupAnswers() {
    return isLearner
      ? { dob: flow.dob, dobSource: flow.dobSource }
      : { ageConfirmed18Plus: form.ageConfirmed18Plus === true }
  }

  function afterGoogle(isNewAccount, profile) {
    if (isLearner && isNewAccount) releaseAgeLockForNextLearner()
    if (isNewAccount && isLearner && flow.isMinor) {
      // Stay on the page — the account exists and is already usable in
      // limited mode; the guardian screen attaches a consent request to it.
      advance({ accountCreated: true, provider: 'google' }, STEP.GUARDIAN)
      return
    }
    // An account that already existed means this was a sign-IN through the
    // sign-up page: straight to their dashboard, with nothing written.
    //
    // A null profile after successful auth is most likely a transient network
    // read error, not a missing profile. AuthContext's onSnapshot listener
    // runs concurrently and will populate the profile or set profileIssue on
    // its own. Calling logout() here would destroy a valid Firebase session.
    // Navigate to "/" and let RootRedirect / MissingProfileRecovery handle it.
    clearSignupFlow()
    navigate(getRoleLandingPath(profile, '/'), { replace: true })
  }

  async function handleFinishGoogle() {
    setError('')
    if (blockedByAdultConfirmation()) return
    setGoogleLoading(true)
    // From here the page is theirs until it is left: the profile arriving must
    // not bring the sign-up buttons back, or skip the grown-up step.
    setFinishStarted(true)
    arrivedSignedInRef.current = false
    try {
      const outcome = await finishGoogleSignUp({ role: form.role, onboarding: signupAnswers() })
      afterGoogle(outcome === 'created', await ensureUserProfile(currentUser))
    } catch (err) {
      console.error('[Google sign-up, finish]', err?.code, err?.message)
      setFinishStarted(false)
      setError(navigator.onLine === false
        ? 'No internet. Check your connection, then tap Create my account again.'
        : 'We could not make your account just now. Please try again.')
    } finally { setGoogleLoading(false) }
  }

  async function useAnotherAccount() {
    await logout()
    setFlow({})
    setForm(startForm(searchParams, {}))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (blockedByAdultConfirmation()) return
    // Client-side validation: name the exact field, show its message inline,
    // and scroll to + focus the first offending field (spec requirement).
    const errors = validateFields(
      form,
      buildSchema(),
      VALIDATION_LABELS,
    )
    if (errors.emailOwner) errors.emailOwner = 'Please choose one.'
    if (hasErrors(errors)) {
      setFieldErrors(errors)
      setError('')
      focusFirstError(errors)
      return
    }
    setFieldErrors({})

    const parentsEmail = askEmailOwner && form.emailOwner === EMAIL_OWNER.GUARDIAN
    setError(''); setEmailTaken(false); setLoading(true)
    try {
      // Same App Check attestation gate as handleGoogleSignUp above — see
      // there and firebase/config.js for the full account.
      await assertAuthAttested()
      // reCAPTCHA Enterprise bot check (native Android only — no-op on web,
      // which is covered by App Check). Fail-open: only a definitive 'block'
      // verdict stops sign-up; a null token or any assessment error proceeds.
      if (shouldBlock(await assessAction('signup'))) {
        setError('We could not verify this request. Please try again in a moment.')
        return
      }
      const cred = await register(
        form.email.trim(),
        form.password,
        form.displayName.trim(),
        form.grade,
        // School is no longer asked here: the setup wizard (learners) and
        // Settings (teachers) write it. register() stores '' until then.
        '',
        form.role,
        {
          // Learners only. The age screen ran before this form and
          // resolveStep refuses to render it without an answer, so this is
          // always present on the learner path — and always absent on the
          // other two, which are not asked. register() derives isMinor from
          // the date via the shared consent core rather than trusting a flag
          // the client computed.
          ...(isLearner
            ? {
              dob: flow.dob || null,
              // Guarded rather than passed through: sessionStorage is the
              // learner's own to edit, and firestore.rules pins this field to
              // a known vocabulary. An unrecognised value falls back to the
              // conservative reading — a typed date — rather than failing the
              // whole account write on a string nobody recognises.
              dobSource: isKnownDobSource(flow.dobSource) ? flow.dobSource : DOB_SOURCE.TYPED,
            }
            : {}),
          ...(parentsEmail ? { verificationEmail: false } : {}),
          // Teachers and parents attest instead. A boolean, not a date.
          ...(needsAdultConfirmation(form.role)
            ? { ageConfirmed18Plus: form.ageConfirmed18Plus === true }
            : {}),
        },
      )
      // Warm the profile read in the background so the dashboard is ready the
      // moment they verify (failure is fine: AuthContext's onSnapshot listener
      // populates it on its own).
      ensureUserProfile(cred.user).catch(() => null)
      if (isLearner) releaseAgeLockForNextLearner()
      const verificationSendFailed = cred?.verificationEmailSent === false

      if (parentsEmail) {
        // One message to the address they gave: the grown-up's okay confirms
        // it. The waiting page can send it again if it did not go.
        const asked = await sendGuardianConsentRequest({ signInAddress: true }).then(() => true, () => false)
        clearSignupFlow()
        navigate('/verify-email', {
          replace: true,
          state: { parentsEmail: true, ...(asked ? {} : { verificationSendFailed: true }) },
        })
        return
      }

      if (isLearner && flow.isMinor) {
        // The guardian hand-off comes before the verification page. The
        // account exists and works in limited mode either way, but this is
        // the one moment the learner is still in front of the form and can
        // type an address they actually know.
        advance({ accountCreated: true, provider: 'email', verificationSendFailed }, STEP.GUARDIAN)
        return
      }
      clearSignupFlow()
      // A fresh email/password signup is always unverified at this instant —
      // the dashboard is gated behind verification, so land directly on the
      // verification page.
      goToEmailCheck(navigate, verificationSendFailed)
    } catch (err) {
      if (err.code === 'auth/email-already-in-use') { setEmailTaken(true); return }
      // Never echo a raw Firebase message to the learner — map the code, and
      // fall back to calm generic copy when it's unmapped.
      setError(friendlyAuthMessage(err.code, { flow: 'signup', online: navigator.onLine }))
    } finally { setLoading(false) }
  }

  /**
   * Leave sign-up. The account already exists by the time any of the guardian
   * screens render, so every exit from here is a normal navigation, never a
   * rollback.
   *
   * Google sign-ups land on "/" and let RootRedirect route by role; email
   * sign-ups land on the verification page, which is what gates their
   * dashboard. Both clear the in-progress flow — but NOT the age answer,
   * which stays locked for its 24 hours.
   */
  const finishSignup = useCallback(() => {
    clearSignupFlow()
    if (flow.provider === 'google') navigate('/', { replace: true })
    else goToEmailCheck(navigate, flow.verificationSendFailed === true)
  }, [flow.provider, flow.verificationSendFailed, navigate])

  // One step back, until the account is made. The account step goes back to
  // "who is joining?" and never to the age question: the first answer to that
  // is the answer, and a Back straight after it would invite another. An age
  // question this device has already answered is only a page to read, so it has
  // one. "Who is joining?" has none: the device has its own, and the logo opens
  // the front page. Signed in with Google, the way out is "Use another account".
  // `useGoUp` tells the Android button where to go when nothing is behind it.
  useGoUp('/')
  const goToRole = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    next.set('step', STEP.ROLE)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])
  let back = null
  if ((step === STEP.AUTH && !flow.accountCreated) || (step === STEP.AGE && lockedDob)) {
    back = { label: 'Back', go: goToRole }
  }

  // Signed in, and it is not known yet whether they have an account: neither
  // set of buttons is right until it is.
  if (step === STEP.AUTH && currentUser && !userProfile && !profileIssue && !loading && !googleLoading) {
    return <FullScreenLoader label="One moment…" />
  }
  if (leaving) return <FullScreenLoader label="Opening your home page…" />

  // The email goes in the page's state, not in the address.
  const openSignIn = (to) => navigate(joinLink(to, returnPath), { state: { email: form.email.trim() } })
  const errorBox = (
    <p aria-live="polite" className="text-danger bg-danger-subtle border rounded-xl px-4 py-3 text-body-sm" style={{ borderColor: 'var(--danger-fg)' }}>
      {error}
    </p>
  )

  return (
    <AuthShell
      title={finishingGoogle ? 'One more step' : 'Create your account'}
      subtitle={step === STEP.ROLE ? 'First, who is joining?' : null}
      back={back}
      logoLink={!flow.accountCreated && !finishingGoogle}
    >
      <SeoHelmet
        title="Create account"
        description="Create your free ZedExams account to start practising."
        path="/register"
        noIndex
      />

        <SignupProgress index={stepIndex} total={flowSteps.length + (finishingGoogle || flow.provider === 'google' ? 0 : 1)} />

        {/* ── Step: role select ─────────────────────────────────────────
            No date of birth here and no sign-up buttons here. Both moved
            behind Continue so the learner path can put the age question in
            front of them. */}
        {step === STEP.ROLE && (
          <>
            <div className="text-[10.5px] font-bold uppercase tracking-[1px] text-[color:var(--text-muted)] text-center mb-2.5">
              I am a
            </div>
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <RoleCard
                active={isLearner}
                onClick={() => pickRole('learner')}
                emoji="🎓"
                name="Learner"
                hint={<>Grade 7<br />Exam practice</>}
              />
              <RoleCard
                active={isTeacher}
                onClick={() => pickRole('teacher')}
                emoji="👩‍🏫"
                name="Teacher"
                hint={<>Lesson plans<br />&amp; tools</>}
              />
            </div>

            {/* Context strip */}
            <div
              className="flex items-center gap-2 rounded-[10px] px-3.5 py-2.5 mb-4 min-h-[38px] border"
              style={
                isTeacher
                  ? { background: '#EBF5F1', borderColor: 'rgba(28,100,70,0.2)' }
                  : { background: '#FFF5EC', borderColor: 'rgba(198,123,79,0.25)' }
              }
            >
              <span className="text-[14px] flex-shrink-0" aria-hidden="true">📚</span>
              <span
                className="text-[12.5px] font-medium"
                style={{ color: isTeacher ? '#1C6446' : '#96552F' }}
              >
                {isTeacher
                  ? 'Access lesson plans, schemes of work & teaching tools'
                  : "You'll get access to Grade 7 quizzes & exam practice"}
              </span>
            </div>

            {/* Said BEFORE the learner starts, not sprung on them after the
                account exists: the grown-up step is part of signing up for
                anyone under 18 (GUARDIAN_CONSENT_AGE), and it goes by email
                only (OFFERED_CONTACT_CHANNELS). Shown to every learner, not
                only to minors — the age has not been asked yet. */}
            {isLearner && (
              <p
                className="flex items-start gap-2 rounded-[10px] bg-[#FEF3C7] px-3.5 py-2.5 mb-4 text-[12.5px] font-medium leading-[1.45] text-[#854D0E]"
                data-testid="grown-up-hint"
              >
                <span aria-hidden="true">✉️</span>
                <span>Under 18? After you sign up, we email your grown-up so they can say okay.</span>
              </p>
            )}

            <Button type="button" variant="primary" size="lg" fullWidth onClick={continueFromRole}>
              Continue
            </Button>

            {/* A parent has no card, and a parent who followed an old link
                needs to be told why — otherwise they pick Learner and sign
                up as one. The answer is that they do not need an account. */}
            <p
              className="mt-3 rounded-[10px] bg-[#F4F1EC] px-3.5 py-2.5 text-center text-[12px] leading-relaxed text-[#5A5F6E]"
              data-testid="parent-hint"
            >
              <strong className="font-bold text-[#1A1F2E]">Are you a parent?</strong>{' '}
              {isNativePlatform()
                ? 'You do not need an account. Your child signs up, and we email you to say okay.'
                : 'You do not need an account. Your child signs up, we email you to say okay, and you pay for their plan with your own mobile money number.'}
            </p>
          </>
        )}

        {/* ── Step: the neutral age screen (learners only) ──────────────
            Before any sign-up method, on its own, with a locked first answer
            if this device already gave one today. */}
        {step === STEP.AGE && (
          <AgeGateStep
            onAnswer={handleAgeAnswer}
            lockedDob={lockedDob}
            lockedDobSource={readLockedAgeSource()}
          />
        )}

        {/* ── Step: guardian hand-off (minors only, account already made) ─ */}
        {step === STEP.GUARDIAN && (
          // `guardianEmail` is the pre-WhatsApp key. Read as a fallback so a
          // sign-up that was mid-flight across the deploy lands back on its
          // waiting screen instead of being asked for the contact again.
          (flow.guardianContact || flow.guardianEmail) ? (
            <GuardianConsentSent
              guardianContact={flow.guardianContact || flow.guardianEmail}
              channel={flow.guardianChannel}
              emailCheckNext={flow.provider !== 'google'}
              onContinue={finishSignup}
              // Where a wrong number is caught. It returns to the contact
              // screen rather than to a support form, because the fix is
              // almost always one digit.
              onChangeContact={() => setFlow(writeSignupFlow({
                guardianContact: '', guardianChannel: '', guardianEmail: '',
              }))}
            />
          ) : flow.provider === 'google' && currentUser?.email && !flow.emailOwner ? (
            <GoogleEmailOwnerStep
              email={currentUser.email}
              onMine={() => setFlow(writeSignupFlow({ emailOwner: EMAIL_OWNER.LEARNER }))}
              onAsked={(contact) => setFlow(writeSignupFlow({
                emailOwner: EMAIL_OWNER.GUARDIAN, guardianContact: contact, guardianChannel: 'email',
              }))}
              onSkip={finishSignup}
            />
          ) : (
            <GuardianConsentStep
              childName={form.displayName || userProfile?.displayName || currentUser?.displayName}
              firstContact={flow.guardianDraft}
              emailCheckNext={flow.provider !== 'google'}
              onSent={({ guardianContact, channel }) => setFlow(writeSignupFlow({
                guardianContact, guardianChannel: channel,
              }))}
              onSkip={finishSignup}
              approved={userProfile?.guardian?.consentStatus === 'granted'}
              onCheckApproval={refreshProfile}
            />
          )
        )}

        {/* ── Step: auth. Both methods, on one screen, after the age
            question has already been answered. ───────────────────────── */}
        {step === STEP.AUTH && (
        <>
        {/* The adult attestation for teachers.
            It sits ABOVE both methods and gates BOTH, which is a deliberate
            difference from the brief: that asked for the checkbox on the email
            form and for the Google path to carry the same confirmation in a
            post-Google completion step. No such step exists in this codebase
            — the teacher's school/subjects/province are set later, from inside
            the app, not in a signup completion screen — so building one to
            hold a checkbox would be inventing a screen. Gating both methods
            here is simpler and strictly stronger: no teacher account is
            created without the confirmation,
            by either route. It is stored as `ageConfirmed18Plus: true`, never
            as a date. */}
        {needsAdultConfirmation(form.role) && (
          <div className="mb-4">
            <label
              htmlFor="ageConfirmed18Plus"
              className="flex items-start gap-2.5 rounded-[10px] border border-[#E4E9F0] px-3 py-2.5 cursor-pointer"
            >
              <input
                id="ageConfirmed18Plus"
                name="ageConfirmed18Plus"
                type="checkbox"
                checked={form.ageConfirmed18Plus}
                onChange={(e) => {
                  const { checked } = e.target
                  setForm(f => ({ ...f, ageConfirmed18Plus: checked }))
                  setFieldErrors(prev => (prev.ageConfirmed18Plus ? { ...prev, ageConfirmed18Plus: '' } : prev))
                }}
                aria-invalid={fieldErrors.ageConfirmed18Plus ? 'true' : undefined}
                aria-describedby={fieldErrors.ageConfirmed18Plus ? 'ageConfirmed18Plus-error' : undefined}
                className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 accent-[var(--accent)]"
              />
              <span className="text-[13px] text-[color:var(--text)] leading-[1.45]">
                I confirm that I am 18 years or older
              </span>
            </label>
            {fieldErrors.ageConfirmed18Plus && (
              <p id="ageConfirmed18Plus-error" role="alert" className="text-red-600 text-[11.5px] mt-1">
                {fieldErrors.ageConfirmed18Plus}
              </p>
            )}
          </div>
        )}

        {/* ABOVE both methods, so it is read before either button is pressed.
            It sat under the Create button, which a learner who taps Google
            never scrolls past. One name for the terms everywhere: the page
            at /terms is titled "Terms & Conditions". */}
        <p
          className="flex items-start gap-2 rounded-[10px] bg-[#EEF1FF] px-3.5 py-2.5 mb-4 text-[12.5px] leading-[1.5] text-[#1A1F2E]"
          data-testid="signup-terms"
        >
          <span aria-hidden="true">📄</span>
          <span>
            By signing up, you agree to our{' '}
            <Link to="/terms" className={`${AUTH_TEXT_LINK} text-[var(--accent)]`}>Terms &amp; Conditions</Link>
            {' '}and{' '}
            <Link to="/privacy" className={`${AUTH_TEXT_LINK} text-[var(--accent)]`}>Privacy Policy</Link>.
            {isLearner && ' If you are under 18, your grown-up will be asked to agree too.'}
          </span>
        </p>

        {finishingGoogle ? (
          <div className="space-y-3.5">
            {error && errorBox}
            <Button type="button" variant="primary" size="lg" fullWidth loading={googleLoading} onClick={handleFinishGoogle}>
              {googleLoading ? 'Creating account…' : 'Create my account'}
            </Button>
          </div>
        ) : (
        <>
        <div className="mb-4">
          <GoogleSignInButton
            onClick={handleGoogleSignUp}
            loading={googleLoading}
            disabled={loading}
            label={isTeacher ? 'Sign up with Google as a teacher' : 'Sign up with Google'}
          />
          {error && errorAt === 'google' && <div className="mt-2">{errorBox}</div>}
          <p className="text-[13px] text-[color:var(--text-muted)] mt-2 leading-[1.45]">
            {isTeacher
              ? "You'll add your school, subjects and province in Settings after you sign up."
              : "You'll add your grade on the next screen."}
          </p>
          <div className="flex items-center gap-3 mt-4" aria-hidden="true">
            <span className="h-px flex-1 bg-[#E4E9F0]" />
            <span className="text-[11px] uppercase tracking-[1px] text-[color:var(--text-muted)] font-medium">or use your email</span>
            <span className="h-px flex-1 bg-[#E4E9F0]" />
          </div>
        </div>

        {referralCode && (
          <div
            className="rounded-radius-md border border-emerald-200 bg-emerald-50 px-3 py-2 mb-3 text-xs text-emerald-900"
            role="status"
          >
            🎁 Joining with referral code <strong className="font-mono">{referralCode}</strong> — when
            you go Pro, you and the friend who invited you both get a free month.
          </div>
        )}

        {/* noValidate: our own validateFields drives friendly inline errors +
           scroll-to-first-invalid instead of the browser's native bubbles. */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <Field
            label="Full Name"
            id="displayName"
            value={form.displayName}
            onChange={set('displayName')}
            placeholder="Your full name"
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            icon="👤"
            error={fieldErrors.displayName}
          />

          <Field
            label="Email address"
            id="email"
            type="email"
            value={form.email}
            onChange={set('email')}
            placeholder="your@email.com"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
            icon="✉"
            error={fieldErrors.email}
            hint={askEmailOwner
              ? 'Use an email you or a grown-up can open now. No email? Use Google above.'
              : 'Use an email you can open now. We send it a link to check it is yours. No email? Use Google above.'}
          />

          {askEmailOwner && (
            <EmailOwnerChoice
              value={form.emailOwner}
              error={fieldErrors.emailOwner}
              onChange={(emailOwner) => {
                setForm(f => ({ ...f, emailOwner }))
                setFieldErrors(prev => (prev.emailOwner ? { ...prev, emailOwner: '' } : prev))
                writeSignupFlow({ emailOwner })
              }}
            />
          )}

          <div>
            <label htmlFor="password" className={AUTH_LABEL_CLASS}>Password</label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPw ? 'text' : 'password'}
                value={form.password}
                onChange={set('password')}
                required
                placeholder={`Min ${MIN_PASSWORD_LENGTH} characters`}
                autoComplete="new-password"
                aria-invalid={fieldErrors.password ? 'true' : undefined}
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                className={`${INPUT_CLASS} pr-11 ${fieldErrors.password ? '!border-red-500' : ''}`}
              />
              <EyeButton shown={showPw} onClick={() => setShowPw(v => !v)} />
            </div>
            {fieldErrors.password && (
              <p id="password-error" className="text-red-600 text-[11.5px] mt-1">{fieldErrors.password}</p>
            )}
            {/* Strength bars */}
            <div className="flex gap-1 mt-1.5">
              {[0, 1, 2, 3].map(i => (
                <div
                  key={i}
                  className="h-[3px] flex-1 rounded-[3px] transition-colors"
                  style={{ background: i < score ? STRENGTH_COLORS[score - 1] : '#E4E9F0' }}
                />
              ))}
            </div>
            <p className={`text-[11px] mt-1 ${score >= 3 ? 'text-[#1E9E6B]' : 'text-[color:var(--text-muted)]'}`}>
              {strengthHint}
            </p>
            {/* There is no "Confirm password" field any more: retyping a
                password on a phone keyboard was the slowest field on the form,
                and the eye button shows what was typed instead. */}
            <p className="text-[11px] text-[color:var(--text-muted)] mt-0.5">Tap the eye to check what you typed.</p>
          </div>

          {error && errorAt === 'form' && errorBox}
          {emailTaken && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <p className="text-[14px] font-semibold mb-2">
                This email already has an account. Sign in, or set a new password if you forgot it.
              </p>
              <div className="grid gap-2">
                <Button type="button" variant="secondary" fullWidth className="min-h-[48px]" onClick={() => openSignIn('/login')}>
                  Sign in
                </Button>
                <Button type="button" variant="secondary" fullWidth className="min-h-[48px]" onClick={() => openSignIn('/login?reset=1')}>
                  I forgot my password
                </Button>
              </div>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={loading}
          >
            {loading
              ? 'Creating account…'
              : (isTeacher ? 'Create teacher account' : 'Create Free Account')}
          </Button>
        </form>
        </>
        )}
        </>
        )}

        {/* Once the account exists there is nothing left to sign in to — and
            offering "Already registered?" on the neutral age screen would put
            an escape hatch next to the one question we need answered. */}
        {finishingGoogle ? (
          <p className="text-center text-[13px] text-[color:var(--text-muted)] mt-4 break-words">
            You signed in with Google as <strong>{currentUser.email}</strong>.{' '}
            <button type="button" onClick={useAnotherAccount} disabled={googleLoading} className={`${AUTH_TEXT_LINK} text-[var(--accent)]`}>
              Use another account
            </button>
          </p>
        ) : (step === STEP.ROLE || step === STEP.AUTH) && !flow.accountCreated && (
          <p className="text-center text-[13px] text-[color:var(--text-muted)] mt-4">
            Already registered?{' '}
            <Link to={joinLink('/login', returnPath)} className={`${AUTH_TEXT_LINK} text-[var(--accent)]`}>
              Sign In
            </Link>
          </p>
        )}
    </AuthShell>
  )
}

/* ── helpers ─────────────────────────────────────────────── */

/**
 * The same question for a Google sign-up, whose address we only learn once the
 * account exists. Google has checked it already, so nothing waits on the answer.
 */
function GoogleEmailOwnerStep({ email, onMine, onAsked, onSkip }) {
  const [owner, setOwner] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function next(event) {
    event.preventDefault()
    if (!owner) { setError('Please choose one.'); return }
    if (owner === EMAIL_OWNER.LEARNER) { onMine(); return }
    setError(''); setBusy(true)
    try {
      const result = await sendGuardianConsentRequest({ signInAddress: true })
      onAsked(result?.contactDisplay || email)
    } catch (err) {
      setError(/^functions\/(invalid-argument|resource-exhausted|failed-precondition|unavailable)$/.test(err?.code)
        ? err.message
        : 'We could not send that just now. Please try again.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={next} noValidate className="space-y-3.5">
      <EmailOwnerChoice
        legend={`Whose email is ${email}?`}
        value={owner}
        onChange={(value) => { setOwner(value); setError('') }}
        error={error}
      />
      <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
        {busy ? 'Sending…' : 'Continue'}
      </Button>
      <button type="button" onClick={onSkip} className={`${AUTH_TEXT_LINK} w-full justify-center text-[14px] text-[#6B6560]`}>
        I&apos;ll do this later
      </button>
    </form>
  )
}

function RoleCard({ active, onClick, emoji, name, hint }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        'relative flex flex-col items-center gap-1 px-2.5 pt-4 pb-3 rounded-[14px] border-[1.5px] ' +
        'bg-white text-center select-none cursor-pointer transition-all hover:-translate-y-px hover:shadow-md ' +
        (active
          ? 'border-[var(--accent)] shadow-[0_0_0_3px_rgba(198,123,79,0.10)] bg-[color:var(--accent-bg)]'
          : 'border-[#E4E9F0]')
      }
    >
      <span
        className={
          'absolute top-[9px] right-[9px] w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center text-[9px] font-bold transition-all ' +
          (active
            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
            : 'border-[#E4E9F0] bg-white text-transparent')
        }
        aria-hidden="true"
      >
        {/* Only draw the tick when picked: an unpicked card used to keep a
            transparent "✓" in the DOM, which contrast checks read as 1:1 text. */}
        {active ? '✓' : null}
      </span>
      <span className="text-[28px]" aria-hidden="true">{emoji}</span>
      <span className="text-[13.5px] font-semibold text-[color:var(--text)]">{name}</span>
      <span className="text-[11px] text-[color:var(--text-muted)] leading-[1.35]">{hint}</span>
    </button>
  )
}

function Field({ label, id, icon, type = 'text', error, hint, ...rest }) {
  return (
    <div>
      <label htmlFor={id} className={AUTH_LABEL_CLASS}>{label}</label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={type}
          required
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={`${INPUT_CLASS} ${icon ? 'pr-11' : ''} ${error ? '!border-red-500' : ''}`}
          {...rest}
        />
        {icon && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)] text-[15px] leading-none pointer-events-none" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-red-600 text-[11.5px] mt-1">{error}</p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-[12px] text-[color:var(--text-muted)] mt-1 leading-[1.45]">{hint}</p>
      )}
    </div>
  )
}

/**
 * How far through sign-up this is.
 *
 * Deliberately dumb — it is handed a position and a total and draws them. The
 * `aria-hidden` bar plus the readable "Step 2 of 4" is the pairing that works
 * in both directions: a sighted child gets the glance, a screen reader gets a
 * sentence instead of a decorative div.
 */
function SignupProgress({ index, total }) {
  if (!Number.isFinite(total) || total < 2) return null
  const pct = Math.round(((index + 1) / total) * 100)
  return (
    <div className="flex items-center gap-2.5 mb-5">
      <div
        aria-hidden="true"
        className="flex-1 h-[6px] rounded-full bg-[#EDE7DF] overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-[11px] font-black text-[#6B655C] whitespace-nowrap">
        Step {index + 1} of {total}
      </span>
    </div>
  )
}
