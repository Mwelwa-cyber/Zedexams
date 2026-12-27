/**
 * learnerHome — the learner's Home, subject screen, profile and the
 * shell they all render in.
 *
 * The PAGES are deliberately not exported. Every one is route-mounted
 * with `lazy(() => import('…/pages/X'))`; a page behind a front door
 * lands in the chunk of everything that imports the door.
 *
 * What IS exported is what a sibling feature legitimately needs. Today
 * that is `features/learnerProgress`, which renders the same view-model
 * (My Progress and the Study Plan are a second reading of the dashboard's
 * data, not a second fetch of it) and the same primitives, so its empty
 * and loading states are the ones the learner already knows.
 */
export { default as useLearnerDashboard } from './hooks/useLearnerDashboard'
// The learner's menu (the bottom bar on a phone, the sidebar on a computer).
// The games' map screens mount outside the shell and draw it beside the map
// on a computer (features/games GameMapFrame, loaded lazily there).
export { default as LearnerBottomNav } from './components/LearnerBottomNav'
export { default as LearnerIcon, subjectIconName } from './components/LearnerIcon'
// The Next up card, so a subject's page under Study notes offers the same one.
export { default as SubjectNextUp } from './components/SubjectNextUp'
export {
  EmptyState,
  ErrorState,
  ProgressBar,
  SectionSkeleton,
} from './components/LearnerPrimitives'
// Pure. The note reader asks it which note follows the one just finished, in
// the same order the subject screen lists them; the Notes hub asks it which
// term each note sits in.
export { nextSubjectNote, noteTermLookup, orderSubjectNotes, subjectIdOf } from './lib/subjectProgressCore'
// Pure. The Notes hub files each note under Term 1/2/3 by the subject
// screen's own order, and opens a subject on the term that screen would.
// `subjectsTermFor` is the term Home's subject cards count; `bestOpenTerm`
// moves off a term with nothing to open, to the nearest one that has.
export { resolveActiveTerm, calendarTermInputs, subjectsTermFor } from './lib/learnerHomeCore'
export { bestOpenTerm } from './lib/subjectProgressCore'
// Pure. My progress (features/learnerProgress) states the same Overall
// percentage Home's subject list does, and describes each subject with the
// same words, so the two screens cannot disagree.
export { overallPercent } from './lib/zStudyHomeCore'
export { subjectRowParts, orderSubjectsForHome } from './lib/subjectProgressCore'
// The owner's subject pictures, so Take a quiz, Study a topic and the Notes
// hub's Pick a subject cards show a subject with the same picture Home and
// the sidebar do.
export { subjectPictureForSlug, subjectPictureUrl } from './lib/subjectPictures'
