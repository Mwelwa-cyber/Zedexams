/**
 * THE teacher route table.
 *
 * Every /teacher/* route is declared here as data rather than as JSX buried
 * in App.jsx, for one reason: a page that ships outside the shared shell is
 * invisible in review — it looks like a route like any other, and the only
 * symptom is that a teacher who lands on it loses the sidebar. Declaring the
 * routes as a list lets teacherRoutes.spec.jsx render EVERY one of them and
 * fail if the shell is missing, and lets an exemption state its reason next
 * to the route instead of existing by omission.
 *
 * `shell: false` means the route deliberately renders without TeacherLayout;
 * it must carry a `shellExemptReason`. The spec asserts both directions — an
 * exempt route really has no shell, and everything else really has one.
 *
 * App.jsx maps this into <Route> elements. Page components stay React.lazy so
 * the router remains fully code-split — through lazyWithPreload, so a cold load
 * can start downloading the shell and the page while the session is still
 * being restored (see TeacherRoute).
 */
import { Suspense, useEffect } from 'react'
import lazyWithPreload, { preloadOf } from './lazyWithPreload'
import TeacherShellFallback from './TeacherShellFallback'
import { hasAuthSessionHint } from '../../firebase/authSessionHint'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import ProtectedRoute from '../guards/ProtectedRoute'
import PageLoader from '../../shared/components/PageLoader'
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext'
import { redirectTargetForTool } from '../../config/studioAvailability'
import useStudioAvailability from '../../hooks/useStudioAvailability'
// Lazy, like the pages: this module is statically imported by App.jsx (it is
// the route table), so a static import here would pull the shell — and the
// whole dashboard design system behind it — into the entry chunk for every
// learner who never sees a teacher page.
const TeacherLayout = lazyWithPreload(() => import('../../features/teacherShell/pages/TeacherLayout'))
// Route-level gate: Free teachers can only open the Lesson Plan studio; every
// other studio renders a read-only sample behind a paywall. Imported eagerly
// (it must decide synchronously from the already-loaded plan).
import StudioGate from '../guards/StudioGate'
import { questionBankRedirectPath } from '../../shared/utils/questionBankDeepLink'

const TeacherDashboard = lazyWithPreload(() => import('../../features/teacherHome/pages/TeacherDashboard'))
const TeacherDashboardLive = lazyWithPreload(() => import('../../features/dashboardV2/pages/TeacherDashboardLive'))
const TeacherDashboardV2 = lazyWithPreload(() => import('../../features/dashboardV2/pages/TeacherDashboardV2'))
const TeacherHelpSupport = lazyWithPreload(() => import('../../features/dashboardV2/pages/HelpSupportPage'))
const TeacherAccountPage = lazyWithPreload(() => import('../../features/dashboardV2/pages/TeacherAccountPage'))
const MySubscriptionPage = lazyWithPreload(() => import('../../features/subscription/pages/MySubscriptionPage'))

const TeacherNotFound = lazyWithPreload(() => import('./TeacherNotFound'))
const ClassListRegisterPreview = lazyWithPreload(() => import('../../features/classList/pages/ClassListRegisterPreview'))
const ImportReviewPreview = lazyWithPreload(() =>
  import('../../features/classList/pages/ClassListRegisterPreview')
    .then((m) => ({ default: m.ImportReviewPreview })))
const CapturePreview = lazyWithPreload(() => import('../../features/classList/pages/CapturePreview'))

const AssessmentStudio = lazyWithPreload(() => import('../../features/assessmentStudio/pages/AssessmentStudio'))
const AssessmentList = lazyWithPreload(() => import('../../features/assessmentStudio/pages/AssessmentList'))

const LessonDashboard = lazyWithPreload(() => import('../../features/lessons/pages/LessonDashboard'))
const LessonEditor = lazyWithPreload(() => import('../../features/lessons/pages/LessonEditor'))
const LessonPlayer = lazyWithPreload(() => import('../../features/lessons/pages/LessonPlayer'))

const LessonPlanStudio = lazyWithPreload(() => import('../../features/lessonPlanStudio/pages/LessonPlanStudio'))
const HomeworkStudio = lazyWithPreload(() => import('../../features/homework/pages/HomeworkStudio'))
const WorksheetGenerator = lazyWithPreload(() => import('../../features/worksheet/pages/WorksheetGenerator'))
const FlashcardGenerator = lazyWithPreload(() => import('../../features/flashcards/pages/FlashcardGenerator'))
const SchemeOfWorkGenerator = lazyWithPreload(() => import('../../features/schemeOfWork/pages/SchemeOfWorkGenerator'))
const MarkScheduleStudio = lazyWithPreload(() => import('../../features/markSchedule/pages/MarkScheduleStudio'))
const WeeklyForecastStudio = lazyWithPreload(() => import('../../features/weeklyForecast/pages/WeeklyForecastStudio'))
const RecordOfWorkStudio = lazyWithPreload(() => import('../../features/recordOfWork/pages/RecordOfWorkStudio'))
const ClassTimetableStudio = lazyWithPreload(() => import('../../features/classTimetable/pages/ClassTimetableStudio'))
// Rubric Studio is retired (2026-08) — no page is mounted for it any more.
// `src/features/rubric` stays for `RubricView`, which My Library still needs
// to render the rubrics teachers already saved.
const NotesStudio = lazyWithPreload(() => import('../../features/teacherNotes/pages/NotesStudio'))
const SbaTaskStudio = lazyWithPreload(() => import('../../features/sba/pages/SbaTaskStudio'))
const SbaSecondaryStudio = lazyWithPreload(() => import('../../features/sba/pages/SbaSecondaryStudio'))
const SbaMarkTracker = lazyWithPreload(() => import('../../features/sba/pages/SbaMarkTracker'))
const SbaYearPlanner = lazyWithPreload(() => import('../../features/sba/pages/SbaYearPlanner'))
const SbaHub = lazyWithPreload(() => import('../../features/sba/pages/SbaHub'))
const VisualStudioPage = lazyWithPreload(() =>
  import('../../features/visualStudio').then((m) => ({ default: m.VisualStudioPage })))

const TeacherLibrary = lazyWithPreload(() => import('../../features/teacherLibrary/pages/TeacherLibrary'))
const LibraryItemDetail = lazyWithPreload(() => import('../../features/teacherLibrary/pages/LibraryItemDetail'))
const RecoveryCentre = lazyWithPreload(() => import('../../features/drafts/RecoveryCentre'))
const TemplateBank = lazyWithPreload(() => import('../../features/templateBank/pages/TemplateBank'))
const TemplateBankDetail = lazyWithPreload(() => import('../../features/templateBank/pages/TemplateBankDetail'))

const SchoolCalendar = lazyWithPreload(() => import('../../features/teacherHome/pages/SchoolCalendar'))
const SyllabiLibrary = lazyWithPreload(() => import('../../features/teacherHome/pages/SyllabiLibrary'))
const TeacherNotesGuides = lazyWithPreload(() => import('../../features/notes/pages/TeacherNotesGuides'))
const BookPage = lazyWithPreload(() => import('../../features/teacherBooks/pages/BookPage'))
const BookReaderPage = lazyWithPreload(() => import('../../features/teacherBooks/pages/BookReaderPage'))
const BookSearchPage = lazyWithPreload(() => import('../../features/teacherBooks/pages/BookSearchPage'))
const CurriculumHome = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/CurriculumHome'))
const ECECurriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/ECECurriculum'))
const PrimaryCurriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/PrimaryCurriculum'))
const SecondaryCurriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/SecondaryCurriculum'))
const Curriculum2013Home = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/Curriculum2013Home'))
const ECE2013Curriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/ECE2013Curriculum'))
const Primary2013Curriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/Primary2013Curriculum'))
const Secondary2013Curriculum = lazyWithPreload(() => import('../../features/curriculumBrowsers/pages/Secondary2013Curriculum'))

const ClassRegisterList = lazyWithPreload(() => import('../../features/register/pages/ClassRegisterList'))
const ClassRegisterStudio = lazyWithPreload(() => import('../../features/register/pages/ClassRegisterStudio'))
const ClassRegisterEditor = lazyWithPreload(() => import('../../features/register/pages/ClassRegisterEditor'))
const ClassRegisterDetail = lazyWithPreload(() => import('../../features/register/pages/ClassRegisterDetail'))

/**
 * Auth + shell for a teacher page. `variant` selects the content container
 * (see TeacherLayout); it never changes the navigation.
 *
 * Two things here are about speed, not about access:
 *
 *   • While ProtectedRoute is still restoring the session, a device that
 *     holds one (the auth hint) starts downloading the shell's chunk and the
 *     page's chunk (`preload`, from the route table). They used to be asked
 *     for only after the session and profile had resolved, one after the
 *     other. Nothing renders early — ProtectedRoute still decides — and a
 *     signed-out visitor, who has no hint, downloads nothing extra.
 *   • The shell's own download shows TeacherShellFallback (the outline of the
 *     sidebar and page) instead of falling through to App.jsx's fallback, a
 *     2px line on an empty page.
 */
export function TeacherRoute({ children, variant, preload = null }) {
  useEffect(() => {
    if (!hasAuthSessionHint()) return
    TeacherLayout.preload()
    preload?.()
  }, [preload])

  return (
    <ProtectedRoute requiredRole="teacher">
      <Suspense fallback={<TeacherShellFallback />}>
        <TeacherLayout variant={variant}>{children}</TeacherLayout>
      </Suspense>
    </ProtectedRoute>
  )
}

// Legacy /teacher/test-papers, /teacher/exam-papers and /teacher/assessments
// paths redirect to the canonical /teacher/assessment-papers route family —
// same paper id, same query string (e.g. ?view=builder), so a bookmark, a
// dashboard deep-link or a saved notification link keeps landing on the
// exact same paper it always did. `suffix` is '/new', '/edit' or ''.
function LegacyAssessmentPaperRedirect({ suffix = '' }) {
  const { paperId } = useParams()
  const { search } = useLocation()
  const target = paperId
    ? `/teacher/assessment-papers/${paperId}${suffix}${search}`
    : `/teacher/assessment-papers${suffix}${search}`
  return <Navigate to={target} replace />
}

// A lesson plan's address without /edit opens the saved plan in My Library.
function LessonPlanItemRedirect() {
  const { lessonPlanId } = useParams()
  return <Navigate to={`/teacher/library/${lessonPlanId}`} replace />
}

// The Question Bank stopped being a page of its own: it is a view inside the
// Assessment Paper Studio, because a bank you can search but not insert from
// made the teacher copy questions out by hand. The route stays as a redirect so
// bookmarks, dashboard links and anything already sent to a teacher keep
// working — with the query string carried across, so a link that arrived
// filtered opens filtered.
function LegacyQuestionBankRedirect() {
  const { search } = useLocation()
  return <Navigate to={questionBankRedirectPath(search)} replace />
}

// Legacy Lesson Plan Studio path → the canonical /teacher/lesson-plans/new
// route. The query string is preserved so Teaching-Kit prefills,
// dashboard deep-links and saved bookmarks keep landing on the same
// pre-filled studio.
function LegacyLessonPlanStudioRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/teacher/lesson-plans/new${search}`} replace />
}

/**
 * A studio that is no longer offered: send the teacher to the studios list
 * with the reason in the URL (StudioUnavailableNotice renders it there).
 */
function UnavailableStudioRedirect({ tool }) {
  return <Navigate to={redirectTargetForTool(tool)} replace />
}

/**
 * A studio that `config/studioAvailability.js` gates — removed from the
 * teacher tools (Worksheets, Notes, Homework, Flashcards) or open to admins
 * only (Visual Studio). Teachers are sent to the tools list with a notice;
 * the studio's code and the teacher's saved documents are untouched.
 *
 * The wait on `loaded` is not decoration. `settings/global` arrives over a
 * snapshot, so for the first frames of a cold load the flags are the context's
 * defaults and the studio resolves, correctly and fail-closed, to unavailable.
 * Redirecting on that answer would bounce a teacher who legitimately has the
 * flag on, and the redirect is `replace` — they would not even be able to go
 * back. A skeleton frame is the cheaper mistake.
 */
export function FlaggedStudioRoute({ tool, children }) {
  const { loaded } = usePlatformSettings()
  const { isAdmin } = useAuth()
  const { isAvailable } = useStudioAvailability({ isAdmin })
  if (!loaded) return <PageLoader />
  if (!isAvailable(tool)) return <UnavailableStudioRedirect tool={tool} />
  return children
}

/** Shell-wrapped route. */
const page = (path, element, variant) => ({
  path,
  shell: true,
  element: <TeacherRoute variant={variant} preload={preloadOf(element)}>{element}</TeacherRoute>,
})

/** A studio behind the Free-plan gate. */
const studio = (path, tool, element) => page(path, <StudioGate tool={tool}>{element}</StudioGate>)

/** Deliberately outside the shell — the reason is required, not optional. */
const bare = (path, element, shellExemptReason) => ({
  path,
  element,
  shell: false,
  shellExemptReason,
})

/** A pure redirect: no page, so no shell to assert either way. */
const redirect = (path, element) =>
  bare(path, element, 'Redirect only — renders no page, so there is no shell to put it in.')

export const TEACHER_ROUTES = [
  // ── Dashboard, help, subscription ─────────────────────────────────
  // The dashboard brings its own grid and header but NOT its own
  // navigation — hence variant, not an exemption.
  page('/teacher', <TeacherDashboardLive />, 'dashboard'),
  page('/teacher/help', <TeacherHelpSupport />, 'dashboard'),
  // What the picture in the phone header opens (a phone has no side menu).
  page('/teacher/account', <TeacherAccountPage />, 'dashboard'),
  // Subscription moved here from /my-subscription so it sits in the teacher
  // area like every other teacher destination (App.jsx forwards teachers).
  page('/teacher/subscription', <MySubscriptionPage inShell />),
  // Legacy dashboard kept reachable during the V2 transition
  page('/teacher/classic', <TeacherDashboard />),

  // The old post-upgrade page drew a receipt from fixed values, whatever the
  // teacher had really paid. The subscription page shows the real plan.
  redirect('/teacher/welcome-to-pro', <Navigate to="/teacher/subscription" replace />),

  // Addresses teachers guess: these pages live outside /teacher, or on it.
  redirect('/teacher/settings', <Navigate to="/settings" replace />),
  redirect('/teacher/profile', <Navigate to="/settings/profile" replace />),
  redirect('/teacher/notifications', <Navigate to="/teacher" replace />),

  // ── Preview routes ────────────────────────────────────────────────
  // Mock data only; nothing here reads or writes Firestore, which is why
  // they are unguarded. The dashboard preview keeps the shell because the
  // shell is part of what it previews.
  {
    path: '/teacher/dashboard-preview',
    shell: true,
    element: <TeacherLayout variant="dashboard"><TeacherDashboardV2 /></TeacherLayout>,
  },
  bare('/teacher/register-preview', <ClassListRegisterPreview />,
    'Component fixture for pre-deployment review of the Class List / Register '
    + 'screens in isolation; the surrounding chrome is not what is under review.'),
  bare('/teacher/register-preview/capture', <CapturePreview />,
    'Component fixture — see /teacher/register-preview.'),
  bare('/teacher/register-preview/review', <ImportReviewPreview />,
    'Component fixture — see /teacher/register-preview.'),

  // ── Assessment Paper Studio ───────────────────────────────────────
  // Teacher-only, private. One studio for every assessment type:
  // topic/weekly/mid-term/end-of-term tests AND mock/examination/final
  // examinations — which type a paper is comes from its own assessmentType,
  // never from the route used to open it. Both create and edit run through
  // the same studio so a saved paper reopens in the full, type-complete
  // builder. Free sees a sample (StudioGate).
  studio('/teacher/assessment-papers', 'assessment', <AssessmentList />),
  studio('/teacher/assessment-papers/new', 'assessment', <AssessmentStudio />),
  studio('/teacher/assessment-papers/:paperId/edit', 'assessment', <AssessmentStudio />),

  // Legacy Test Paper Studio / Exam Studio / pre-rename Assessment paths —
  // the two studios were merged into one Assessment Paper Studio (paper id +
  // query string preserved); kept as redirects so old bookmarks, dashboard
  // deep-links and saved notification links keep resolving.
  redirect('/teacher/assessment-papers/:paperId', <LegacyAssessmentPaperRedirect suffix="/edit" />),
  redirect('/teacher/test-papers', <LegacyAssessmentPaperRedirect />),
  redirect('/teacher/test-papers/new', <LegacyAssessmentPaperRedirect suffix="/new" />),
  redirect('/teacher/test-papers/:paperId/edit', <LegacyAssessmentPaperRedirect suffix="/edit" />),
  redirect('/teacher/exam-papers', <LegacyAssessmentPaperRedirect />),
  redirect('/teacher/exam-papers/new', <LegacyAssessmentPaperRedirect suffix="/new" />),
  redirect('/teacher/exam-papers/:paperId/edit', <LegacyAssessmentPaperRedirect suffix="/edit" />),
  redirect('/teacher/assessments', <LegacyAssessmentPaperRedirect />),
  redirect('/teacher/assessments/new', <LegacyAssessmentPaperRedirect suffix="/new" />),
  redirect('/teacher/assessments/:paperId/edit', <LegacyAssessmentPaperRedirect suffix="/edit" />),

  // ── Lessons + Lesson Plan Studio ──────────────────────────────────
  page('/teacher/lessons', <LessonDashboard />),
  page('/teacher/lessons/new', <LessonEditor />),
  page('/teacher/lessons/:lessonId/edit', <LessonEditor />),
  // The learner's own /lessons/:lessonId is closed to teacher accounts.
  bare(
    '/teacher/lessons/:lessonId',
    <ProtectedRoute requiredRole="teacher"><LessonPlayer preview /></ProtectedRoute>,
    'Full-screen preview of a slide lesson exactly as a learner sees it, with '
    + 'its own way back to My lessons. Nothing is recorded as learning.',
  ),
  // Lesson Plan Studio stays open on Free (the one studio every plan can
  // use). Canonical routes: list (library filtered to lesson plans),
  // create, edit-by-id. Behind StudioGate only for the allowance line and
  // the usage reminder — Free's lesson_plan allowance is above 0, so the
  // gate never locks it.
  redirect('/teacher/lesson-plans', <Navigate to="/teacher/library?type=lesson_plans" replace />),
  page('/teacher/lesson-plans/new', <StudioGate tool="lesson_plan"><LessonPlanStudio /></StudioGate>),
  page('/teacher/lesson-plans/:lessonPlanId/edit', <StudioGate tool="lesson_plan"><LessonPlanStudio /></StudioGate>),
  redirect('/teacher/lesson-plans/:lessonPlanId', <LessonPlanItemRedirect />),
  redirect('/teacher/generate/lesson-plan', <LegacyLessonPlanStudioRedirect />),

  // ── Generator studios (Pro/Max — Free sees a read-only sample) ─────
  // Homework, Worksheets, Flashcards and Notes Studio were taken off the
  // teacher tools in 2026-12 (config/studioAvailability.js). Not deleted: the
  // modules still build and these routes still mount them behind the gate,
  // so an old link lands on the tools list with a notice and bringing a
  // studio back is a one-line change there.
  // The availability check sits OUTSIDE the plan gate: the other way round, a
  // Free teacher was sold a plan for a studio that no longer exists.
  page('/teacher/generate/homework', (
    <FlaggedStudioRoute tool="homework"><StudioGate tool="homework"><HomeworkStudio /></StudioGate></FlaggedStudioRoute>
  )),
  page('/teacher/generate/worksheet', (
    <FlaggedStudioRoute tool="worksheet"><StudioGate tool="worksheet"><WorksheetGenerator /></StudioGate></FlaggedStudioRoute>
  )),
  page('/teacher/generate/flashcards', (
    <FlaggedStudioRoute tool="flashcards"><StudioGate tool="flashcards"><FlashcardGenerator /></StudioGate></FlaggedStudioRoute>
  )),
  studio('/teacher/generate/scheme-of-work', 'scheme_of_work', <SchemeOfWorkGenerator />),
  studio('/teacher/generate/mark-schedule', 'mark_schedule', <MarkScheduleStudio />),
  studio('/teacher/generate/weekly-forecast', 'weekly_forecast', <WeeklyForecastStudio />),
  studio('/teacher/generate/record-of-work', 'record_of_work', <RecordOfWorkStudio />),
  studio('/teacher/generate/class-timetable', 'class_timetable', <ClassTimetableStudio />),
  // Rubric Studio is RETIRED — 4-level descriptor rubrics are not part of the
  // Zambian curriculum or the school teaching file. Saved rubrics stay in My
  // Library, read-only; the studio itself is gone and the path is kept only so
  // an old bookmark lands somewhere useful instead of on the SPA fallback.
  redirect('/teacher/generate/rubric', <UnavailableStudioRedirect tool="rubric" />),
  page('/teacher/generate/notes', (
    <FlaggedStudioRoute tool="notes"><StudioGate tool="notes"><NotesStudio /></StudioGate></FlaggedStudioRoute>
  )),
  studio('/teacher/generate/sba', 'sba_task', <SbaTaskStudio />),
  studio('/teacher/generate/sba-secondary', 'sba_task', <SbaSecondaryStudio />),
  studio('/teacher/generate/sba-tracker', 'sba_tracker', <SbaMarkTracker />),
  studio('/teacher/generate/sba-planner', 'sba_planner', <SbaYearPlanner />),
  page('/teacher/sba', <SbaHub />),
  // Admin only: the ZedExams team draws the Picture Bank's diagrams here.
  page('/teacher/visual-studio', (
    <FlaggedStudioRoute tool="visual-studio"><VisualStudioPage /></FlaggedStudioRoute>
  )),
  redirect('/teacher/generate/visual-studio', <Navigate to="/teacher/visual-studio" replace />),
  // The old exam generator was upgraded to the block-based Assessment Paper
  // Studio; keep the path so saved links still land in the studio.
  redirect('/teacher/generate/exam-paper', <Navigate to="/teacher/assessment-papers" replace />),

  // ── Library, templates, question bank ─────────────────────────────
  page('/teacher/templates', <TemplateBank />),
  page('/teacher/templates/:id', <TemplateBankDetail />),
  page('/teacher/library', <TeacherLibrary />),
  page('/teacher/library/:id', <LibraryItemDetail />),
  page('/teacher/drafts', <RecoveryCentre />),
  redirect('/teacher/question-bank', <LegacyQuestionBankRedirect />),

  // ── Syllabi, curriculum, calendar ─────────────────────────────────
  // Books & Guides: "coming soon" for teachers until ZedExams' own books are in;
  // admins still read the Grade 7 Teacher's Guides here. Read-only and ungated.
  page('/teacher/notes-guides', <TeacherNotesGuides />),
  // ZedExams' own books (features/teacherBooks). The server decides which pages
  // a teacher may open; these routes only need a teacher.
  page('/teacher/notes-guides/:bookId', <BookPage />),
  bare(
    '/teacher/notes-guides/:bookId/read',
    <ProtectedRoute requiredRole="teacher"><BookReaderPage /></ProtectedRoute>,
    'A book read page by page: a page needs the whole screen, and the reader '
    + 'has its own bars, with a way back to the units.',
  ),
  bare(
    '/teacher/notes-guides/:bookId/find',
    <ProtectedRoute requiredRole="teacher"><BookSearchPage /></ProtectedRoute>,
    'Search inside a book, opened over the reader as well as from the units, '
    + 'with its own way back to either.',
  ),
  page('/teacher/syllabi', <SyllabiLibrary />),
  page('/teacher/calendar', <SchoolCalendar />),
  page('/teacher/curriculum', <CurriculumHome />),
  page('/teacher/curriculum/ece', <ECECurriculum />),
  page('/teacher/curriculum/primary', <PrimaryCurriculum />),
  page('/teacher/curriculum/secondary', <SecondaryCurriculum />),
  // Previous (2013) curriculum reference — some grades are still taught on it.
  page('/teacher/curriculum/2013', <Curriculum2013Home />),
  page('/teacher/curriculum/2013/ece', <ECE2013Curriculum />),
  page('/teacher/curriculum/2013/primary', <Primary2013Curriculum />),
  page('/teacher/curriculum/2013/secondary', <Secondary2013Curriculum />),

  // ── Class Register — official class lists that feed SBA, mark
  //    schedules, results, reports and progress (one roster, no retyping).
  //    The Class Register
  //    Studio adds daily attendance + official A4 register printing; it is
  //    ungated like the rest of the register (organisational tool, not a
  //    generator). ─────────────────────────────────────────────────
  page('/teacher/attendance', <ClassRegisterStudio />),
  page('/teacher/register', <ClassRegisterList />),
  page('/teacher/register/new', <ClassRegisterEditor />),
  page('/teacher/register/:classId', <ClassRegisterDetail />),
  page('/teacher/register/:classId/edit', <ClassRegisterEditor />),
  page('/teacher/register/:classId/:tab', <ClassRegisterDetail />),
]

/**
 * Any other /teacher address: "page not found" inside the shell, so the menu
 * stays. Kept OUT of TEACHER_ROUTES and its path out of a `path: '…'` literal
 * because the link guards read this file as text, and a wildcard there would
 * make every broken /teacher link look like a real page.
 */
const TEACHER_SPLAT = '/teacher/*'
export const TEACHER_NOT_FOUND_ROUTE = page(TEACHER_SPLAT, <TeacherNotFound />)
