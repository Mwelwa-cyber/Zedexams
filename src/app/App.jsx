import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth, hasAuthSessionHint } from '../contexts/AuthContext'
import { useTheme, applyThemeToBody, applyTeacherTheme, DEFAULT_THEME } from '../contexts/ThemeContext'
import { isDarkReadingThemeId } from '../contexts/readingThemeCore'
import { isLightPinnedPath, setLightPinned } from '../contexts/lightPinnedRoutes'
import { getTeacherTheme } from '../contexts/teacherThemeCore'
import { readingThemeFor } from '../contexts/teacherPapersTheme'
import TeacherThemeSync from '../contexts/TeacherThemeSync'
import ReadingThemeSync from '../contexts/ReadingThemeSync'
import { useDataSaver } from '../contexts/DataSaverContext'
import { PlatformSettingsProvider } from '../contexts/PlatformSettingsContext'
import { MaintenanceBanner, AndroidUpdateBanner } from '../features/platformNotices'
import { AnnouncementBanner } from '../features/announcements'
import { SubscriptionStatusBanner } from '../features/subscription'
import PortalRouteGuard from './guards/PortalRouteGuard'
import ProtectedRoute from './guards/ProtectedRoute'
import { TEACHER_NOT_FOUND_ROUTE, TEACHER_ROUTES } from './routes/teacherRoutes'
import lazyWithPreload from './routes/lazyWithPreload'
import AdminMfaGate from './guards/AdminMfaGate'
import LearnerOnlyRoute from './guards/LearnerOnlyRoute'
import PapersOnlyForTeachers from './guards/PapersOnlyForTeachers'
import LearnerSetupGate from './guards/LearnerSetupGate'
import MissingProfileRecovery from './guards/MissingProfileRecovery'
import Navbar from '../components/layout/Navbar'
import { getRoleLandingPath } from '../utils/navigation'
import { readsPapersOnly } from '../shared/utils/papersOnly'
import { isLearnerRole } from '../utils/permissions'
import { isWithinVerificationGrace } from '../utils/verification'
import { isNativePlatform } from '../utils/runtime'
import PageLoader from '../shared/components/PageLoader'
import FullScreenLoader from '../shared/components/FullScreenLoader'
import { whenFirstPageDrawn } from './firstPageDrawn'
import { OfflineIndicator } from '../offline'
import UpdatePrompt from '../shared/components/UpdatePrompt'
import LearningMomentToasts from '../shared/components/LearningMomentToasts'
import CookieConsentBanner from '../components/ui/CookieConsentBanner'
import ErrorBoundary from '../shared/components/ErrorBoundary'
import ScrollToTop from '../shared/components/ScrollToTop'
import NativeBackFallback from './NativeBackFallback'
import { installPopGuard } from '../shared/utils/navHistoryCore.js'
import NotificationLinkListener from './NotificationLinkListener'
import StudyWidgetLink from './StudyWidgetLink'
import CrashPageLogger from './CrashPageLogger'
import LearnerTextSize from './LearnerTextSize'
import VisitorTracker from '../components/ui/VisitorTracker'
import PresenceHeartbeat from '../components/ui/PresenceHeartbeat'
import { ActiveAssignmentSync } from '../hooks/useActiveAssignmentSync'
import { ResultOutboxSync } from '../hooks/useResultOutboxSync'

// Before <BrowserRouter> mounts, so a page that asks before Back hears it first.
installPopGuard()

// The saved reading theme applies EVERYWHERE, public routes included. The
// old PUBLIC_THEME_PATHS pin reset /login, /papers, /pricing, … to the brand
// default on navigation, which meant a learner who chose Midnight watched
// the site flash back to a light palette on every public page (and, worse,
// mixed states: boot.js paints the saved theme pre-paint, then the pin
// yanked it away after hydration). Public surfaces are Midnight-capable
// now, so the pin's original job is gone.
//
// The two REVIEW previews stay pinned: a redesign has to be looked at in
// the brand's own colours, not whichever theme the reviewing account
// happens to have saved.
function isBrandPinnedPath(pathname) {
  return pathname === '/teacher/dashboard-preview'
    || pathname.startsWith('/teacher/register-preview')
}

// The teacher workspace paints its own surface (--zt-surface via the
// data-theme tokens), so while it is showing, the browser-chrome colour must
// come from the TEACHER theme, not the learner palette — otherwise a Night
// workspace sits under a pale-blue status bar on mobile/PWA.
function isTeacherWorkspacePath(pathname) {
  return pathname.startsWith('/teacher') && !isBrandPinnedPath(pathname)
}

function ThemeApplicator() {
  const { theme, lightTheme, teacherTheme } = useTheme()
  const { isTeacher, isAdmin } = useAuth()
  const papersOnly = readsPapersOnly({ isTeacher, isAdmin })
  const { pathname } = useLocation()
  useEffect(() => {
    // Sign-in / sign-up stay light whatever the device or saved theme says
    // (contexts/lightPinnedRoutes.js). A learner on a light palette keeps it;
    // only a dark one is swapped for the brand default.
    const lightPinned = isLightPinnedPath(pathname)
    setLightPinned(lightPinned)
    const root = document.documentElement
    root.classList.toggle('light-pinned', lightPinned)
    const schemeMeta = document.querySelector('meta[name="color-scheme"]')
    if (schemeMeta) schemeMeta.setAttribute('content', lightPinned ? 'only light' : 'light dark')
    // Re-applied every navigation so the pin both takes and lifts: the store
    // holds Night back from the attribute only while the pin is on.
    applyTeacherTheme(teacherTheme)
    // The past papers follow a teacher's own light or dark choice.
    const ownTheme = readingThemeFor({ pathname, papersOnly, theme, lightTheme, teacherTheme })
    const readingTheme = lightPinned && isDarkReadingThemeId(ownTheme) ? DEFAULT_THEME : ownTheme
    applyThemeToBody(isBrandPinnedPath(pathname) ? DEFAULT_THEME : readingTheme)
    // applyThemeToBody just set <meta name="theme-color"> from the learner
    // palette; override it with the workspace surface where that is what is
    // actually on screen.
    if (isTeacherWorkspacePath(pathname)) {
      const meta = document.querySelector('meta[name="theme-color"]')
      const surface = getTeacherTheme(teacherTheme)?.tokens?.surface
      if (meta && surface) meta.setAttribute('content', surface)
    }
  }, [pathname, papersOnly, theme, lightTheme, teacherTheme])
  return null
}

const Login = lazyWithPreload(() => import('../features/auth/pages/Login'))
const Register = lazy(() => import('../features/auth/pages/Register'))
const AuthAction = lazy(() => import('../features/auth/pages/AuthAction'))
const VerifyEmail = lazy(() => import('../features/auth/pages/VerifyEmail'))
// The learner home experience (2026-07 rebuild): mobile-first dashboard +
// term-organised subject pages. The pre-redesign GradeHub it replaced was
// kept at /dashboard/classic as a transition fallback until 2026-08-20,
// when the transition finished and the fallback was retired.
const LearnerLayout = lazyWithPreload(() => import('../features/learnerHome/components/LearnerLayout'))
const LearnerHomePage = lazyWithPreload(() => import('../features/learnerHome/pages/LearnerHomePage'))
const LearnerSubjectPage = lazy(() => import('../features/learnerHome/pages/LearnerSubjectPage'))
const LearnerNotificationsPage = lazy(() => import('../features/notifications/pages/LearnerNotificationsPage'))
const LearnerProfilePage = lazy(() => import('../features/learnerHome/pages/LearnerProfilePage'))
const LearnerSchoolCalendarPage = lazy(() => import('../features/learnerHome/pages/LearnerSchoolCalendarPage'))
// First-run setup (grade → subjects). Mounted bare:
// the mockup hides the nav here, because setup is not somewhere you tab away
// from half-done.
const LearnerSetupPage = lazy(() => import('../features/learnerOnboarding/pages/LearnerSetupPage'))
const GuardianZonePage = lazy(() => import('../features/learnerHome/pages/GuardianZonePage'))
const ProfilePage = lazy(() => import('../features/learnerDashboard/pages/ProfilePage'))

/**
 * /profile is role-branched (step 10): learners get the prototype-v6
 * "My Profile" view (it brings its own LearnerShell); every other role
 * keeps the shared ProfilePage under the classic Navbar. The branch
 * lives here because App.jsx is the one file licensed to lazy-mount
 * feature pages directly (test:import-boundaries' route-table rule).
 *
 * A TEACHER never reaches the `else` here: PortalRouteGuard sends them to
 * `/settings/profile`, their own profile panel inside the teacher shell,
 * before this component renders. That is on purpose and it is not
 * belt-and-braces — this branch had no teacher arm at all, so a teacher
 * got the LEARNER header (Notes, Lessons, Practise) over a page whose own
 * back link read "Back to Teacher", and a stashed `/profile` returned them
 * to it on every sign-in. The redirect lives in the guard rather than here
 * because the same hole is reachable through `/my-badges`, `/subscription`
 * and any link somebody adds next; see utils/portalRedirects.
 *
 * So what is left below is the ADMIN (and any unrecognised role) arm.
 */
function ProfileRoute() {
  const { userProfile } = useAuth()
  // The canonical set — a legacy 'student' account is a learner and gets the
  // learner profile, not the teacher-chrome one.
  if (isLearnerRole(userProfile)) return <LearnerProfilePage />
  return <><Navbar /><ProfilePage /></>
}
// My Progress + Study Plan (prototype v26). The Study Plan REPLACES the
// pre-redesign AI study-plan page, which rendered in the old Navbar
// chrome and generated a plan from a model call; this one is built from
// the learner's own weak topics and deep-links into real practice.
const MyProgressPage = lazyWithPreload(() => import('../features/learnerProgress/pages/MyProgressPage'))
const StudyPlanPage = lazy(() => import('../features/learnerProgress/pages/StudyPlanPage'))
const StudyTimetablePage = lazy(() => import('../features/studyTimetable/pages/StudyTimetablePage'))
const FocusRoomPage = lazy(() => import('../features/focusRoom/pages/FocusRoomPage'))
// Z-Study "Take a quiz": subject, topic and length, then topic-quiz questions
// one at a time with Z's answer straight away, inside the learner shell.
const TakeQuizPage = lazy(() => import('../features/papers/takeQuiz/TakeQuizPage'))
// Z-Study "Study a topic": a topic, its score, and Set as goal.
const StudyTopicPage = lazy(() => import('../features/learnerProgress/pages/StudyTopicPage'))
// Exam timetable hub: /timetable is the interactive per-grade exam schedule
// (Firestore-driven with a bundled fallback); /timetable/pdf keeps the inline
// viewer for the official ECZ PDF because Android/Capacitor WebViews silently
// drop external PDF links.
const ExamTimetablePage = lazy(() => import('../features/examTimetable/pages/ExamTimetablePage'))
const TimetableViewerPage = lazy(() => import('../features/learnerDashboard/pages/TimetableViewerPage'))
const QuizList = lazy(() => import('../features/quiz/pages/QuizList'))

const QuizRunner = lazy(() => import('../features/quiz/pages/QuizRunnerV2'))
const QuizResults = lazy(() => import('../features/quiz/pages/QuizResultsV2'))
// Slide-based interactive lessons. /lessons/:lessonId opens the slide
// player; the learner-facing LIST is retired (the mockup's one reading
// surface is the Notes tab), so /lessons redirects there. The teacher
// panel uses LessonEditor under /teacher/lessons for authoring, and
// LearnerLessonsList remains for that side of the house.
const LessonPlayer    = lazy(() => import('../features/lessons/pages/LessonPlayer'))
// A lesson that Blop, Puff and Zing teach step by step, from the Lessons tab
// beside Notes. The moving friends and their voices come only with this page.
const GuidedLessonPage = lazy(() => import('../features/guidedLessons/pages/GuidedLessonPage'))

// Notes Studio admin — replaces the old slide-builder at /admin/lessons
const AdminNotesList    = lazy(() => import('../features/notes/pages/AdminNotesList').then(m => ({ default: m.AdminNotesList })))
const AdminNoteEditor   = lazy(() => import('../features/notes/pages/AdminNoteEditor').then(m => ({ default: m.AdminNoteEditor })))
const AdminNoteImport   = lazy(() => import('../features/notes/pages/AdminNoteImport').then(m => ({ default: m.AdminNoteImport })))
const AdminLessonGuides = lazy(() => import('../features/notes/pages/AdminLessonGuides'))
const AdminVisualNotesGenerator = lazy(() => import('../features/notes/pages/AdminVisualNotesGenerator').then(m => ({ default: m.AdminVisualNotesGenerator })))

// Notes Studio learner — /notes list + reader, gated by LearnerGate
const LearnerNotesList  = lazyWithPreload(() => import('../features/notes/pages/LearnerNotesList').then(m => ({ default: m.LearnerNotesList })))
const LearnerNoteRead   = lazy(() => import('../features/notes/pages/LearnerNoteRead').then(m => ({ default: m.LearnerNoteRead })))
// Reader-engine preview (learner redesign step 3) — fixture data only.
const NoteReaderPreview = lazy(() => import('../features/notes/pages/ReaderPreview'))
const LearnerGate       = lazy(() => import('../features/notes/components/LearnerGate').then(m => ({ default: m.LearnerGate })))
const OfflineLibraryPage = lazy(() => import('../offline/OfflineLibraryPage.jsx'))
const LearnerDownloadsPage = lazy(() => import('../offline/LearnerDownloadsPage.jsx'))
const ZedExamsSettings = lazy(() => import('../features/accountSettings/pages/zedexams-settings'))
const TeacherSettings = lazy(() => import('../features/teacherSettings/TeacherSettings'))
const LearnerSettingsRoute = lazy(() => import('../features/learnerSettings/pages/LearnerSettingsRoute'))
// The learner chrome (page column + 4-tab nav) for the settings screen,
// which is not mounted through the LearnerLayout route group because
// /settings/* also serves the detail panels and other roles.
const LearnerShell = lazy(() => import('../features/learnerHome/components/LearnerShell'))
const PaywallHost = lazy(() => import('../features/subscription/components/PaywallHost'))
const PostUpgradeContinuation = lazy(() => import('../features/subscription/components/PostUpgradeContinuation'))
const NativePlayBillingSync = lazy(() => import('../features/subscription/components/NativePlayBillingSync'))
const LockedFeatureModal = lazy(() => import('../features/subscription/components/LockedFeatureModal'))
const QuizLimitPopup = lazy(() => import('../features/subscription/components/QuizLimitPopup'))
const MySubscriptionRoute = lazy(() => import('../features/subscription/pages/MySubscriptionRoute'))
const LearnerSubscriptionPage = lazy(() => import('../features/subscription/pages/LearnerSubscriptionPage'))
const UnlockSheetHost = lazy(() => import('../features/subscription/components/UnlockSheetHost'))
const PlanEndingPopup = lazy(() => import('../features/subscription/components/PlanEndingPopup'))
const TeacherGiftPopup = lazy(() => import('../features/subscription/components/TeacherGiftPopup'))
const WinUpgradeHost = lazy(() => import('../features/subscription/components/WinUpgradeHost'))
const FocusTimerHost = lazy(() => import('../features/focusRoom/components/FocusTimerHost'))
const SurveyPrompt = lazy(() => import('../components/ui/SurveyPrompt'))
const SignupPlanReturn = lazy(() => import('./SignupPlanReturn'))
const NotesSeedAutoSync = lazy(() => import('../features/notes/components/NotesSeedAutoSync').catch(leftOut))
const SlotReminders = lazy(() => import('../features/studyTimetable/components/SlotReminders'))
const StudioFeedbackPrompt = lazy(() => import('../features/studioFeedback/components/StudioFeedbackPrompt').catch(leftOut))
const NotFound = lazy(() => import('../components/ui/NotFound'))

/**
 * Holds back the parts of the app that do nothing without an account, so a
 * visitor on a slow phone never downloads them. Being lazy is not enough: a
 * lazy part is fetched as soon as it is drawn, even when it draws nothing.
 */
function SignedInOnly({ role = 'currentUser', children }) {
  return useAuth()[role] ? <Suspense fallback={null}>{children}</Suspense> : null
}

/**
 * For a staff part drawn over every page. Its file is not in the offline
 * install (scripts/lib/swStaffFiles.mjs), so without internet it can be
 * missing, and then it is left out: it must never take the page down with it.
 */
function leftOut() {
  return { default: () => null }
}

// lazyWithPreload so main.jsx can fetch the home page before React's first
// render (see preloadHomePage below).
const Marketing = lazyWithPreload(() => import('../features/marketing/pages/Marketing'))
const AppWelcome = lazy(() => import('../features/marketing/pages/AppWelcome'))

/**
 * Download the home page's chunk ahead of the first render. main.jsx waits for
 * this on a prerendered "/" so React's first commit is the live home page, not
 * a loader: createRoot clears the prerendered copy on that first commit, and a
 * loader there wiped the page off the screen for several seconds on slow
 * phones (PageSpeed, 21 Dec 2026: LCP 15.9 s). Never rejects.
 * @returns {Promise<void>}
 */
export function preloadHomePage() {
  return Marketing.preload()
}

/** Start the sign-in page's own file at once, for a visit that opens on it. */
export function preloadLoginPage() {
  return Login.preload()
}

/** The same wait for the saved /papers page, which holds the list of papers. */
export function preloadPapersPage() {
  return Promise.all([LearnerLayout.preload(), PastPapersHub.preload()]).then(() => {})
}

/**
 * Start downloading the learner's menu and Home while the session is still
 * being restored. Neither depends on who the user is, and asking for them only
 * afterwards put two more waits, one after the other, in front of Home.
 * main.jsx calls this for a device that is signed in. Never rejects.
 * @returns {Promise<void>}
 */
export function preloadLearnerHome() {
  return Promise.all([LearnerLayout.preload(), LearnerHomePage.preload()]).then(() => {})
}

/**
 * Once Home has settled, fetch the other four tabs' pages while nothing else is
 * going on, so the first tap on each opens at once. Skipped for a learner
 * saving data and on a very slow link, where Home needs the line to itself.
 */
function LearnerTabWarmUp() {
  const onHome = useLocation().pathname === '/dashboard'
  const { dataSaver } = useDataSaver()
  useEffect(() => {
    const line = navigator.connection
    if (!onHome || dataSaver || line?.saveData || /2g/.test(line?.effectiveType ?? '')) return undefined
    const id = setTimeout(() => {
      // One after another, never four downloads at once.
      [LearnerNotesList, PastPapersHub, MyProgressPage, GamesHub]
        .reduce((before, page) => before.then(() => page.preload()), Promise.resolve())
    }, 4000)
    return () => clearTimeout(id)
  }, [onHome, dataSaver])
  return null
}
const Plans = lazy(() => import('../features/marketing/pages/Plans'))
const TeachersLanding = lazy(() => import('../features/marketing/pages/TeachersLanding'))
const AiTeam = lazy(() => import('../features/marketing/pages/AiTeam'))
const GradePackLanding = lazy(() => import('../features/marketing/pages/GradePackLanding'))
const PrivacyPolicy = lazy(() => import('../features/marketing/pages/PrivacyPolicy'))
const Terms = lazy(() => import('../features/marketing/pages/Terms'))
// Public consent/preferences page — no auth, so the cookie banner can link
// signed-out visitors somewhere they can actually change their decision.
const CookiePreferences = lazy(() => import('../features/marketing/pages/CookiePreferences'))
// Public account-deletion request page — the no-login deletion route Google
// Play's Data safety form links to. Must stay reachable signed out.
const DeleteAccountRequest = lazy(() => import('../features/marketing/pages/DeleteAccountRequest'))
// Child safety standards — the page Play's CSAE declaration links to.
const ChildSafety = lazy(() => import('../features/marketing/pages/ChildSafety'))
const PastPapersHub = lazyWithPreload(() => import('../features/papers/pages/PastPapersHub'))
const PapersLeaderboard = lazy(() => import('../features/papers/pages/PapersLeaderboard'))
const PastPaperViewer = lazy(() => import('../features/papers/pages/PastPaperViewer'))
const PastPaperPractice = lazy(() => import('../features/papers/pages/PastPaperPractice'))
const PaperQuizPage = lazy(() => import('../features/papers/quiz/pages/PaperQuizPage'))
// Topic quizzes: ten past-paper questions on one topic, across years.
const TopicQuizHubPage = lazy(() => import('../features/papers/topics/TopicQuizHubPage'))
const TopicQuizPage = lazy(() => import('../features/papers/topics/TopicQuizPage'))
const MyPapersHistory = lazy(() => import('../features/papers/pages/MyPapersHistory'))
const AdminPastPapers = lazy(() => import('../features/adminPastPapers/pages/AdminPastPapers'))
const PastPaperStudio = lazy(() => import('../features/adminPastPapers/pages/PastPaperStudio'))
const ExplanationReview = lazy(() => import('../features/adminPastPapers/pages/ExplanationReview'))
const StatusPage = lazy(() => import('../features/marketing/pages/StatusPage'))
// Audit C5 — SEO blog. Markdown-driven, posts ship in the bundle.
const BlogIndex = lazy(() => import('../features/blog/pages/BlogIndex'))
const BlogPost = lazy(() => import('../features/blog/pages/BlogPost'))

// Admin section
const AdminLayout = lazy(() => import('../features/adminShell/pages/AdminLayout'))
const AdminDashboard = lazy(() => import('../features/adminHome/pages/AdminDashboard'))
const AdminNotFound = lazy(() => import('../features/adminShell/pages/AdminNotFound'))
// Mandatory MFA enrolment page — admin-only, rendered full-screen (no admin
// chrome) so a not-yet-enrolled admin gets one focused task.
const MfaSetupPage = lazy(() => import('../features/adminMfa/pages/MfaSetupPage'))
const CreateQuiz = lazy(() => import('../features/quizEditor/pages/CreateQuizV2'))
const AdminCsvImport = lazy(() => import('../features/adminContent/pages/AdminCsvImport'))
const WipedDataPage = lazy(() => import('../features/adminContent/pages/WipedDataPage'))
const TopicTaggingPage = lazy(() => import('../features/adminContent/pages/TopicTaggingPage'))
const ManageContent = lazy(() => import('../features/adminContent/pages/ManageContent'))
const AdminResults = lazy(() => import('../features/adminLearners/pages/AdminResults'))
const ContentApprovals = lazy(() => import('../features/adminContent/pages/ContentApprovals'))
const QuestionReviewQueue = lazy(() => import('../features/adminQuestionBank/pages/QuestionReviewQueue'))
const ImportQuestionBankPanel = lazy(() => import('../features/adminQuestionBank/pages/ImportQuestionBankPanel'))
const FeedbackInbox = lazy(() => import('../features/adminFeedback/pages/FeedbackInbox'))
const ReportsInbox = lazy(() => import('../features/adminFeedback/pages/ReportsInbox'))
const SurveysAdmin = lazy(() => import('../features/adminFeedback/pages/SurveysAdmin'))
const WhatsAppChats = lazy(() => import('../features/adminFeedback/pages/WhatsAppChats'))
const QuestionReports = lazy(() => import('../features/adminFeedback/pages/QuestionReports'))
const PaymentsPanel = lazy(() => import('../features/adminPayments/pages/PaymentsPanel'))
const PlanRemindersPanel = lazy(() => import('../features/adminPayments/pages/PlanRemindersPanel'))
const PaymentProblemsPanel = lazy(() => import('../features/adminPayments/pages/PaymentProblemsPanel'))
const BulkGrantTrialsPanel = lazy(() => import('../features/adminTrials/pages/BulkGrantTrialsPanel'))
const AdminLearners = lazy(() => import('../features/adminLearners/pages/AdminLearners'))
const AdminLearnerProfile = lazy(() => import('../features/adminLearners/pages/AdminLearnerProfile'))
const GenerationsAdmin = lazy(() => import('../features/adminContent/pages/GenerationsAdmin'))
const CbcKbAdmin = lazy(() => import('../features/adminCbcKb/pages/CbcKbAdmin'))
const PictureBankAdmin = lazy(() => import('../features/visualStudio/pages/PictureBankAdmin'))
const VisualStudioAdmin = lazy(() => import('../features/visualStudio/pages/VisualStudioAdmin'))
const CurriculumReplaceStudio = lazy(() => import('../features/adminCurriculum/pages/CurriculumReplaceStudio'))
const CurriculumUploadPanel = lazy(() => import('../features/adminCurriculum/pages/CurriculumUploadPanel'))
const AdminAiCosts = lazy(() => import('../features/adminAiCosts/pages/AdminAiCosts'))
const AdminPuffAnswers = lazy(() => import('../features/puffAnswers/pages/AdminPuffAnswers'))
const AdminVoice = lazy(() => import('../features/adminVoice/pages/AdminVoice'))
const AdminAppCheck = lazy(() => import('../features/adminAppCheck/pages/AdminAppCheck'))
const AdminUsersList = lazy(() => import('../features/adminUsers/pages/AdminUsersList'))
const AdminUserProfile = lazy(() => import('../features/adminUsers/pages/AdminUserProfile'))
const AdminSettings = lazy(() => import('../features/adminSettings/pages/AdminSettings'))
const AnnouncementsAdmin = lazy(() => import('../features/announcements/pages/AnnouncementsAdmin'))
const AdminActivityLog = lazy(() => import('../features/adminAnalytics/pages/AdminActivityLog'))
const AdminAnalytics = lazy(() => import('../features/adminAnalytics/pages/AdminAnalytics'))
const AdminVisitors = lazy(() => import('../features/adminAnalytics/pages/AdminVisitors'))

// Admin — Agents (operating-model dashboard)
const AgentsHome      = lazy(() => import('../features/agentsConsole/pages/AgentsHome').then(m => ({ default: m.AgentsHome })))
const AgentsAllJobs   = lazy(() => import('../features/agentsConsole/pages/AgentsHome').then(m => ({ default: m.AgentsAllJobs })))
const AgentProfile    = lazy(() => import('../features/agentsConsole/pages/AgentsHome').then(m => ({ default: m.AgentProfile })))
const EmailDraftsPage = lazy(() => import('../features/agentsConsole/pages/EmailDraftsPage'))
const AgentJobDetail  = lazy(() => import('../features/agentsConsole/pages/AgentJobDetail'))
const CompanyHQ       = lazy(() => import('../features/companyHQ/pages/CompanyHQ').then(m => ({ default: m.CompanyHQ })))

// Internal UI audit page at /dev/ui — see the route comment below.
const UiAuditPage     = lazy(() => import('../features/uiAudit/pages/UiAuditPage'))

// Zedphonics: children's reading lessons. See the route comment below.
const ZedphonicsHomePage     = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsHomePage })))
const ZedphonicsPaidOnly     = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsPaidOnly })))
const ZedphonicsAlphabetPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsAlphabetPage })))
const ZedphonicsBirdsPage    = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsBirdsPage })))
const ZedphonicsPicturesPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsPicturesPage })))
const ZedphonicsWordsPage    = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsWordsPage })))
const ZedphonicsCheckPage    = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsCheckPage })))
const ZedphonicsEverydayPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsEverydayPage })))
const ZedphonicsStoriesPage  = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsStoriesPage })))
const ZedphonicsTeacherPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsTeacherPage })))
const ZedphonicsClassPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsClassPage })))
const ZedphonicsGuidePage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsGuidePage })))
const ZedphonicsSoundsPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsSoundsPage })))
const ZedphonicsWorksheetsPage = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsWorksheetsPage })))
const ZedphonicsLessonPage   = lazy(() => import('../features/zedphonics/pages/Zedphonics').then(m => ({ default: m.ZedphonicsLessonPage })))


// Audit A3 PR 1 — parent portal (public read-only progress view).
const ParentProgressView = lazy(() => import('../features/parentPortal/pages/ParentProgressView'))

// The URL requestGuardianUnlock has mailed every guardian since it
// shipped. OUTSIDE the parent guard on purpose — the recipient may have
// no account at all, and the page says what the request is before it
// asks them to make one.
const GuardianUnlock = lazy(() => import('../features/parentPortal/pages/GuardianUnlock'))
// What /family/* shows now the parent app is retired. A page, not a redirect:
// RootRedirect sends a signed-in parent back to /family, so a redirect home loops.
const FamilyClosed = lazy(() => import('../features/parentPortal/pages/FamilyClosed'))
// What a guardian can still do now the parent app is closed: answer a child's
// deletion request and withdraw their own consent. Signed-in, but ANY role —
// the page is addressed to an account, not to a portal — so it sits outside
// LearnerOnlyRoute; the callables behind it authorise by the caller's uid.
const GuardianHomePage = lazy(() => import('../features/parentPortal/pages/GuardianHomePage'))
const GuardianRequestPage = lazy(() => import('../features/parentPortal/pages/GuardianRequestPage'))

// Teacher section. The /teacher/* routes themselves live in
// app/routes/teacherRoutes.jsx — declared as data so a spec can
// render every one of them and fail if the shared shell is missing. Add a
// teacher page there. TeacherLayout is still imported here for the
// role-branched Settings page below, which is a /settings route.
const TeacherLayout = lazy(() => import('../features/teacherShell/pages/TeacherLayout'))
// Class List + Register preview — mock data only, intentionally unguarded.
// Teacher — AI Generators. Mounted by app/routes/teacherRoutes.jsx; the
// admin copies that used to be imported here are redirects now (see the
// /admin/generate/* routes below).
// Teacher — Visual Studio (ZedExams Picture & Diagram Studio). Self-contained
// feature module under src/features/visualStudio/.

// Teacher — Library
const LibraryItemDetail = lazy(() => import('../features/teacherLibrary/pages/LibraryItemDetail'))
const PublicShareView = lazy(() => import('../features/teacherLibrary/pages/PublicShareView'))

// Daily Exams (auth required)
// The Daily Quiz replaced the Daily Exam rotation in 2026-08. ExamResultsPage
// stays mounted so a learner's PAST daily-exam attempts remain readable —
// retiring the mechanism must not delete their history.
const DailyQuizPage      = lazy(() => import('../features/dailyQuiz/pages/DailyQuizPage'))
const DailyQuizLeaderboard = lazy(() => import('../features/dailyQuiz/pages/DailyQuizLeaderboard'))
const ExamResultsPage    = lazy(() => import('../features/dailyExams/pages/ExamResultsPage'))
// The prototype-v23 weekly board. It replaced the filter-driven daily
// page: grade is auto-scoped from the profile (no grade browsing on the
// child UI) and points accumulate Monday-to-Sunday rather than resetting
// every night.

// Public games (no auth)
const GamesHub = lazyWithPreload(() => import('../features/games/pages/GamesHub'))
const PlayGame = lazy(() => import('../features/games/pages/PlayGame'))
const DuelRace = lazy(() => import('../features/games/pages/DuelRace'))
const DuelLive = lazy(() => import('../features/games/pages/DuelLive'))
const SpellingBee = lazy(() => import('../features/games/pages/SpellingBee'))
const SpellingBeePlay = lazy(() => import('../features/games/pages/SpellingBeePlay'))
const GamesLeaderboard = lazy(() => import('../features/games/pages/GamesLeaderboard'))
const StickerCollection = lazy(() => import('../features/games/pages/StickerCollection'))
const KnowZambiaMenu = lazy(() => import('../features/games/pages/KnowZambiaMenu'))
const DailyIntro = lazy(() => import('../features/games/pages/DailyIntro'))

// Admin — games seed importer
const GamesSeedAdmin = lazy(() => import('../features/games/pages/GamesSeedAdmin'))
const SpellingAdmin = lazy(() => import('../features/games/pages/SpellingAdmin'))
const AdminDailyQuizPage = lazy(() => import('../features/adminDailyQuiz/pages/AdminDailyQuizPage'))

// Quiz editor (shared by admin + teacher)
const EditQuiz = lazy(() => import('../features/quizEditor/pages/EditQuizV2'))

// Lifts the Android in-app splash (index.html + /public/zx-splash.js) once
// the app has DECIDED its first real screen — not on bare App mount. The
// splash overlays the whole boot at max z-index, so FullScreenLoader
// ("Welcome back… / Loading your workspace…") runs invisibly underneath it;
// calling hide() before the auth decision would lift the splash onto that
// loader mid-boot (the recorded launch-order bug). `settled` mirrors the
// conditions under which RootRedirect/ProtectedRoute stop rendering
// FullScreenLoader: auth restore finished, and — for a signed-in user — the
// profile round-trip resolved one way or the other (profileIssue renders
// MissingProfileRecovery, which IS a decided screen). From there
// firstPageDrawn.js looks for the page itself, so the splash reveals a finished
// screen. Its own 10s failsafe bounds the end, and its 2.6s minimum holds only
// on the first start after installing; on the website
// this is a no-op because the splash controller already removed itself.
function SplashDismissal() {
  const { currentUser, userProfile, loading, authReady, profileIssue } = useAuth()
  // `authReady` joins the condition for the same reason the guards now gate on
  // it: `!loading` can be the watchdog giving up rather than Firebase
  // answering, and lifting the splash onto a screen that is about to redirect
  // is the launch-order bug this component exists to avoid.
  const settled = authReady && !loading && (!currentUser || !!userProfile || !!profileIssue)
  // "/" only sends a signed-in person on to their own Home.
  const signedIn = !!currentUser && !profileIssue
  useEffect(() => {
    if (!settled || !window.ZedSplash) return undefined
    return whenFirstPageDrawn({
      main: () => document.getElementById('main'),
      moving: () => signedIn && window.location.pathname === '/',
      lift: () => { window.ZedSplash?.hide?.() },
    })
  }, [settled, signedIn])
  return null
}

/** /admin/zedphonics/lesson/s is /zedphonics/lesson/s now. */
function ZedphonicsMoved() {
  const { pathname, search } = useLocation()
  return <Navigate to={pathname.replace('/admin', '') + search} replace />
}

function RootRedirect() {
  const { currentUser, userProfile, loading, authReady, isAdmin, isTeacher, profileIssue, needsEmailVerification } = useAuth()
  // Cold-start race: Firebase restores the persisted session asynchronously,
  // so on the first frames `currentUser` is still null even for a returning
  // logged-in user. Rendering <Marketing /> here is what made the app flash
  // the public marketing page for a few seconds before redirecting to the
  // dashboard. While auth is still resolving AND this device has a known
  // session, hold on the loader instead of flashing Marketing. A signed-out
  // visitor (no hint) still falls straight through to Marketing with no
  // spinner.
  //
  // The hint is a fast path, not the gate. It lives in localStorage while the
  // session lives in IndexedDB, so the two can desynchronise (partial site-data
  // clearing, localStorage eviction) and leave a signed-in learner with no
  // hint — who then gets Marketing on their own root URL. `authReady` is the
  // gate because it is the same fact Firebase actually reports. For a signed-out
  // visitor it resolves in the first tick (no stored user, no network), so the
  // public page is not held up; the hint still picks the warmer copy for the
  // returning user who does have one.
  //
  // On the website a visitor with no hint gets the public page straight away,
  // while auth is still resolving, instead of a loader. "/" is prerendered, so
  // the visitor is already looking at this page; swapping it for a loader until
  // Firebase answered wiped the page off the screen for seconds on slow phones
  // (the blank stretch in PageSpeed's filmstrip). <Marketing /> is the same
  // element the signed-out branch below renders, so React keeps it mounted when
  // auth resolves. The rare signed-in user whose hint was lost still lands on
  // their dashboard: once authReady flips, this component redirects them, after
  // a short look at the public page rather than at a loader. In the Android app
  // the splash covers this stretch anyway, so it keeps the loader.
  if (!authReady) {
    const hinted = hasAuthSessionHint()
    if (!hinted && !isNativePlatform()) return <Marketing />
    return <FullScreenLoader label={hinted ? 'Welcome back…' : undefined} />
  }
  if (loading && !currentUser && hasAuthSessionHint()) return <FullScreenLoader label="Welcome back…" />
  // The app has a short welcome screen of its own: somebody who installed it
  // does not need the website's long home page.
  if (!currentUser) return isNativePlatform() ? <AppWelcome /> : <Marketing />
  if (profileIssue) return <MissingProfileRecovery />
  if (!userProfile) return <FullScreenLoader label="Loading your workspace…" />
  // Unverified email/password account (outside any migration grace window):
  // send straight to the verification gate instead of double-hopping through
  // the role landing page's ProtectedRoute.
  if (needsEmailVerification && !isWithinVerificationGrace(userProfile)) {
    return <Navigate to="/verify-email" replace />
  }
  return (
    <Navigate
      to={getRoleLandingPath({ role: userProfile.role, isAdmin, isTeacher })}
      replace
    />
  )
}

// Role-branched settings. Teachers get the redesigned Teacher Settings inside
// the studio chrome (TeacherLayout — sidebar's Settings item lights up);
// learners get the Z-Study learner settings in the learner shell.
// isAdmin is checked FIRST: isTeacher includes superAdmins (AuthContext).
//
// Admins get the LEARNER settings here. The only way an admin reaches
// /settings is from the learner side ("Learner view" in the admin menu opens
// /dashboard, and the learner Profile page's Settings buttons open /settings),
// so showing them the old all-roles settings page under the legacy Navbar
// meant "Learner view" stopped looking like the learner's app the moment they
// opened Settings. An admin's own account settings (password, notifications,
// appearance) now live inside the admin area at /admin/account.
function SettingsPage() {
  const { userProfile, isAdmin, isTeacher } = useAuth()
  const role = isAdmin ? 'learner' : (isTeacher ? 'teacher' : (userProfile?.role || 'learner'))
  if (role === 'teacher') {
    return (
      <TeacherLayout>
        <TeacherSettings />
      </TeacherLayout>
    )
  }
  // Learners get the prototype-v6 Settings screen in the learner shell.
  // Two of its rows open a real flow that would be reckless to
  // reimplement — the account panel (LEGAL-003 delete re-authentication)
  // and the help panel (contact dialog) — so those render BARE inside
  // the same shell: one panel, a learner back row, nothing else.
  //
  // No other section is reachable. The old settings dashboard (a rail of
  // ten sections, a settings search, a card grid) is not in the learner
  // mockup, and an unknown ?section= falls back to the mockup screen
  // rather than dropping a child into it.
  if (role === 'learner') {
    return (
      <LearnerShell>
        <LearnerSettingsRoute />
      </LearnerShell>
    )
  }
  return (
    <>
      <Navbar />
      <ZedExamsSettings role={role} />
    </>
  )
}

// Role-branched CHROME, not a role-branched page. The Offline Library is a
// genuinely shared surface — it holds a teacher's downloaded worksheets and
// lesson notes exactly as it holds a learner's quizzes — so a teacher is not
// redirected off it (it is deliberately absent from TEACHER_ROUTE_REDIRECTS).
// What was wrong was the header: the route rendered the legacy learner
// `Navbar`, which is how /offline became the second of only two places a
// teacher met Notes / Lessons / Practise. It gets the teacher shell instead,
// the same treatment /settings already had.
//
// isAdmin is checked FIRST for the reason SettingsPage states: isTeacher
// includes super-admins (AuthContext), so an admin takes the learner arm below.
function OfflineRoute() {
  const { isAdmin, isTeacher } = useAuth()
  if (!isAdmin && isTeacher) {
    return (
      <TeacherLayout>
        <OfflineLibraryPage />
      </TeacherLayout>
    )
  }
  // Everyone else gets the learner view in the learner shell (2026-12-20):
  // the legacy Navbar this route used to render was the old menu of retired
  // screens. Admins land here from "Learner view" → Settings, exactly as
  // SettingsPage hands them the learner settings.
  return (
    <LearnerShell>
      <LearnerDownloadsPage />
    </LearnerShell>
  )
}

// /my-subscription. A learner gets the Z-Study page inside the learner shell
// (2026-12-20); every other account keeps MySubscriptionRoute, which redirects
// teachers and parents and renders the standalone page for admins, unchanged.
function SubscriptionRoute() {
  const { isAdmin, isTeacher, userProfile } = useAuth()
  const role = userProfile?.role || 'learner'
  if (!isAdmin && !isTeacher && role === 'learner') {
    return (
      <LearnerShell>
        <LearnerSubscriptionPage />
      </LearnerShell>
    )
  }
  return <MySubscriptionRoute />
}

// Any other /admin address: "page not found" inside the shell. A constant, not
// a literal in the <Route>: the link guards read this file as text, and a
// wildcard there would make every broken /admin link look like a real page.
const ADMIN_SPLAT = '/admin/*'

// Every /admin/* route is admin-only AND now MFA-mandatory: ProtectedRoute
// enforces the admin role + verification, AdminMfaGate then forces enrolment
// before the AdminLayout (and any admin page) can render. The MFA setup page
// itself is routed separately (below) so a not-yet-enrolled admin can reach it.
function AdminRoute({ children }) {
  return (
    <ProtectedRoute requiredRole="admin">
      <AdminMfaGate>
        <AdminLayout>{children}</AdminLayout>
      </AdminMfaGate>
    </ProtectedRoute>
  )
}

// Route-level error boundary. Sits inside <BrowserRouter> so it can read
// the pathname and use it as the boundary's resetKey: a crash on /exam/:id
// shows the inline recovery card, but navigating away (or clicking Try
// again) auto-clears the error state instead of leaving the user stuck.
// Inline mode preserves the surrounding banners + nav chrome that the
// outer (full-screen) ErrorBoundary in main.jsx would otherwise replace.
function RouteErrorBoundary({ children }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary inline resetKey={pathname}>
      {children}
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <PlatformSettingsProvider>
      {/* First focusable element on every page — keyboard users press Tab
          once and can jump past the navbar straight into route content.
          Wrapper div uses id="main" rather than a <main> element because
          some routes (e.g. PublicShareView) render their own <main>, and
          the spec only allows one main landmark per document. */}
      <a href="#main" className="skip-link">Skip to main content</a>
      {/* The app-wide strips. `.app-notices` (index.css) keeps the first one
          clear of the phone's clock in the Android app, so a new strip goes
          in here and does not handle that itself. */}
      <div className="app-notices">
      {/* Maintenance / announcement banners — driven by settings/global +
          announcements collection. */}
      <MaintenanceBanner />
      <AnnouncementBanner />
      <AndroidUpdateBanner />
      {/* Subscription status strip — "Free Plan" / "Expired Subscription"
          for teachers who still need to upgrade. Self-hides for Pro/Trial,
          on marketing/auth/immersive routes, and for every learner: an ended
          learner plan is a once-a-day pop-up (PlanEndingPopup) instead. The
          3-day grace ribbon that sat under it is gone with the grace window. */}
      <SubscriptionStatusBanner />
      </div>
      {/* The ONE offline notice: a small pill in the bottom corner for offline
          and the sync states (syncing / updating / waiting to sync / saved
          offline). Hidden when fully online + synced. It replaced a bar across
          the top of every page plus a second learner line under it, three
          notices at once (operator's pick, 2026-12-20). Firestore queues
          writes locally, so the pill's "your work will sync later" is true. */}
      <OfflineIndicator />
      {/* PWA update prompt (audit A1.2) — toast appears bottom-right
          when a new SW version is waiting to take over. Self-hides on
          Capacitor + when no update is pending. */}
      <UpdatePrompt />
      {/* The one line a finished activity earned: a forgiven streak day, a new
          level, the XP. Renders nothing; speaks through the toast host. */}
      <LearningMomentToasts />
      {/* The Focus room timer keeps running on every page: plays its cue,
          counts a finished session, shows a small pill. Signed-in only. */}
      <SignedInOnly><FocusTimerHost /></SignedInOnly>
      {/* Cookie consent (audit D2) — first-visit banner, decline-by-
          default. Self-hides once a decision is recorded. */}
      <CookieConsentBanner />
      {/* No floating WhatsApp button (owner decision, 2026-12-21): it was
          removed from every page. Visitors reach WhatsApp from the footer
          link and the contact form, teachers from Help & Support.
          shared/components/WhatsAppHelpButton is kept, unmounted, so it can
          come back with one line here if wanted. */}
      <ThemeApplicator />
      {/* A learner's own text size (Settings > Text size), on learner pages
          only. Headless. */}
      <LearnerTextSize />
      {/* Lifts the Android in-app splash once the auth boot decision is made
          and the first real screen has painted (see SplashDismissal above).
          Headless; no-op on the website. */}
      <SplashDismissal />
      {/* Binds the teacher workspace theme to users/{uid}.preferences.theme.
          Mounted here rather than in ThemeProvider because that provider sits
          above AuthProvider and so cannot read auth (headless; no-op when
          signed out). */}
      <TeacherThemeSync />
      {/* The same binding for the learner READING palette, at
          users/{uid}.preferences.readingTheme. Without it the theme lived in
          localStorage alone, so a browser that had never saved one fell back
          to the prefers-color-scheme seed — which is why a learner on a
          dark-mode machine got Midnight in incognito and on every other
          browser no matter what they had picked. Mounted here for the same
          reason as TeacherThemeSync above (headless; no-op when signed out). */}
      <ReadingThemeSync />
      {/* Live cross-device sync of the teacher's ACTIVE teaching assignment
          (headless; no-op unless a teacher is signed in). Notifies open
          studios via the Switch / Keep notice — never mutates form state. */}
      <ActiveAssignmentSync />
      {/* Sends quiz results a weak network held back on this phone (headless;
          no-op when signed out or when nothing is waiting). */}
      <ResultOutboxSync />
      {/* Reset scroll to the top on every client-side navigation so new
          pages don't inherit the previous page's scroll offset. */}
      <ScrollToTop />
      {/* Android back with no history behind the page: go to the page's
          parent, or ask for a second press before closing the app. */}
      <NativeBackFallback />
      <LearnerTabWarmUp />
      {/* Web: a tapped push notification opens its page in the open tab. */}
      <NotificationLinkListener />
      {/* Android home screen widget: opens the page a widget tap asked for,
          and wipes the widget when nobody is signed in. */}
      <StudyWidgetLink />
      {/* Android app: writes the page path (identifiers masked) to the
          Crashlytics log, which is sent only with a crash report. */}
      <CrashPageLogger />
      {/* Records a first-party page-view on every route change for the
          /admin/visitors dashboard (consent-aware, best-effort). */}
      <VisitorTracker />
      {/* Stamps presence/{uid} while a signed-in tab is in view, for the
          admin user lists' Online now (headless; no-op when signed out). */}
      <PresenceHeartbeat />
      {/* Brings the live notes and their end quizzes up to date with the
          deployed notes bundle, the same import as Admin › Notes › "Import
          Grade-7 set", whenever the bundle changed (headless; admins only). */}
      <SignedInOnly role="isAdmin"><NotesSeedAutoSync /></SignedInOnly>
      {/* A plan chosen on /pricing or /grade-7 before signing up opens once
          the new account reaches its landing page (headless). */}
      <SignedInOnly><SignupPlanReturn /></SignedInOnly>
      {/* Announces a My timetable study slot when it starts: a short sound
          and a card, plus a browser notification if the learner turned that
          on. Only while ZedExams is open; learners only. In the Android
          app it also keeps the phone's own ringing reminders in step, and
          takes them off when nobody is signed in, so there it always runs. */}
      {isNativePlatform()
        ? <Suspense fallback={null}><SlotReminders /></Suspense>
        : <SignedInOnly><SlotReminders /></SignedInOnly>}
      {/* In-app survey pop-up for learners/teachers: after 3+ minutes of use,
          at most twice per survey, never over a quiz/exam/game (no-op for
          admins and signed-out visitors). Surveys are written in Admin ›
          Inbox › Surveys. */}
      <SignedInOnly><SurveyPrompt /></SignedInOnly>
      {/* Small corner card asking a teacher, once per studio tool, how the
          item they just made turned out — about a minute after it was made
          (no-op for learners, admins and signed-out visitors). */}
      <SignedInOnly role="isTeacher"><StudioFeedbackPrompt /></SignedInOnly>
      <div id="main" tabIndex={-1}>
        <Suspense fallback={<PageLoader />}>
          <RouteErrorBoundary>
          {/* A session never renders another portal's screen. Mounted here,
              above the table, because the failure it closes is a shape of
              link rather than one link: anything landing a guardian on
              /settings or /my-subscription produced the learner shell and
              the heading "Signed in as Learner", and anything landing a
              TEACHER on /profile produced the learner Navbar over a page
              whose own back link read "Back to Teacher".
              See utils/portalRedirects. */}
          <PortalRouteGuard>
          <Routes>
          <Route path="/" element={<RootRedirect />} />
          {/* /welcome and /plans were legacy aliases that served the same
              content as / and /pricing. Google Search Console flagged them
              as "Alternate page with proper canonical tag" — we now 301
              them at the hosting layer (firebase.json) and keep these
              client-side redirects as a fallback for the dev server. */}
          <Route path="/welcome"  element={<Navigate to="/" replace />} />
          <Route path="/pricing"  element={<Plans />} />
          <Route path="/plans"    element={<Navigate to="/pricing" replace />} />
          {/* Public teacher landing — sample library + funnel into /register.
              Legacy sub-paths (/teachers/samples from old launch docs)
              canonicalise to the landing itself: 301'd at the hosting layer
              (firebase.json); the splat <Navigate> is the dev-server fallback. */}
          <Route path="/teachers"   element={<TeachersLanding />} />
          <Route path="/company"  element={<AiTeam />} />
          <Route path="/teachers/*" element={<Navigate to="/teachers" replace />} />
          {/* Grade-specific landing pages — the URLs to share in WhatsApp
              posts. React Router v6 can't match a partial dynamic segment
              (`/grade-:slug`), so each live grade gets an explicit route and
              passes its slug to GradePackLanding. ECZ exam grades are Grade 7
              and Grade 12; Grade 9 was phased out, so /grade-9 has no route
              and correctly 404s. */}
          <Route path="/grade-7"  element={<GradePackLanding gradeSlug="7" />} />
          <Route path="/grade-12" element={<GradePackLanding gradeSlug="12" />} />
          <Route path="/privacy"  element={<PrivacyPolicy />} />
          <Route path="/terms"    element={<Terms />} />
          {/* Public consent/preferences — where the cookie banner sends people
              who want to change their analytics decision. No auth, so it works
              for the signed-out visitors the banner actually targets. */}
          <Route path="/preferences" element={<CookiePreferences />} />
          {/* Play Data safety "delete account" URL. No auth by requirement —
              it exists for people who can't sign in (lost password/device) and
              for parents acting for a child. */}
          <Route path="/delete-account" element={<DeleteAccountRequest />} />
          <Route path="/child-safety" element={<ChildSafety />} />
          {/* Audit A2 — public ECZ past-paper archive. Hub is no-auth so
              search engines and signed-out visitors can browse; the actual
              PDF viewer at /papers/:id requires sign-in to download. */}
          {/* The hub is the Papers TAB, so it renders inside the learner
              shell and takes the shell's 4-tab bar. It used to sit outside
              and draw a second, differently-shaped bar of its own as a
              floating pill over the cards — the navigation changed form
              between two adjacent tabs (LEARNER_UI_AUDIT L-03/L-04).
              Unguarded, exactly like /games above and for the same reason:
              the shell chrome renders nothing account-specific, and this
              route has to stay crawlable. The page itself keeps a brand
              row for signed-out visitors, since the shell carries no
              header of its own.
              The VIEWER and the two runners below stay outside: they are
              immersive reading and answering surfaces, and drawing a tab
              bar over one is what /notes/:id was fixed for (L-09). */}
          <Route element={<LearnerLayout />}>
            <Route path="/papers"          element={<PastPapersHub />} />
            {/* The past papers weekly board (Z-Study). Public like the
                hub; the page asks a signed-out visitor to sign in. Static,
                so it outranks /papers/:paperId below. */}
            <Route path="/papers/leaderboard" element={<PapersLeaderboard />} />
            {/* Topic quizzes' list sits in the shell like the hub; the quiz
                itself is a runner, so it stays outside with the others. */}
            <Route path="/topics"          element={<PapersOnlyForTeachers><TopicQuizHubPage /></PapersOnlyForTeachers>} />
            {/* My attempts (Z-Study, 2026-12-20): quiz results and timed
                practice for the signed-in account, in the shell beside the
                Papers tab it is reached from. */}
            <Route path="/my-papers"       element={<ProtectedRoute><MyPapersHistory /></ProtectedRoute>} />
          </Route>
          <Route path="/papers/:paperId"   element={<PastPaperViewer />} />
          {/* SEO-friendly slug URL (/papers/:id/grade-7-mathematics-2023).
              The viewer reads :paperId only; the static /practice + /quiz
              routes below outrank :slug in React Router's specificity ranking,
              so they still win. The bare /papers/:paperId route stays valid for
              back-compat and old links. */}
          <Route path="/papers/:paperId/:slug" element={<PastPaperViewer />} />
          {/* Audit A2 PR 3 — timed practice runner. Auth-gated inside
              the component so the redirect carries the original target. */}
          <Route path="/papers/:paperId/practice" element={<PapersOnlyForTeachers><PastPaperPractice /></PapersOnlyForTeachers>} />
          {/* Past-paper quiz — the cover, both modes, and the results, behind
              ONE route. Three screens rather than three paths on purpose: a
              route change is a back button away from ending an attempt, and
              the back button is exactly the accident the exam is designed not
              to punish. Public — an anonymous visitor gets practice bounded by
              the paper's free set; exam mode needs an account and the whole
              paper, and the cover says so rather than hiding the card. */}
          <Route path="/papers/:paperId/quiz"     element={<PapersOnlyForTeachers><PaperQuizPage /></PapersOnlyForTeachers>} />
          {/* Topic quiz — public like the paper quiz, practice only, the free
              set respected for learners without premium. */}
          <Route path="/topics/:grade/:subject/:topic" element={<PapersOnlyForTeachers><TopicQuizPage /></PapersOnlyForTeachers>} />
          {/* Audit C5 — SEO blog. Public, indexable. */}
          <Route path="/blog"              element={<BlogIndex />} />
          <Route path="/blog/:slug"        element={<BlogPost />} />
          <Route path="/status"   element={<StatusPage />} />
          <Route path="/login"    element={<Login />} />
          <Route path="/register" element={<Register />} />
          {/* Custom Firebase email action handler — branded ZedExams URL for
              password resets, email verification, and email-recovery links.
              Configure this URL in Firebase Console → Authentication → Templates
              → Customise action URL: https://zedexams.com/auth/action */}
          <Route path="/auth/action" element={<AuthAction />} />
          {/* Verification gate for unverified email/password accounts.
              Deliberately OUTSIDE ProtectedRoute — it needs to render for a
              signed-in-but-unverified user, and it redirects verified users
              away itself, so the two guards can never bounce a user back
              and forth. */}
          <Route path="/verify-email" element={<VerifyEmail />} />

          {/* Public share link — no auth, read-only viewer of a frozen snapshot */}
          <Route path="/share/:token"             element={<PublicShareView />} />
          {/* Audit A3 — parent portal. Public token-based read; no auth. */}
          <Route path="/parent/:token"            element={<ParentProgressView />} />

          <Route path="/guardian-unlock"          element={<GuardianUnlock />} />

          {/* The family app was retired (parent portal retirement, step 4b).
              Old bookmarks and emailed links land on a short "closed" page. */}
          <Route path="/family/*"                 element={<FamilyClosed />} />
          <Route path="/for-guardians"            element={<ProtectedRoute><GuardianHomePage /></ProtectedRoute>} />
          <Route path="/for-guardians/request/:requestId" element={<ProtectedRoute><GuardianRequestPage /></ProtectedRoute>} />

          {/* ── Public games (no auth) ──────────────────────────── */}
          {/* Flow: /games → /games/g/:grade → /games/g/:grade/:subject → /games/play/:gameId */}
          {/* The hub renders inside the learner shell (4-tab nav) but stays
              public — the LearnerLayout chrome renders nothing
              account-specific, so no guard is needed on this line. */}
          <Route element={<LearnerLayout />}>
            <Route path="/games"                       element={<GamesHub />} />
            <Route path="/games/stickers"              element={<StickerCollection />} />
            {/* The six Know Zambia map games, behind the hub's one Know
                Zambia card. A menu of links to /games/play/:id — public
                like the hub, for the same reason. */}
            <Route path="/games/know-zambia"           element={<KnowZambiaMenu />} />
            <Route path="/games/daily"                 element={<DailyIntro />} />
            {/* The weekly, grade-scoped board. INSIDE the learner shell, with
                /games and /games/daily — the board it replaced mounted the
                legacy GamesShell chrome and looked like a different app from
                the Daily Challenge screen that links to it. Public like its
                siblings: the page itself renders a sign-in panel rather than
                a guard, because a signed-out visitor has no grade and there
                is no board to show them. */}
            <Route path="/games/leaderboard"           element={<GamesLeaderboard />} />
            {/* Spelling Bee challenge: choose, invitations, waiting, results.
                Public like its siblings; the page asks a signed-out
                visitor to sign in. The round itself mounts bare below. */}
            <Route path="/games/bee"                   element={<SpellingBee />} />
            <Route path="/games/bee/:challengeId"      element={<SpellingBee />} />
          </Route>
          {/* Grade/subject browsing retired (step 8) — the hub IS the
              catalogue now, one card per mechanic like the mockup. */}
          <Route path="/games/g/:grade"                element={<Navigate to="/games" replace />} />
          <Route path="/games/g/:grade/:subject"       element={<Navigate to="/games" replace />} />
          <Route path="/games/play/:gameId"            element={<PlayGame />} />
          {/* Race Zed! — the honest duel: full-screen chrome of its own,
              so it mounts bare like the play surface. */}
          <Route path="/games/duel"                    element={<DuelRace />} />
          <Route path="/games/duel/live"               element={<DuelLive />} />
          <Route path="/games/bee/:challengeId/play" element={<SpellingBeePlay />} />

          {/* ── Learner routes ─────────────────────────────────── */}
          {/* The prototype-v3 learner shell (2026-08 redesign). The chrome
              (4-tab nav + page column) is a LAYOUT route so it never
              remounts between tab changes; auth guards stay on each child
              route's own line because the route-guard scripts parse them
              per line. */}
          {/* First-run setup, outside the shell — the mockup hides the nav so
              a half-finished setup has nowhere to tab away to. It is also
              outside LearnerSetupGate, which is what it redirects TO. */}
          <Route path="/setup" element={<ProtectedRoute><LearnerOnlyRoute><LearnerSetupPage /></LearnerOnlyRoute></ProtectedRoute>} />
          <Route element={<LearnerLayout />}>
            <Route path="/dashboard"         element={<ProtectedRoute><LearnerOnlyRoute><LearnerSetupGate><LearnerHomePage /></LearnerSetupGate></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/dashboard-preview" element={<ProtectedRoute><LearnerOnlyRoute><LearnerHomePage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/subjects/:subjectId" element={<ProtectedRoute><LearnerOnlyRoute><LearnerSubjectPage /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* The school calendar as a learner reads it — term dates, which
                term is running, the holidays, when school opens again. It is
                the learner's OWN screen over the shared MoE calendar data
                (src/utils/learnerCalendar.js → moeCalendar.js); the teacher's
                planning calendar at /teacher/calendar is a different page and
                neither side can reach the other. Reached from the Grade · Term
                chip on Home. NOT /calendar — that path is a redirect to the
                exam timetable and old bookmarks still mean the exams by it. */}
            <Route path="/school-calendar" element={<ProtectedRoute><LearnerOnlyRoute><LearnerSchoolCalendarPage /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* Interactive exam timetable — the prototype's timetable screen
                (Home chip + Papers row tap through here). PUBLIC since
                2026-12-24 (owner): exam dates are public information, and
                parents look for them before they have an account. The PDF
                twin stays below, outside the shell, and is public too. */}
            <Route path="/timetable"       element={<ExamTimetablePage />} />
            {/* The Notes tab — the prototype-v4 revision hub. Individual
                notes (/notes/:id) stay full-screen outside the shell. */}
            <Route path="/notes"           element={<ProtectedRoute><LearnerOnlyRoute><LearnerGate><LearnerNotesList /></LearnerGate></LearnerOnlyRoute></ProtectedRoute>} />
            {/* The prototype-v6 notification centre — the topbar bell lands
                here; the nav stays visible per the mockup. */}
            <Route path="/notifications"   element={<ProtectedRoute><LearnerOnlyRoute><LearnerNotificationsPage /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* My Progress → Study Plan: results → weak topics → practice. */}
            <Route path="/progress"        element={<ProtectedRoute><LearnerOnlyRoute><MyProgressPage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/study-plan"      element={<ProtectedRoute><LearnerOnlyRoute><StudyPlanPage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/study-timetable" element={<ProtectedRoute><LearnerOnlyRoute><StudyTimetablePage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/focus"           element={<ProtectedRoute><LearnerOnlyRoute><FocusRoomPage /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* Quizzes opens the Z-Study Take a quiz screen (2026-12): the old
                Navbar's Quizzes tab, Home's plan row and every "more quizzes"
                link land here, in the learner shell. The authored quiz library
                moved to /quizzes/all, one tap away from it. */}
            <Route path="/quizzes"         element={<ProtectedRoute><LearnerOnlyRoute><TakeQuizPage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/take-quiz"       element={<ProtectedRoute><LearnerOnlyRoute><TakeQuizPage /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/study-topic"     element={<ProtectedRoute><LearnerOnlyRoute><StudyTopicPage /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* The authored quiz library, one tap from Take a quiz. In the shell
                since 2026-12 (it mounted the legacy Navbar before). */}
            <Route path="/quizzes/all"     element={<ProtectedRoute><LearnerOnlyRoute><QuizList /></LearnerOnlyRoute></ProtectedRoute>} />
            {/* The weekly daily-quiz board. Inside the shell because the
                mockup keeps the four tabs visible here — it is a place a
                learner browses to, not an immersive run. */}
            <Route path="/daily/leaderboard" element={<ProtectedRoute><LearnerOnlyRoute><DailyQuizLeaderboard /></LearnerOnlyRoute></ProtectedRoute>} />
            <Route path="/exams/leaderboard" element={<Navigate to="/daily/leaderboard" replace />} />
          </Route>
          {/* The five retired learner screens (2026-08-20). Each was a
              pre-redesign page the new IA replaced, and none of them was
              reachable from a live learner surface any more — the legacy
              Navbar's own menu was the only route in, and that came off
              /notes/:id in the pass before this one. They stay as
              redirects because the URLs are in bookmarks, in sent
              notifications and in learners' history; a 404 would tell a
              child their results had been deleted, which is not what
              happened. Where a redirect loses something, it is named
              below rather than implied. */}
          <Route path="/dashboard/classic" element={<Navigate to="/dashboard" replace />} />
          <Route path="/practice/daily-exams" element={<Navigate to="/daily" replace />} />
          {/* Learn + Practice retired (redesign step 5, locked scope): the
              4-tab IA carries their destinations — subjects on Home,
              lessons/notes/quizzes via Quick Access, daily exams on Home's
              Today's Exams card, results/achievements in the profile
              sheet. Old bookmarks land Home. */}
          <Route path="/learn" element={<Navigate to="/dashboard" replace />} />
          <Route path="/practice" element={<Navigate to="/dashboard" replace />} />
          {/* /learner/* aliases from the redesign spec → canonical routes */}
          <Route path="/learner" element={<Navigate to="/dashboard" replace />} />
          <Route path="/learner/learn" element={<Navigate to="/dashboard" replace />} />
          <Route path="/learner/papers" element={<Navigate to="/papers" replace />} />
          <Route path="/learner/practice" element={<Navigate to="/dashboard" replace />} />
          <Route path="/learner/games" element={<Navigate to="/games" replace />} />
          <Route path="/learner/profile" element={<Navigate to="/profile" replace />} />
          {/* Legacy stats page (kept for admin/teacher reference) */}
          {/* /my-stats → /progress. The new page carries exam readiness,
              the week, subject mastery and weak topics; the retired one's
              per-subject analytics charts are NOT carried over. */}
          <Route path="/my-stats"          element={<Navigate to="/progress" replace />} />
          {/* /calendar → /timetable, the interactive exam schedule. */}
          <Route path="/calendar"          element={<Navigate to="/timetable" replace />} />
          {/* The official ECZ PDF stays readable in-app at /timetable/pdf
              (Android WebViews drop external PDF links); the interactive
              /timetable lives in the LearnerLayout group above. */}
          <Route path="/timetable/pdf"     element={<TimetableViewerPage />} />
          {/* The Daily Quiz — five questions, once a day, the same five for
              every learner in the grade. Outside the shell: it is an
              immersive run, like the quiz runner. */}
          <Route path="/daily"                       element={<ProtectedRoute><LearnerOnlyRoute><DailyQuizPage /></LearnerOnlyRoute></ProtectedRoute>} />
          {/* The Daily Exam rotation it replaced. Old bookmarks and push
              notifications land on today's quiz rather than a 404 — the
              destination they wanted still exists, it is just five questions
              now instead of a whole paper. */}
          <Route path="/exams"                       element={<Navigate to="/daily" replace />} />
          <Route path="/exam/:examId"                element={<Navigate to="/daily" replace />} />
          {/* Kept live, NOT redirected: a past attempt is a learner's own
              record and the link is the only way back to it. */}
          <Route path="/exam-results/:attemptId"     element={<ProtectedRoute><LearnerOnlyRoute><ExamResultsPage /></LearnerOnlyRoute></ProtectedRoute>} />
          {/* /practise/:grade/:subjectId (the SubjectDrillDown course map)
              was retired — the quiz library at /quizzes is the one place a
              learner browses quizzes by subject. No redirect: the route was
              never linked from outside the app and carries no shareable
              content, so a 404 through the SPA fallback is honest. */}
          <Route path="/quiz/:quizId"      element={<ProtectedRoute><LearnerOnlyRoute><QuizRunner /></LearnerOnlyRoute></ProtectedRoute>} />
          <Route path="/results/:resultId" element={<ProtectedRoute><LearnerOnlyRoute><QuizResults /></LearnerOnlyRoute></ProtectedRoute>} />
          {/* Learner search, hidden 2026-12-20 (owner's pick). Only the legacy
              Navbar linked here, and that bar is coming off the learner side,
              so the page was an old-look screen nothing new pointed at. The
              address opens Home rather than a 404; the page's code stays in
              features/learnerSearch so it can come back in the new look. */}
          <Route path="/search"            element={<Navigate to="/dashboard" replace />} />
          {/* Notes (standalone reading material) — canonical /notes routes. */}
          <Route path="/notes/reader-preview" element={<ProtectedRoute><LearnerOnlyRoute><NoteReaderPreview /></LearnerOnlyRoute></ProtectedRoute>} />
          {/* NO <Navbar />, and not the learner shell either — the reader
              brings its own chrome for every state it can be in, and both of
              the alternatives are wrong here.

              The legacy Navbar was the real cost. It mounted OUTSIDE this
              page, so the old cream header sat on top of all four states —
              including the full-screen ReaderEngine, which is deliberately
              immersive. Worse, its menu is an eight-item list of the retired
              IA (Lessons / Quizzes / Exams / Results), and this route is the
              busiest one that carried it: a learner reaching a note — the
              destination the whole Home → subject → note funnel exists for —
              was handed the door back into every pre-redesign screen. That
              menu is how those screens were still being seen at all; nothing
              else on the live learner side links to them.

              LearnerLayout would be the other mistake: it would draw the
              4-tab bar over a reading surface the prototype keeps clear.
              ReaderEngine carries its own back control (ReaderEngine.jsx),
              and the loading / not-found / retired-format states each bring
              their own `.lhx` page with a back row to /notes — so nothing
              here needs chrome from the route. `test:learner-chrome` fails
              if the Navbar comes back. */}
          <Route path="/notes/:id"         element={<ProtectedRoute><LearnerOnlyRoute><LearnerGate><LearnerNoteRead /></LearnerGate></LearnerOnlyRoute></ProtectedRoute>} />

          {/* A guided lesson (features/guidedLessons), full screen with its own way
              out. The list of them is the Lessons tab, /notes?tab=lessons. */}
          <Route path="/notes/lessons/:lessonId" element={<ProtectedRoute><LearnerOnlyRoute><LearnerGate><GuidedLessonPage /></LearnerGate></LearnerOnlyRoute></ProtectedRoute>} />

          {/* Lessons (interactive slide-based lessons) — canonical /lessons routes.
              LearnerNoteRead handles the bookmark-back-compat case: if a learner
              lands on /notes/:id with a slide-based doc it redirects them here. */}
          {/* The mockup has ONE reading surface — the Notes tab. The
              slide-lesson LIBRARY is not in it, so browsing it is
              retired; the player below stays for the handoff from
              LearnerNoteRead and for links already in the wild, so no
              published lesson becomes unreachable. No <Navbar /> since
              2026-12-20: like the note reader, the player brings its own
              `.lhx` page and a Back to Notes control. */}
          <Route path="/lessons"                element={<Navigate to="/notes" replace />} />
          <Route path="/lessons/:lessonId"      element={<ProtectedRoute><LearnerOnlyRoute><LearnerGate><LessonPlayer /></LearnerGate></LearnerOnlyRoute></ProtectedRoute>} />
          {/* /my-results → /progress. The per-attempt results LIST is the
              one thing genuinely lost here: /progress reports mastery and
              weak topics, not "every quiz I have taken". An individual
              result is still reachable at /results/:resultId, which is
              where every notification and share link points. */}
          <Route path="/my-results"        element={<Navigate to="/progress" replace />} />
          {/* /my-badges → /profile, which already renders the full badge
              shelf (GAME_BADGES + getMyGameBadges), earned and locked. */}
          <Route path="/my-badges"         element={<Navigate to="/profile" replace />} />
          {/* Role-branched (step 10): learners get the prototype-v6 "My
              Profile" in the learner shell; other roles keep the shared
              ProfilePage. Branch lives in ProfileRoute. */}
          <Route path="/profile"           element={<ProtectedRoute><ProfileRoute /></ProtectedRoute>} />
          {/* The prototype-v7 Guardian Zone — an adult friction check, then
              a read-only view of the child's progress plus the permission
              controls. Deliberately OUTSIDE the learner layout: the mockup
              hides the child's tab bar inside the zone so it reads as a
              separate space. Learner-only, because the zone is bound to one
              child's account (a guardian with their own login uses the
              parent portal). */}
          <Route path="/guardian"          element={<ProtectedRoute><LearnerOnlyRoute><GuardianZonePage /></LearnerOnlyRoute></ProtectedRoute>} />
          {/* Offline Library + Storage settings (offline-first). Downloaded
              content, device-storage breakdown, and cache/sync controls. */}
          <Route path="/offline"           element={<ProtectedRoute><OfflineRoute /></ProtectedRoute>} />
          {/* My Subscription — shared learner/teacher plan, benefits, payment
              status, and upgrade/renew. Audience-aware copy inside.
              Teachers are redirected into the teacher area (see
              MySubscriptionRoute); learners and admins render here. */}
          <Route path="/my-subscription"   element={<ProtectedRoute><SubscriptionRoute /></ProtectedRoute>} />
          {/* Payment notifications written before 2026-07-25 carry an action
              url of /subscription, which never existed — the bell 404'd on
              "Renew now" / "View account". The senders are fixed, but those
              notifications are already in learners' inboxes, so keep the
              alias for the ones still sitting there. */}
          <Route path="/subscription"      element={<Navigate to="/my-subscription" replace />} />
          {/* Retired 2026-10: the guardian-ask page (a mailed Lenco link) is gone.
              Old bookmarks and notifications land on the subscription page. */}
          <Route path="/ask-a-grown-up"    element={<Navigate to="/my-subscription" replace />} />
          {/* Nested paths (/settings/profile, /settings/school, …) are the
              Teacher Settings detail panels; SettingsPage renders the right
              chrome per role and TeacherSettings routes the subpath. */}
          <Route path="/settings/*"        element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

          {/* Mandatory admin MFA enrolment. Admin-only (ProtectedRoute), but
              deliberately NOT wrapped in AdminMfaGate/AdminLayout so a
              not-yet-enrolled admin can actually reach it (AdminMfaGate would
              otherwise redirect every admin page here — including this one —
              creating a loop). Full-screen focused enrolment flow. */}
          <Route path="/admin/security/mfa-setup"       element={<ProtectedRoute requiredRole="admin"><MfaSetupPage /></ProtectedRoute>} />

          {/* ── Admin routes (all wrapped in AdminLayout) ──────── */}
          <Route path="/admin"                          element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/admin/lessons"                  element={<AdminRoute><AdminNotesList /></AdminRoute>} />
          <Route path="/admin/lessons/new"              element={<AdminRoute><AdminNoteEditor /></AdminRoute>} />
          <Route path="/admin/lessons/import"           element={<AdminRoute><AdminNoteImport /></AdminRoute>} />
          <Route path="/admin/lessons/guides"           element={<AdminRoute><AdminLessonGuides /></AdminRoute>} />
          <Route path="/admin/lessons/visual/new"       element={<AdminRoute><AdminVisualNotesGenerator /></AdminRoute>} />
          <Route path="/admin/lessons/:id/edit"         element={<AdminRoute><AdminNoteEditor /></AdminRoute>} />
          <Route path="/admin/quizzes/new"              element={<AdminRoute><CreateQuiz /></AdminRoute>} />
          <Route path="/admin/quizzes/:quizId/edit"     element={<AdminRoute><EditQuiz /></AdminRoute>} />
          <Route path="/admin/import/csv"               element={<AdminRoute><AdminCsvImport /></AdminRoute>} />
          <Route path="/admin/topic-tagging"           element={<AdminRoute><TopicTaggingPage /></AdminRoute>} />
          <Route path="/admin/wiped-data"               element={<AdminRoute><WipedDataPage /></AdminRoute>} />
          <Route path="/admin/content"                  element={<AdminRoute><ManageContent /></AdminRoute>} />
          <Route path="/admin/approvals"                element={<AdminRoute><ContentApprovals /></AdminRoute>} />
          <Route path="/admin/question-review"          element={<AdminRoute><QuestionReviewQueue /></AdminRoute>} />
          <Route path="/admin/import-questions"         element={<AdminRoute><ImportQuestionBankPanel /></AdminRoute>} />
          <Route path="/admin/feedback"                 element={<AdminRoute><FeedbackInbox /></AdminRoute>} />
          <Route path="/admin/reports"                  element={<AdminRoute><ReportsInbox /></AdminRoute>} />
          <Route path="/admin/whatsapp-chats"           element={<AdminRoute><WhatsAppChats /></AdminRoute>} />
          <Route path="/admin/surveys"                  element={<AdminRoute><SurveysAdmin /></AdminRoute>} />
          <Route path="/admin/question-reports"         element={<AdminRoute><QuestionReports /></AdminRoute>} />
          <Route path="/admin/generations"              element={<AdminRoute><GenerationsAdmin /></AdminRoute>} />
          <Route path="/admin/generations/:id"          element={<AdminRoute><LibraryItemDetail /></AdminRoute>} />
          <Route path="/admin/cbc-kb"                   element={<AdminRoute><CbcKbAdmin /></AdminRoute>} />
          <Route path="/admin/picture-bank"             element={<AdminRoute><PictureBankAdmin /></AdminRoute>} />
          <Route path="/admin/visuals"                  element={<AdminRoute><VisualStudioAdmin /></AdminRoute>} />
          <Route path="/admin/curriculum/replace"       element={<AdminRoute><CurriculumReplaceStudio /></AdminRoute>} />
          <Route path="/admin/curriculum-upload"        element={<AdminRoute><CurriculumUploadPanel /></AdminRoute>} />
          {/* Audit B4 — AI cost dashboard. Admin-only per route +
              Firestore rules. */}
          <Route path="/admin/ai-costs"                 element={<AdminRoute><AdminAiCosts /></AdminRoute>} />
          <Route path="/admin/puff-answers"             element={<AdminRoute><AdminPuffAnswers /></AdminRoute>} />
          <Route path="/admin/voice"                    element={<AdminRoute><AdminVoice /></AdminRoute>} />
          {/* App Check enforcement readiness — soft-verify telemetry.
              Admin-only per route + Firestore rules. */}
          <Route path="/admin/app-check"                element={<AdminRoute><AdminAppCheck /></AdminRoute>} />
          {/* Audit A2 — past-paper management (upload + edit + status).
              The Studio runs the 5-step upload flow (assets → details →
              questions → answers → publish) and links the published
              quiz to the paper. */}
          <Route path="/admin/papers"                   element={<AdminRoute><AdminPastPapers /></AdminRoute>} />
          <Route path="/admin/papers/new"               element={<AdminRoute><PastPaperStudio /></AdminRoute>} />
          <Route path="/admin/papers/:paperId/edit"     element={<AdminRoute><PastPaperStudio /></AdminRoute>} />
          {/* §6's review queue. Its own screen rather than a panel in the
              Studio's Quiz step: a reviewer reads sixty rows in one sitting
              and approves at the speed of the worst one, which wants the
              whole screen and somewhere to keep its place. */}
          <Route path="/admin/papers/:paperId/explanations" element={<AdminRoute><ExplanationReview /></AdminRoute>} />
          <Route path="/admin/games-seed"               element={<AdminRoute><GamesSeedAdmin /></AdminRoute>} />
          <Route path="/admin/spelling"                 element={<AdminRoute><SpellingAdmin /></AdminRoute>} />
          {/* The Daily Quiz Generator console — tonight's run, the funnel,
              tomorrow's preview, bank health and the event log. */}
          <Route path="/admin/daily-quiz"               element={<AdminRoute><AdminDailyQuizPage /></AdminRoute>} />
          <Route path="/admin/users"                    element={<AdminRoute><AdminUsersList defaultRole="all" /></AdminRoute>} />
          <Route path="/admin/users/:userId"            element={<AdminRoute><AdminUserProfile /></AdminRoute>} />
          <Route path="/admin/teachers"                 element={<AdminRoute><AdminUsersList defaultRole="teacher" /></AdminRoute>} />
          <Route path="/admin/admins"                   element={<AdminRoute><AdminUsersList defaultRole="admin" /></AdminRoute>} />
          <Route path="/admin/settings"                 element={<AdminRoute><AdminSettings /></AdminRoute>} />
          {/* The admin's OWN account settings (password & security,
              notifications, appearance). /settings shows admins the learner
              settings, because they only reach it from "Learner view". */}
          <Route path="/admin/account"                  element={<AdminRoute><ZedExamsSettings role="admin" /></AdminRoute>} />
          <Route path="/admin/announcements"            element={<AdminRoute><AnnouncementsAdmin /></AdminRoute>} />
          <Route path="/admin/activity"                 element={<AdminRoute><AdminActivityLog /></AdminRoute>} />
          <Route path="/admin/analytics"                element={<AdminRoute><AdminAnalytics /></AdminRoute>} />
          <Route path="/admin/visitors"                 element={<AdminRoute><AdminVisitors /></AdminRoute>} />
          <Route path="/admin/learners"                 element={<AdminRoute><AdminLearners /></AdminRoute>} />
          <Route path="/admin/learners/:learnerId"      element={<AdminRoute><AdminLearnerProfile /></AdminRoute>} />
          <Route path="/admin/results"                  element={<AdminRoute><AdminResults /></AdminRoute>} />
          <Route path="/admin/payments"                 element={<AdminRoute><PaymentsPanel /></AdminRoute>} />
          <Route path="/admin/demo-trials"              element={<AdminRoute><BulkGrantTrialsPanel /></AdminRoute>} />
          <Route path="/admin/plan-reminders"           element={<AdminRoute><PlanRemindersPanel /></AdminRoute>} />
          <Route path="/admin/payment-problems"         element={<AdminRoute><PaymentProblemsPanel /></AdminRoute>} />
          {/* The admin copies of five teacher studios were removed (2026-12):
              nothing linked to them, and "Teacher view" opens the same
              studios. Each old address now redirects to its teacher studio,
              where an admin resolves to the top plan, so the studio opens
              unlocked. The worksheet studio keeps its feature flag there — a
              withdrawn studio stays withdrawn whichever address opens it.
              The redirect keeps the SAME gates the old admin page had —
              admin role AND AdminMfaGate, i.e. AdminRoute without the
              AdminLayout it would only mount to leave — so an admin who has
              not enrolled MFA lands on MFA setup from these addresses, exactly
              as before. (The teacher route alone checks only the role.)
              /admin/generate/rubric went with the Rubric Studio itself. */}
          <Route path="/admin/generate/worksheet"       element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/worksheet" replace /></AdminMfaGate></ProtectedRoute>} />
          <Route path="/admin/generate/flashcards"      element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/flashcards" replace /></AdminMfaGate></ProtectedRoute>} />
          <Route path="/admin/generate/scheme-of-work"  element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/scheme-of-work" replace /></AdminMfaGate></ProtectedRoute>} />
          <Route path="/admin/generate/class-timetable" element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/class-timetable" replace /></AdminMfaGate></ProtectedRoute>} />
          <Route path="/admin/generate/notes"           element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/notes" replace /></AdminMfaGate></ProtectedRoute>} />
          <Route path="/admin/company"                  element={<AdminRoute><CompanyHQ /></AdminRoute>} />
          <Route path="/admin/agents"                   element={<AdminRoute><AgentsHome /></AdminRoute>} />
          <Route path="/admin/agents/jobs"              element={<AdminRoute><AgentsAllJobs /></AdminRoute>} />
          <Route path="/admin/agents/jobs/:jobId"       element={<AdminRoute><AgentJobDetail /></AdminRoute>} />
          <Route path="/admin/agents/:agentId"          element={<AdminRoute><AgentProfile /></AdminRoute>} />
          <Route path="/admin/email-drafts"             element={<AdminRoute><EmailDraftsPage /></AdminRoute>} />

          {/* ── Internal UI audit ("kitchen sink") ──────────────
              Every shared primitive, every design token and all four
              workspace themes on one scrollable page, for visual regression
              QA by eyeball. Not linked from any navigation — direct URL only.

              Guarded by ProtectedRoute + AdminMfaGate, the same access gate
              every /admin route has, but deliberately NOT wrapped in
              AdminLayout: the page owns its own `.studio-theme` scope and a
              sticky toolbar, and the admin chrome would both nest a second
              themed container inside it and add navigation to a page whose
              whole point is that it is unreachable by clicking.

              Lazy like every other route, so it adds nothing to the main
              bundle — its cost to production is one entry in this table. */}
          <Route path="/dev/ui"                         element={<ProtectedRoute requiredRole="admin"><AdminMfaGate><UiAuditPage /></AdminMfaGate></ProtectedRoute>} />

          {/* ── Zedphonics: children's reading lessons ──────────
              For learners of any grade (so no LearnerOnlyRoute) and for teachers.
              The alphabet is free, and so are a teacher's guide, notes and look at
              the worksheets. What is inside ZedphonicsPaidOnly is for accounts that
              pay; the front page shows the rest its locks. requiredRole="learner"
              lets everyone in and waits for the profile, which holds the plan.
              Every screen fills the window, so no TeacherLayout. */}
          <Route path="/zedphonics"                     element={<ProtectedRoute requiredRole="learner"><ZedphonicsHomePage /></ProtectedRoute>} />
          <Route path="/zedphonics/alphabet"            element={<ProtectedRoute><ZedphonicsAlphabetPage /></ProtectedRoute>} />
          <Route path="/zedphonics/teacher"             element={<ProtectedRoute requiredRole="teacher"><ZedphonicsTeacherPage /></ProtectedRoute>} />
          <Route path="/zedphonics/teacher/guide"       element={<ProtectedRoute requiredRole="teacher"><ZedphonicsGuidePage /></ProtectedRoute>} />
          <Route path="/zedphonics/teacher/sounds"      element={<ProtectedRoute requiredRole="teacher"><ZedphonicsSoundsPage /></ProtectedRoute>} />
          <Route path="/zedphonics/worksheets"          element={<ProtectedRoute requiredRole="teacher"><ZedphonicsWorksheetsPage /></ProtectedRoute>} />
          <Route element={<ProtectedRoute requiredRole="learner"><ZedphonicsPaidOnly /></ProtectedRoute>}>
            <Route path="/zedphonics/birds"             element={<ZedphonicsBirdsPage />} />
            <Route path="/zedphonics/pictures"          element={<ZedphonicsPicturesPage />} />
            <Route path="/zedphonics/words"             element={<ZedphonicsWordsPage />} />
            <Route path="/zedphonics/check/:stage"      element={<ZedphonicsCheckPage />} />
            <Route path="/zedphonics/everyday"          element={<ZedphonicsEverydayPage />} />
            <Route path="/zedphonics/stories"           element={<ZedphonicsStoriesPage />} />
            <Route path="/zedphonics/lesson/:sound"     element={<ZedphonicsLessonPage />} />
            <Route path="/zedphonics/teacher/class"     element={<ProtectedRoute requiredRole="teacher"><ZedphonicsClassPage /></ProtectedRoute>} />
          </Route>
          {/* Its address while only admins had it, still in the admin menu. */}
          <Route path="/admin/zedphonics/*"             element={<ZedphonicsMoved />} />

          {/* ── Teacher routes ──────────────────────────────────
              Declared as data in app/routes/teacherRoutes.jsx so the
              shell can be asserted for every one of them (teacherRoutes.spec
              renders each route and fails if TeacherLayout is missing). Add a
              teacher page THERE, not here. */}
          {TEACHER_ROUTES.map(({ path, element }) => (
            <Route key={path} path={path} element={element} />
          ))}
          <Route path={TEACHER_NOT_FOUND_ROUTE.path} element={TEACHER_NOT_FOUND_ROUTE.element} />

          <Route path={ADMIN_SPLAT} element={<AdminRoute><AdminNotFound /></AdminRoute>} />

          <Route path="*" element={<NotFound />} />
        </Routes>
        </PortalRouteGuard>
        </RouteErrorBoundary>
        </Suspense>
        {/* The popup hosts below are lazy and render nothing until something
            opens them, so they get a Suspense of their own with no fallback.
            They used to share the page's Suspense above, which meant the page
            itself stayed hidden behind the loader until every one of these
            chunks (and their CSS) had downloaded, even on pages that never
            open a popup. On a slow phone that blanked the prerendered home
            page for about two seconds after it had already shown. */}
        <Suspense fallback={null}>
        {/* Paywall — listens for paywall.show(reason, ctx) from anywhere */}
          <PaywallHost />
          {/* Android only: restore/verify Google Play subscriptions on open.
              Gated so the web bundle never loads the billing chunk. */}
          {isNativePlatform() && <NativePlayBillingSync />}
          {/* Popup #2 — Quiz Limit Reached; listens for paywall.show('quiz-preview-limit') */}
          <QuizLimitPopup />
          {/* Tier 2 — the contextual unlock sheet. Opens ONLY from a tapped
              lock (unlockSheet.open via useUnlockFlow), never on mount, never
              on a route change, never on sign-in. The mount-time "Your Premium
              has ended" interstitial that used to sit here was deleted in full
              rather than delayed or shrunk: it charged a toll at the highest-
              intent moment of the day, before any value had landed, and it
              showed a price to learners who have no mobile money account. */}
          <UnlockSheetHost />
          <SignedInOnly>
            {/* "Pick up where you left off" card after a successful upgrade
                returned the teacher to the studio a paywall interrupted. */}
            <PostUpgradeContinuation />
            {/* Popup #1 — Feature Locked; listens for lockedFeature.show({feature,audience}) */}
            <LockedFeatureModal />
            {/* "Your plan ends in 3 days / tomorrow / today" — for people who
                HAVE paid, at most once per step, and only when the interruption
                budget allows (owner request 2026-12-14). Not the deleted
                interstitial above: that one spoke to everyone who had not paid,
                on every visit. */}
            <PlanEndingPopup />
            {/* "A gift from ZedExams: 3 schemes of work", once for each gift an
                admin gave this teacher, on the teacher side only. */}
            <TeacherGiftPopup />
            {/* The upgrade pop-up for a learner on the free plan, after they
                finish a quiz or carry their streak on (owner request
                2026-12-21). Never on a mount, a sign-in or a page change: it
                needs a win, waits until the learner has left their results, and
                asks the interruption budget. */}
            <WinUpgradeHost />
          </SignedInOnly>
        </Suspense>
      </div>
      </PlatformSettingsProvider>
    </BrowserRouter>
  )
}
