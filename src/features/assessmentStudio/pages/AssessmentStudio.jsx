// Assessment Paper Studio v2 — block-based, parchment + oxblood design.
// One studio for every assessment type (tests AND examinations); backs
// /teacher/assessment-papers/new and /teacher/assessment-papers/:id/edit:
// sections[] + parts[] flow through serializeQuizSections /
// saveAssessmentQuestions on create and through hydrateQuizSections /
// updateAssessmentWithQuestions on edit, so a saved paper reopens here in the
// full builder (the standalone EditAssessment view it replaced is retired).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ref as storageRef, getDownloadURL } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'

import { useFirestore } from '../../../hooks/useFirestore'
import { useAuth } from '../../../contexts/AuthContext'
import { isFreePlanTeacher } from '../../../utils/teacherLibraryService'
import {
  clearAssessmentDraft,
  clearAssessmentDraftRemote,
  loadAssessmentDraft,
  loadAssessmentDraftMerged,
  saveAssessmentDraft,
  saveAssessmentDraftRemote,
} from '../hooks/useAssessmentDraft'
import { useUndoRedo } from '../hooks/useUndoRedo'
import { dropRemovedIds, pendingDeletionsAfterRestore, restoreSavedIds, samePaperContent } from '../lib/undoSavedIds.js'
import { TRUE_FALSE_SEED, asTrueFalse, optionsThrough, trueFalseSections, withOptionMedia } from '../lib/optionSlots.js'
import { endOfPaper, sectionPartId, withSectionPart } from '../lib/sectionPart.js'
import { linkDefaults, newPaperDefaults, profileDefaults } from '../lib/newPaperDefaults.js'
import {
  clearPaperCopy, holdsUnsavedPicture, noteSaveStarted, paperCopyDecision, pruneOldPaperCopies, readPaperCopy, timeMs, writePaperCopy,
} from '../lib/savedPaperCopy.js'
import { assignmentSelectorSeed, readActiveAssignmentSeed } from '../../../utils/activeAssignmentSeed'
import { resolveActiveAssignmentId } from '../../../utils/teachingProfileCore'
import { getTeachingProfile, listAssignments } from '../../../utils/teachingProfileService'
import { useRequestLock } from '../../../hooks/useRequestLock'
import { storage } from '../../../firebase/config'
import { generateAIQuizQuestions } from '../../../utils/aiAssistant'
import { partitionUsableQuestions } from '../lib/aiQuestionReview'
import { generateDiagram } from '../../../utils/generateDiagram'
import {
  createPagebreakSection,
  createPartGroup,
  createPassageSection,
  createStandaloneSection,
  emptyPassageQuestion,
  getQuestionKey,
  hasOnlyEmptyStarterSection,
  countAuthoredQuestions,
  hydrateQuizSections,
  collectSectionFirestoreIds,
  serializeQuizSections,
  orderPaperGroups,
  insertStandaloneSection,
} from '../../../utils/quizSections.js'
import { richTextHasContent } from '../../../utils/quizRichText.js'
import { getErrorMessage } from '../../../utils/errors.js'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import { compressImage } from '../../../utils/imageCompression'
import { getSchoolProfile } from '../../../utils/schoolProfileService'
import { applySchoolProfileDefaults, brandingForAiPaper, withSignupSchool } from '../../../utils/schoolProfile'
import { paperDifficultyPreset } from '../../../utils/teacherDefaults'
import { collectQuizIssues } from '../../../utils/quizValidation.js'
import { assertNoBlobImageUrls, applyUploadedImageUrls } from '../../../utils/importedQuizAssets.js'
import {
  shouldAutosaveToLibrary, shouldAutosaveOnDownload, paperSignature, isUntouchedPaper,
} from '../lib/assessmentAutosave.js'
import {
  REMOVAL_HOLD_MS, createPaperSession, isSaveFold, recordSave, removesPicture, restoresDeletedPicture,
  settleWithin,
} from '../lib/paperSaveCore.js'
import { setActiveShellNavGuard } from '../../../shared/utils/shellNavGuardCore'
import { useAutosavePreference } from '../../../hooks/useAutosavePreference'
import {
  buildAssessmentDocumentTitle, buildAssessmentHeaderTitle, isGeneratedAssessmentTitle,
} from '../lib/assessmentTitle.js'
import { isAssessmentDeleted, subscribeAssessmentDeletion } from '../../../utils/assessmentDeletion'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import QuestionBankPanel from '../components/QuestionBankPanel'
import QuestionBankView from '../components/QuestionBankView'
import QuestionBankPlacementPicker from '../components/QuestionBankPlacementPicker'
import {
  saveQuestionToBank, captureQuestionsToBank, bumpQuestionUsage, searchQuestionBank,
  parseBankQuestion, getBankQuestion,
} from '../../../utils/questionBankService'
import { withSharedParts } from '../../../utils/bankSharedPart.js'
import { countTopicMatches } from '../lib/questionBankPanel'
import {
  buildPlacementPlan, buildInsertedQuestion, insertBankSection, optionCountConflict, placementTypeLabel,
} from '../lib/questionBankPlacement'
import CreatePaperModal from '../components/CreatePaperModal'
import DiagramFixupPanel, { countDiagramsNeeded } from '../components/DiagramFixupPanel'
import { bankFiltersFromParams, bankFiltersToParams } from '../../../shared/utils/questionBankDeepLink'
import DiagramScanner from '../components/DiagramScanner'
import { uploadBankPicture, PICTURE_BANK_SUBJECTS_GENERIC } from '../../../utils/pictureBankService'
import { autoGenerateDiagrams, countDiagramJobs, DIAGRAM_AUTO_CAP } from '../lib/autoGenerateDiagrams'
import { consumeVisualHandoff, isVisualHandoffRequest } from '../../../utils/studioHandoff'
import { QuizVerifyModal } from '../../quizEditor'
import { isRichAnswer } from '../lib/assessmentQuestionTypes'
import { resolveSectionIndex, resolvePassageQuestionIndex } from '../lib/sectionTarget'
import ScanPaperModal from '../components/scan/ScanPaperModal'
import ImportReviewScreen from '../components/scan/ImportReviewScreen'
import { importHasQuestions } from '../lib/importReviewModel'
import { studioGradeToKbGrade, studioSubjectToKey, normalizeStudioFramework } from '../../../shared/utils/syllabusTopicOptions'
import {
  subjectLabel as kbSubjectLabel, paperGradeLabel, paperLevel,
  ASSESSMENT_TYPE_VALUES,
} from '../../../shared/utils/paperTaxonomy'
import { STUDIO_SUBJECTS, STUDIO_GRADES, ASSESSMENT_TYPE_LABELS as ASSESSMENT_TYPE_LABELS_META } from '../lib/assessmentStudioMeta'
import {
  importQuizDocument,
  revokeImportedQuizAssets,
} from '../../../services/quizImport/documentQuizImporter'
import { LIBRARY_TYPES } from '../../../config/library'
import { classifyForLibrary, assessmentLibraryGrade } from '../../../utils/libraryClassification'
// assessmentToDocx (and the heavy `docx` library behind it) is loaded on
// demand inside the export handler, so the Studio's initial route chunk
// stays lean for teachers who are only editing, not exporting.
import { buildAssessmentName } from '../../../utils/downloadFilename'
import { startBrandedDownload, prewarmExports } from '../../../utils/assessmentExportClient'
import { assessServerExportSupport } from '../../../utils/serverExportSupport'
import { printAssessmentAsPdf } from '../../../utils/assessmentToPdf'
import { openPrintWindow, PDF_SAVED, picturesMissing, printSavesPdf } from '../../../utils/printDocument'
import { buildFooterCode, computeSmartWarnings } from '../../../utils/assessmentPaperLayout'
import { buildAssessmentDocument } from '../../../utils/assessmentDocument'
import { sanitizePaperStems } from '../lib/inlineOptionStem'
import { usePaperPagination } from '../hooks/usePaperPagination'
import { computePaperHealth } from '../lib/paperHealth'
import { summarisePaperProgress } from '../lib/paperProgress'
import { nextQuestionSpec } from '../lib/nextQuestion'
import {
  analyseAnswerKey, answerKeyWarnings, planAnswerSpread, describeSpreadResult,
} from '../lib/answerKeyBalance.js'
import {
  analyseTopicSpread, topicSpreadWarnings, planTopicMix, describeTopicMixResult,
} from '../lib/topicSpread.js'
import {
  findOrderGiveaways, orderGiveawayWarnings, mixOrderGiveaways, describeOrderMix,
} from '../lib/orderGiveaway.js'
import { shortChoicesSuggestion } from '../lib/shortChoices.js'
import { resolveConfiguredChoiceCount } from '../../../utils/mcqChoices.js'
import { resolveFooterCode, footerCodeSource, footerFormFields } from '../lib/paperFooter.js'
import { offersTeacherScript } from '../../../utils/teacherScriptCore.js'
import { isEarlyYearsBlockKey, earlyYearsQuestion } from '../lib/earlyYearsBlocks.js'
import { isEarlyYearsLevel } from '../../../config/earlyYearsPrint.js'
import { buildExportValidationReport } from '../lib/assessmentValidationReport'
import { blockingIssuesByLocalId } from '../../../utils/assessmentExportGate'
import { buildAssessmentExportReadiness } from '../../../utils/assessmentExportReadiness'
import { buildPrintPdfReadiness, buildWordReadiness } from '../lib/printPdfReadiness'
import { resolveFigureForExport } from '../../../curriculum/diagrams/diagramCatalog'
import { compareToBlueprint } from '../lib/blueprintDrift'
import {
  canRegenerateQuestion, slotForQuestion, replaceQuestionInSections,
  mergeRegeneratedQuestion, setQuestionLock, flattenQuestions, avoidList,
  plainStem, isAuthoredEdit,
} from '../lib/questionRegeneration'
import { regenerateAssessmentQuestion } from '../../../utils/teacherTools'
import { useAiOperationLock } from '../../../hooks/useAiOperationLock'
import { stableFingerprint } from '../../../hooks/aiOperationLockCore'
import { mapAiQuestion } from '../../../utils/aiPaperToSections'
import { instantiateTemplate } from '../lib/paperTemplates'
import Icon from '../components/studioIcons'
import { TopBar } from '../components/AssessmentBars'
import { StudioTabs, StudioTopStack } from '../components/StudioTabs'
import { PaperDetailsSheet } from '../components/DocTitle'
import { shouldCollapsePaperHeader } from '../lib/assessmentHeaderSummary'
import useFocusWithin from '../hooks/useFocusWithin'
import { HomeView } from '../components/AssessmentHomeView'
import StudioGuide from '../../../shared/components/StudioGuide'
import { useStudioGuide } from '../../../shared/hooks/useStudioGuide'
import { ASSESSMENT_GUIDE_ID, ASSESSMENT_GUIDE_STEPS } from '../lib/studioGuideContent'
import { BuilderView } from '../components/AssessmentBuilderView'
import PaperHealthModal from '../components/PaperHealthModal'
import TableOfSpecificationView from '../components/views/TableOfSpecificationView'
import PaperTemplatePicker from '../components/PaperTemplatePicker'
import {
  PaperRenderView,
  BlockPickerSlide,
  AiSlide,
  EditorSlide,
  PasteImportSlide,
} from '../components/AssessmentSlideOvers'
import { HeaderDesignSlide } from '../components/HeaderDesignSlide'
import { headerFormFields, headerStyleFromForm } from '../../../utils/paperHeaderDesign'
import { firstPageFormFields, firstPageFromForm } from '../../../utils/paperCoverDesign'
import { estimatePaperMinutes } from '../../../utils/assessmentTiming'
import { normalizeSubject } from '../../../config/curriculum'
import { shouldBlockHydration } from '../lib/assessmentLoadGuard'

import '../../../shared/styles/assessmentStudio.css'
import StudioOutputBoundary from '../../../shared/components/StudioOutputBoundary'
import { requireTeacherDownload, requirePaidTeacherAi } from '../../../engines/payment-engine/teacherDownloads'

/* ------------------------------------------------------------------
 * Constants — kept compatible with library taxonomy and save schema.
 * ------------------------------------------------------------------ */

const STUDIO_TO_LIBRARY_SUBJECT = {
  English: 'English Language',
  'Integrated Science': 'Integrated Science',
  Mathematics: 'Mathematics',
  'Social Studies': 'Social Studies',
  'Expressive Art': 'Expressive Arts',
  'Technology Studies': 'Technology Studies',
  Cinyanja: 'Zambian Language',
  'Home Economics': 'Home Economics',
}
const STUDIO_TO_LIBRARY_ASSESSMENT_TYPE = {
  // Canonical registry values (paperTaxonomy.js ASSESSMENT_TYPES).
  topic_test: 'topic',
  weekly_test: 'monthly',
  mid_term: 'midterm',
  end_of_term: 'end_of_term',
  mock_exam: 'end_of_term',
  examination: 'end_of_term',
  final_exam: 'end_of_term',
  // Legacy/route-scoped values a saved paper may still carry.
  weekly: 'monthly',
  monthly: 'monthly',
  topic: 'topic',
  mock: 'end_of_term',
  exam: 'end_of_term',
  diagnostic: 'topic',
  pre_test: 'topic',
  post_test: 'topic',
  revision: 'topic',
  continuous: 'topic',
  summative: 'end_of_term',
  practical: 'topic',
  oral: 'topic',
  project: 'topic',
}

export const SUBJECTS = STUDIO_SUBJECTS
// Kept for back-compat with importers/tests; the paper-header + AI pickers now
// source their levels from the Syllabi Studio (useSyllabusLevelOptions), not
// this flat curriculum-blind list.
export const GRADES = STUDIO_GRADES
// Re-exported from assessmentStudioMeta.js — see the note there on why the
// small shared studio pieces read it from the neutral module instead.
export { TERMS } from '../lib/assessmentStudioMeta'

// Re-exported from assessmentStudioMeta.js — the canonical single source of
// truth for assessment type labels shared by both AssessmentStudio and
// AssessmentList. Named export kept for backwards compat with any import.
export const ASSESSMENT_TYPE_LABELS = ASSESSMENT_TYPE_LABELS_META

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const INSTRUCTION_PRESETS = [
  'Use a pen.',
  'Show all your working clearly.',
  'No calculators allowed.',
  'You have the full duration to complete this paper.',
]

/* ------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------ */

function safeStorageName(value, fallback = 'asset') {
  const cleaned = String(value || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return cleaned || fallback
}

function assetsById(assets = []) {
  return Object.fromEntries(assets.map(asset => [asset.id, asset]))
}

function buildStandaloneSection(raw = {}) {
  const question = asTrueFalse(raw)
  const type = question.type ?? 'mcq'
  const isTextAnswer = type === 'short_answer' || type === 'diagram' || type === 'essay' || type === 'fill_blanks'
  return createStandaloneSection({
    ...question,
    sharedInstruction: question.sharedInstruction ?? '',
    text: question.text ?? '',
    options: isTextAnswer
      ? []
      : Array.isArray(question.options) && question.options.length
        ? question.options
        : ['', '', '', ''],
    correctAnswer: isTextAnswer
      // A formatted answer is a document; String() would make it "[object Object]".
      ? (isRichAnswer(question.correctAnswer) ? question.correctAnswer : String(question.correctAnswer ?? ''))
      : question.correctAnswer ?? 0,
    explanation: question.explanation ?? '',
    topic: question.topic ?? '',
    marks: question.marks ?? 1,
    type,
    detectedType: question.detectedType ?? type,
    imageUrl: question.imageUrl ?? '',
    imageUploading: false,
    imageUploadStep: '',
    imageAssetId: question.imageAssetId ?? '',
    diagramText: question.diagramText ?? '',
    requiresReview: Boolean(question.requiresReview),
    reviewNotes: question.reviewNotes ?? [],
    importWarnings: question.importWarnings ?? [],
    sourcePage: question.sourcePage ?? null,
  })
}

function buildQuestionNumberMap(questions = []) {
  return Object.fromEntries(questions.map((question, index) => [getQuestionKey(question), index + 1]))
}

// Reverse of the createAssessment payload: map a stored assessment doc back
// onto the studio's `form` shape so editing reopens with every paper-level
// field (cover toggles, MCQ layout, import metadata) intact.
// Only defined keys are returned so the caller can spread over form defaults.
function mapAssessmentToForm(a = {}) {
  const out = {}
  const copy = (key, transform) => {
    if (a[key] !== undefined && a[key] !== null) out[key] = transform ? transform(a[key]) : a[key]
  }
  // A title THIS CODEBASE generated is deliberately NOT carried into the form.
  // `form.title` means "the teacher named this paper themselves", and the studio
  // regenerates the name from the paper's own fields whenever it is blank — so
  // leaving a generated title out is what lets a paper saved under the old
  // subject-less name pick up its subject and real term the next time it is
  // saved. A name a human chose is copied through untouched.
  if (typeof a.title === 'string' && a.title.trim()
    && !isGeneratedAssessmentTitle(a.title, a)) {
    out.title = a.title
  }
  if (a.subject != null) out.subject = normalizeSubject(a.subject)
  // Normalise a saved grade into the picker's value scheme ('Grade 4' → '4',
  // 'Nursery' → 'ECE_N', 'Form 1' → 'G8'). A legacy secondary "Grade 8"…"12"
  // is deliberately kept as its bare number (NOT converted to a Form) so old
  // papers open under their original level, flagged Legacy in the picker.
  copy('grade', (g) => paperLevel(g)?.value ?? String(g))
  copy('term', String)
  // The blueprint the paper was generated against, so reopening it keeps the
  // planned-vs-actual view rather than falling back to discovery.
  copy('blueprint')
  copy('year')
  copy('duration')
  copy('topic')
  copy('assessmentType')
  copy('framework', normalizeStudioFramework)
  copy('schoolName')
  // School identity from Teacher Settings → My School (printed in the paper
  // header alongside the school name).
  copy('schoolLogoUrl')
  copy('motto')
  copy('address')
  copy('emisNumber')
  copy('footerText')
  copy('className')
  copy('paperName')
  copy('assessmentDate')
  copy('coverInstructions')
  copy('endOfPaperText')
  copy('mcqOptionLayout')
  // Read the new field first and fall back to the legacy one, so a paper saved
  // by either build opens with the count its author chose (§3).
  if (a.answerChoiceCount != null) out.mcqAnswerChoiceCount = a.answerChoiceCount
  else copy('mcqAnswerChoiceCount')
  copy('gradeNumberStyle')
  copy('nameFieldStyle')
  copy('nameFieldLabel')
  // §2 — the sheet, read from the layout object with the loose top-level fields
  // as a fallback for papers saved before the object existed.
  if (a.layout && typeof a.layout === 'object') {
    if (a.layout.pageSize) out.pageSize = a.layout.pageSize
    if (a.layout.orientation) out.orientation = a.layout.orientation
    if (a.layout.margins) out.margins = a.layout.margins
    if (a.layout.bodyFont) out.bodyFont = a.layout.bodyFont
    if (a.layout.bodySize) out.bodySize = a.layout.bodySize
  } else {
    copy('pageSize')
    copy('orientation')
    copy('margins')
  }
  copy('ungroupedOrder')
  copy('optionLetterCase')
  // A footer the teacher typed comes back; a generated one keeps following
  // the paper's own fields.
  Object.assign(out, footerFormFields(a))
  // The header design and its settings. Always set, unlike the optional keys
  // above: a paper saved before designs existed has no `headerStyle` and must
  // open on the current header, not inherit the design of whichever paper the
  // studio had open before it.
  Object.assign(out, headerFormFields(a))
  // …and whether the first page is that header or a cover page, the same way.
  Object.assign(out, firstPageFormFields(a))
  copy('mode')
  copy('importStatus')
  copy('sourceFileName')
  copy('sourceContentType')
  if (Array.isArray(a.importWarnings)) out.importWarnings = a.importWarnings
  for (const key of [
    'showNameField', 'showDateField', 'showMarksField', 'showClassField',
    'showQuestionMarks', 'allowPerQuestionChoiceCount',
  ]) {
    if (typeof a[key] === 'boolean') out[key] = a[key]
  }
  return out
}

// The name the paper is FILED under — the library, Recent Documents, the
// dashboard and the download filename all show this. It carries the subject and
// the term (read from the paper, never defaulted), because identifying one paper
// among a teacher's others is its whole job: without them, every Grade 4
// end-of-term paper a teacher wrote in 2026 was called the same thing.
//
// Distinct from the title printed ON the paper (below), which omits the subject
// because the header prints it on its own line. Both live in assessmentTitle.js.
export function buildTitleFromForm(form) {
  return buildAssessmentDocumentTitle(form)
}

// The title as it prints in the paper's header — no subject, since the header
// renders the subject directly beneath it. This is what the studio's
// "Auto-generated header" card previews.
export function buildHeaderTitleFromForm(form) {
  return buildAssessmentHeaderTitle(form)
}


/* ------------------------------------------------------------------
 * Form defaults — module-level so startBlankPaper can reference the
 * same shape the useState initializer uses, without duplicating it.
 * ------------------------------------------------------------------ */
function makeDefaultForm() {
  return {
    title: '',
    subject: 'Integrated Science',
    grade: '4',
    term: '1',
    year: new Date().getFullYear(),
    duration: 60,
    type: 'assessment',
    topic: '',
    // A blank paper defaults to an End-of-Term Test — the teacher can pick
    // any of the 7 assessment types (4 tests, 3 examinations) from the
    // grouped picker; nothing about the studio route restricts the choice.
    assessmentType: 'end_of_term',
    // Curriculum framework the paper targets: '2023' (new CBC) or '2013'
    // (previous outcome-based syllabus). Drives which syllabus the subject +
    // topic pickers read AND which KB the generators ground on.
    framework: '2023',
    schoolName: '',
    // School identity (seeded from the saved school profile by
    // applySchoolProfileDefaults; rendered in the paper header when set).
    schoolLogoUrl: '',
    motto: '',
    address: '',
    emisNumber: '',
    footerText: '',
    className: '',
    paperName: '',
    assessmentDate: '',
    coverInstructions: '',
    showNameField: true,
    showDateField: true,
    showMarksField: true,
    showClassField: false,
    // MCQ option presentation (applies to every multiple-choice question).
    mcqOptionLayout: 'vertical',      // 'vertical' | 'horizontal'
    // A–D on a new paper. It is a stored DEFAULT, not a rendering rule: papers
    // saved before this setting existed carry nothing here and keep printing
    // every option they hold, because applying a recommendation retroactively
    // could stop printing the option their correct answer points at (§3).
    mcqAnswerChoiceCount: 4,          // 3 (A–C) | 4 (A–D) | 5 (A–E)
    // Off by default: a stray setting on one imported question should not give
    // it a different shape from the rest of its section.
    allowPerQuestionChoiceCount: false,
    // §4 — whether the mark prints beside each question. A section may override.
    showQuestionMarks: true,
    // §9 — "GRADE 4", not "GRADE FOUR", unless a school's house style asks.
    gradeNumberStyle: 'numeral',      // 'numeral' | 'word'
    nameFieldStyle: 'name',           // name | learner | pupil | candidate | custom
    nameFieldLabel: '',
    // §2 — the sheet itself. Resolved through paperLayoutTokens for every
    // renderer; a paper with none of these set is A4 portrait with normal
    // margins, which is what every existing paper already is.
    pageSize: 'a4',
    orientation: 'portrait',
    margins: 'normal',
    // The body typeface, text size and answer-letter style for the preview,
    // Print/PDF and Word alike. 'auto' resolves by level (earlyYearsPrint.js):
    // an early-years paper prints big, round and lettered a / b; every other
    // paper prints exactly as it always has (Times, 11.5pt, A / B).
    bodyFont: 'auto',
    bodySize: 'auto',
    optionLetterCase: 'auto',
    // '' = the automatic footer code (buildFooterCode). Anything typed here is
    // printed instead and saved as the teacher's own (paperFooter.js).
    customFooterCode: '',
    // The header at the top of page 1 (utils/paperHeaderDesign.js). 'current'
    // is the header the studio has always drawn, and stays the default.
    headerDesign: 'current',          // 'current' | 'classic' (A) | 'badge' (B) | 'bold' (D)
    headerTitleAlign: 'auto',         // 'auto' | 'left' | 'centre'
    headerAccent: 'black',            // line colour: black | maroon | navy | green
    headerShowBadge: true,
    // What the paper opens with (utils/paperCoverDesign.js): the header band,
    // or a full cover page with the questions starting on page 2.
    firstPageKind: 'header',          // 'header' | 'cover'
    coverDesign: 'classic',           // classic (A) | framed (B) | bold (C) | banner (D) | sidebar (E)
    // Where the block of loose / ungrouped questions sits relative to the
    // sections: the number of sections that print before it. 0 = the loose
    // questions lead the paper (the historical default); the teacher can push
    // them below a section with the section's move-up control.
    ungroupedOrder: 0,
    endOfPaperText: '— END OF PAPER —',
    mode: '',
    // The blueprint a generated paper was planned against; null for a
    // hand-built paper, which simply has no stated intent to verify against.
    blueprint: null,
    importStatus: '',
    sourceFileName: '',
    sourceContentType: '',
    importWarnings: [],
  }
}

/* ------------------------------------------------------------------
 * Top-level component
 * ------------------------------------------------------------------ */

// Static studio identity — no route-level "test" vs "exam" variant. Every
// assessment type (test AND examination) is authored from this one studio;
// which type a saved paper is comes entirely from its own assessmentType.
const STUDIO_COPY = {
  studioName: 'Assessment Paper Studio',
  eyebrow: '📄 Teacher-only · Assessment Paper Studio',
  routeBase: '/teacher/assessment-papers',
  noun: 'assessment paper',
  nounPlural: 'assessment papers',
  Noun: 'Assessment paper',
  NounPlural: 'Assessment papers',
}

// "Check paper" shares its window with the quiz editor. A paper is printed, not
// published, so it says so.
const PAPER_CHECK_WORDING = {
  badge: '',
  title: 'Paper check',
  checking: 'Checking your paper…',
  errorNote: 'You can still print or download your paper.',
  blockers: count => `${count} to fix before printing`,
  blockerBadge: 'Fix',
  warnings: count => `${count} to look at`,
  warningBadge: 'Look at',
  unreadable: 'The full check did not finish. Only the simple checks were done, so read the paper through before you print it.',
  low: 'Nothing exact was found, but the score is low. Look at the bars above and read each question again.',
  clean: 'This paper looks ready to print.',
}

// How long leaving, or a download, waits for a save. A dead connection never
// answers, and must not hold the teacher or the paper back.
const LEAVE_SAVE_WAIT_MS = 5000
const EXPORT_SAVE_WAIT_MS = 6000

const loadWordExporter = () => import('../../../utils/assessmentToDocx')

// The "questions in your bank" hint is for a paper being started, not a
// finished one.
const BANK_HINT_UNTIL = 5

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

// One instance per paper. /new and every /:paperId/edit draw the same component
// in the same place, so without a key React keeps the open paper's questions,
// header and created id when the teacher moves to another paper.
//
// A new paper takes its own address once it is saved (adoptAddress below), and
// the router does not know: going through it would remount the studio, or reset
// the page, under a teacher who is typing. So when the router DOES go somewhere
// after that ("New paper" in the menu), it is a new visit and gets a new paper.
export default function AssessmentStudio() {
  const { paperId } = useParams()
  const { key: visitKey } = useLocation()
  const [visit, setVisit] = useState(0)
  const adoptedAtRef = useRef(null)
  const visitKeyRef = useRef(visitKey)
  visitKeyRef.current = visitKey
  const onAdopt = useCallback((adopted) => {
    adoptedAtRef.current = adopted ? visitKeyRef.current : null
  }, [])
  useEffect(() => {
    if (adoptedAtRef.current === null || adoptedAtRef.current === visitKey) return
    adoptedAtRef.current = null
    setVisit(n => n + 1)
  }, [visitKey])
  return <AssessmentStudioPaper key={paperId || `new-${visit}`} onAdopt={onAdopt} />
}

function AssessmentStudioPaper({ onAdopt }) {
  const cfg = STUDIO_COPY
  const {
    createAssessment, saveAssessmentQuestions, getMyAssessments,
    getAssessmentById, getAssessmentQuestions, updateAssessmentWithQuestions,
  } = useFirestore()
  const { currentUser, userProfile, isAdmin } = useAuth()
  const navigate = useNavigate()
  const { paperId: editId } = useParams()
  // Edit mode: the same studio now backs both /assessments/new and
  // /assessments/:id/edit so a saved paper reopens in the full, type-complete
  // builder instead of the older EditAssessment workflow.
  const isEditing = Boolean(editId)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedView = searchParams.get('view')
  // "How this works". Opens by itself once, and only on a plain first visit:
  // a saved paper being edited, or a link that asks for something (a view, a
  // bank insert, a Visual Studio hand-off), is not a first look at the studio.
  const guide = useStudioGuide(ASSESSMENT_GUIDE_ID, {
    blocked: isEditing || Boolean(searchParams.toString()),
  })

  // View + slide-over state
  const [view, setView] = useState(() => {
    // A refresh keeps the view the teacher was on. A saved paper has no Home:
    // it opens on Build.
    const views = isEditing ? ['builder', 'preview', 'marking-key', 'tos', 'bank'] : ['home', 'builder', 'preview', 'marking-key', 'tos', 'bank']
    return views.includes(requestedView) ? requestedView : views[0]
  })
  const viewRef = useRef(view)
  viewRef.current = view
  const [slideover, setSlideover] = useState(null) // 'blocks' | 'ai' | 'editor' | 'header-design' | null
  const [editorTargetKey, setEditorTargetKey] = useState(null)
  const [insertAfterIndex, setInsertAfterIndex] = useState(null) // for block picker
  const [insertPartId, setInsertPartId] = useState(null) // the Part that spot is in
  // Question-bank side panel. afterIndex is captured when the block picker
  // hands off, because closeSlide() resets insertAfterIndex.
  const [bankPicker, setBankPicker] = useState({ open: false, afterIndex: null })
  // The Use → place → insert step. Non-null means the placement picker is open
  // for `{ row, question, plan, conflict }`. Nothing reaches the paper until
  // the teacher picks a position.
  const [placement, setPlacement] = useState(null)
  // Row id the bank is mid-Use on, so its card can show it is working.
  const [bankUseBusyId, setBankUseBusyId] = useState('')
  // Passive nudge: "N bank questions match <topic> — insert?". A quiet
  // suggestion, never a modal. `nudgeDismissedFor` remembers the topic string
  // the teacher dismissed so a new topic re-offers.
  const [bankNudge, setBankNudge] = useState(null) // { count } | null
  const [nudgeDismissedFor, setNudgeDismissedFor] = useState('')
  const bankRowsRef = useRef(null) // cached bank rows for the nudge count
  const [pasteSlide, setPasteSlide] = useState({ open: false, afterIndex: null })
  const [toast, setToast] = useState(null)
  // The phone's paper-details sheet, opened by tapping the document title.
  const [detailsOpen, setDetailsOpen] = useState(false)
  // The Paper Header form. Once the paper's required details are filled and it
  // has been filed once, the long form collapses to a one-line summary and this
  // reopens it as a drawer — the builder page is about questions, not settings.
  const [headerEditorOpen, setHeaderEditorOpen] = useState(false)

  // Data state (compatible with existing schema). The initializer spreads the
  // deep-link params on top so a "Create for this lesson" link lands correctly.
  const [form, setForm] = useState(() => ({
    ...makeDefaultForm(),
    // The class, subject and term this teacher is most likely making a paper for.
    ...(isEditing ? {} : newPaperDefaults({ seed: readActiveAssignmentSeed(currentUser?.uid) })),
    // Pre-fill from a Lesson Plan Studio "Create for this lesson" deep-link
    // (?grade=G5&subject=mathematics&topic=…&term=2). Only values valid for the
    // studio's flat grade/subject/term lists are applied; the rest stay default.
    ...linkDefaults(searchParams),
  }))
  const [sections, setSections] = useState(() => [createStandaloneSection()])
  const [parts, setParts] = useState([])
  const [saving, setSaving] = useState(false)
  // Edit mode: load state and ownership guard.
  const [editLoading, setEditLoading] = useState(isEditing)
  const [editError, setEditError] = useState(null) // null | 'notfound' | 'denied' | 'loadfailed'
  // What saving has done to this paper's questions, for the next save and for
  // undo/redo: a snapshot cannot know any of it. See lib/paperSaveCore.js and
  // lib/undoSavedIds.js. Another paper gets a new object, so a save still
  // running for the one before cannot write its ids onto it.
  const savedRef = useRef(null)
  if (savedRef.current === null) savedRef.current = createPaperSession()
  // Wall-clock time of the last successful draft autosave, surfaced in the
  // top bar so the teacher can see their work is being kept ("Saved 14:32").
  const [draftSavedAt, setDraftSavedAt] = useState(null)
  // Edits made since the last autosave landed. Drives the "Unsaved changes"
  // vs "Saved on this device" status so the teacher always knows whether
  // their typing has been captured yet. Cleared by the per-keystroke DEVICE
  // draft autosave (~1s after typing stops).
  const [dirty, setDirty] = useState(false)
  // Edits not yet written to the durable LIBRARY copy. Distinct from `dirty`:
  // the device draft autosave clears `dirty` a moment after typing, but the
  // library copy is only current after a real persistAssessment. The library
  // autosave + the auto-save-on-download gate on THIS flag so a download never
  // skips edits the draft autosave already "cleared". Cleared only by a
  // library write.
  const [libraryDirty, setLibraryDirty] = useState(false)
  // Flips true once the paper has been written to the teacher's library
  // (createAssessment succeeded). Distinct from the local-device autosave —
  // this is the durable, cross-device copy.
  const [savedToLibrary, setSavedToLibrary] = useState(false)
  // The library doc id once this (new) paper has been persisted. When a NEW
  // paper is auto-saved on download, the route still says /new (editId is
  // undefined), so we track the created id here to update — rather than
  // duplicate — that same doc on later saves/downloads in this session.
  const createdIdRef = useRef(null)
  // Sections a save produced by filling in ids and picture addresses → the
  // sections it filled in. Lets the dirty tracking tell that from an edit.
  const saveFoldsRef = useRef(new WeakMap())
  // Bumped when a save finishes and the teacher edited meanwhile, so the
  // autosave runs again without waiting for one more edit.
  const [saveRound, setSaveRound] = useState(0)
  // "Leave without saving?" — { run }, only asked when a save cannot be made.
  const [leaveConfirm, setLeaveConfirm] = useState(null)
  // Flips true once THIS paper has been deleted (from the library list, in this
  // tab or another). A deleted paper must never be re-persisted by a pending or
  // in-flight autosave — the resurrection guard. Read synchronously by
  // persistAssessment and the autosave gate.
  const deletedRef = useRef(false)
  // The in-flight library write (autosave or manual). Held so an explicit
  // Save / Export can await a running autosave before persisting, which keeps
  // a brand-new paper's create single-flight — two concurrent persists could
  // otherwise create two library docs.
  const persistInFlightRef = useRef(null)
  // Is a library save waiting only for the typing to stop? Then hiding the page
  // makes it now. False while a removal is held for Undo.
  const autosaveDueRef = useRef(false)
  // Edits to a saved paper found on this device when it opened: { copy, ask }.
  const [foundCopy, setFoundCopy] = useState(null)
  // Paper-health gate. Replaces the old "first error → toast → bail" save flow
  // and the separate pre-publish checklist: one panel folds blocking issues,
  // advisory warnings, the paper stats and the AI quality check together so the
  // teacher sees the whole picture before saving / exporting.
  const [healthOpen, setHealthOpen] = useState(false)
  // Ready-made paper templates (common Zambian formats) — the picker seeds the
  // builder with empty-but-typed sections instead of a blank canvas.
  const [templateOpen, setTemplateOpen] = useState(false)
  // Quick-questions generator form. `topics` / `subtopics` are arrays so the
  // teacher can cover several topics + sub-topics in one generation (the same
  // multi-select flow as the full "Create paper with AI" modal), not one topic
  // at a time. `topic` is kept for back-compat with any override callers.
  // The curriculum framework is NOT here — it lives on the paper itself
  // (form.framework) so the header, the quick generator and the full-paper
  // modal all follow one choice.
  const [aiForm, setAiForm] = useState({ topics: [], subtopics: [], topic: '', count: 5, type: 'mcq' })
  // A ref-based lock (not just the disabled button prop) so a double-click or
  // an effect re-render can't fire a second concurrent generation before
  // React has re-rendered the disabled state.
  const { run: runGenerateQuestions, isLocked: aiGenerating } = useRequestLock()
  // Quick-questions review gate: after generation the questions land here for
  // an accept/discard pass instead of being appended straight into the paper.
  // { questions, droppedCount, titleTopic, kbWarning } | null. Survives the
  // slide-over closing so a generation is never lost to a stray tap.
  const [aiReview, setAiReview] = useState(null)
  // Library autosave failure surfacing: consecutive-failure streak (ref — no
  // re-render per failure) + the flag the status badge shows from the second
  // consecutive failure. Any successful library save clears both.
  const autosaveFailStreakRef = useRef(0)
  const [autosaveFailed, setAutosaveFailed] = useState(false)
  const [createPaperOpen, setCreatePaperOpen] = useState(false)
  const [diagramFixOpen, setDiagramFixOpen] = useState(false)
  // Clean Diagram Camera / Diagram Scanner — capture one diagram, clean it, then
  // add it as a question or save it to the picture bank.
  const [diagramScannerOpen, setDiagramScannerOpen] = useState(false)
  // Progress banner for the automatic post-generation diagram pass.
  // null when idle; { running, done, total } while/after a run.
  const [autoDiagram, setAutoDiagram] = useState(null)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [generatingDiagram, setGeneratingDiagram] = useState(false)
  const [importingDocument, setImportingDocument] = useState(false)
  // Import over existing questions waits on ConfirmDialog — { files, importOptions }.
  const [pendingImportDoc, setPendingImportDoc] = useState(null)
  // "Clear all" wipes every block back to a blank canvas — gated behind a
  // ConfirmDialog because it's destructive (undoable via the paper undo stack).
  const [clearAllOpen, setClearAllOpen] = useState(false)
  // Multi-page "Scan full test paper" camera modal.
  const [scanOpen, setScanOpen] = useState(false)
  // After a photo/scanned import, the review screen opens over the builder so
  // the teacher can check the reconstruction page-by-page before editing.
  const [reviewingImport, setReviewingImport] = useState(false)
  const reviewingImportRef = useRef(reviewingImport)
  reviewingImportRef.current = reviewingImport
  // Review-only original page images ({ [page]: objectUrl }), revoked when the
  // review screen closes so they never leak or get uploaded.
  const [reviewPageImages, setReviewPageImages] = useState({})
  // Safety net: revoke any review-only page URLs if the studio unmounts (or the
  // set is replaced) while the review screen is still open.
  useEffect(() => () => {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return
    Object.values(reviewPageImages).forEach(url => {
      if (typeof url === 'string' && url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url) } catch { /* already revoked */ }
      }
    })
  }, [reviewPageImages])
  const [importSummary, setImportSummary] = useState(null)
  const [importedAssets, setImportedAssets] = useState({})
  const importedAssetsRef = useRef(importedAssets)
  importedAssetsRef.current = importedAssets
  const [exporting, setExporting] = useState(false)
  const [recentPapers, setRecentPapers] = useState([])
  const [recentFailed, setRecentFailed] = useState(false)
  const [recentLoaded, setRecentLoaded] = useState(false)
  const [recentAttempt, setRecentAttempt] = useState(0)
  // The teacher's saved School Profile (name / default duration + cover
  // instructions). Loaded once; used to pre-brand a fresh paper and to
  // backfill the header on AI-created papers.
  const [schoolProfile, setSchoolProfile] = useState(null)
  // The active Teaching Profile class, for this paper and any "New paper" after it.
  const profileSeedRef = useRef(null)
  if (profileSeedRef.current === null) profileSeedRef.current = readActiveAssignmentSeed(currentUser?.uid)

  // Derived
  const serializedPreview = useMemo(
    () => serializeQuizSections(sections, parts),
    [sections, parts],
  )
  const questionNumbers = useMemo(
    () => buildQuestionNumberMap(serializedPreview.questions),
    [serializedPreview],
  )
  const questionCount = serializedPreview.questionCount
  // Questions the teacher has actually begun. Distinct from questionCount,
  // which counts SLOTS — including the blank starter question a fresh paper is
  // seeded with. Only this may decide whether the paper is worth persisting.
  const authoredQuestionCount = useMemo(() => countAuthoredQuestions(sections), [sections])
  const totalMarks = serializedPreview.totalMarks
  const estimatedMinutes = useMemo(
    () => estimatePaperMinutes(serializedPreview.questions),
    [serializedPreview.questions],
  )
  const autoTitle = form.title.trim() || buildTitleFromForm(form)
  const footerCode = resolveFooterCode(form, buildFooterCode(form))

  // How the Paper Header renders. A paper that has been filed at least once
  // (opened from the library, or saved from here) AND whose required details
  // are filled shows the one-line summary; anything else keeps the form open,
  // because on a new paper those settings ARE the task. `drawer` is the summary
  // with the full form over it — see assessmentHeaderSummary.js.
  //
  // `savedOnce` flips when the 2-second library autosave lands — a moment the
  // teacher does not choose. Landing it while they are typing in the INLINE
  // form would swap the field under the caret for a summary line, so the
  // collapse waits for focus to leave. Scoped to the inline case: when the
  // drawer is open the header is already collapsed behind it, and letting a
  // cursor in the drawer read as "keep the form" would turn the drawer back
  // into an inline form mid-edit — the same interruption, wearing a hat.
  const cursorInHeader = useFocusWithin('[data-paper-header-form]')
  const headerCollapsible = shouldCollapsePaperHeader({
    form,
    savedOnce: isEditing || savedToLibrary,
    cursorInside: cursorInHeader && !headerEditorOpen,
  })
  const headerMode = headerCollapsible
    ? (headerEditorOpen ? 'drawer' : 'summary')
    : 'form'

  // The single source-of-truth `assessment` document. Preview, PDF, DOCX,
  // warnings, and the marking key all consume this same shape.
  const assessmentDoc = useMemo(() => ({
    title: form.title.trim() || autoTitle,
    subject: form.subject,
    grade: form.grade,
    term: form.term,
    year: form.year,
    duration: form.duration,
    topic: form.topic,
    assessmentType: form.assessmentType,
    schoolName: form.schoolName,
    schoolLogoUrl: form.schoolLogoUrl,
    motto: form.motto,
    address: form.address,
    emisNumber: form.emisNumber,
    footerText: form.footerText,
    className: form.className,
    paperName: form.paperName,
    assessmentDate: form.assessmentDate,
    coverInstructions: form.coverInstructions,
    endOfPaperText: form.endOfPaperText,
    footerCode,
    showNameField: form.showNameField,
    showDateField: form.showDateField,
    showMarksField: form.showMarksField,
    showClassField: form.showClassField,
    mcqOptionLayout: form.mcqOptionLayout,
    mcqAnswerChoiceCount: form.mcqAnswerChoiceCount,
    answerChoiceCount: form.mcqAnswerChoiceCount ?? null,
    allowPerQuestionChoiceCount: Boolean(form.allowPerQuestionChoiceCount),
    showQuestionMarks: form.showQuestionMarks !== false,
    gradeNumberStyle: form.gradeNumberStyle || 'numeral',
    nameFieldStyle: form.nameFieldStyle || 'name',
    nameFieldLabel: form.nameFieldLabel || '',
    layout: {
      pageSize: form.pageSize || 'a4',
      orientation: form.orientation || 'portrait',
      margins: form.margins || 'normal',
      bodyFont: form.bodyFont || 'auto',
      bodySize: form.bodySize || 'auto',
    },
    optionLetterCase: form.optionLetterCase || 'auto',
    headerStyle: headerStyleFromForm(form),
    firstPage: firstPageFromForm(form),
    ungroupedOrder: form.ungroupedOrder ?? 0,
    passages: serializedPreview.passages,
    pagebreaks: serializedPreview.pagebreaks,
    parts: serializedPreview.parts,
    totalMarks,
    questionCount,
  }), [form, footerCode, autoTitle, serializedPreview, totalMarks, questionCount])

  // Header identity for the Table of Specifications. The grid itself comes from
  // the paper's own questions; this is only what the sheet is titled, so a
  // filed copy names the school, the paper and the teacher who wrote it.
  const tosMeta = useMemo(() => ({
    schoolName: form.schoolName || '',
    schoolLogoUrl: form.schoolLogoUrl || '',
    title: autoTitle,
    gradeLabel: paperGradeLabel(form.grade) || form.grade || '',
    subject: form.subject || '',
    term: form.term || '',
    year: String(form.year || ''),
    durationMinutes: Number(form.duration) || 0,
    framework: form.framework === '2013'
      ? '2013 Outcome-Based Curriculum'
      : '2023 Competence-Based Curriculum',
    assessmentType: ASSESSMENT_TYPE_LABELS_META?.[form.assessmentType] || '',
    teacherName: userProfile?.displayName || currentUser?.displayName || '',
  }), [form, autoTitle, userProfile, currentUser])

  // The REAL page count, measured by rendering the paper the print window's own
  // way. It replaces `Math.ceil((questionCount + totalMarks * 0.4) / 8)`, which
  // was shown to teachers as "Est. 3 pages · A4" and could not see a diagram, a
  // passage, a table, an inserted page break or twenty ruled answer lines.
  //
  // It counts the BROWSER print/PDF pages and says so in its own label. Word
  // paginates with its own engine and its own font metrics; a number from here
  // would be wrong there in a way a teacher only discovers on opening the file.
  const pagination = usePaperPagination({
    assessment: assessmentDoc,
    questions: serializedPreview.questions,
    passages: serializedPreview.passages,
    parts: serializedPreview.parts,
    pagebreaks: serializedPreview.pagebreaks,
    mode: 'paper',
  })
  // The marking key is a different document with its own page breaks, so its
  // sheets are drawn from its own measurement, taken only while it is on screen.
  const keyPagination = usePaperPagination({
    assessment: assessmentDoc,
    questions: serializedPreview.questions,
    passages: serializedPreview.passages,
    parts: serializedPreview.parts,
    pagebreaks: serializedPreview.pagebreaks,
    mode: 'scheme',
    enabled: view === 'marking-key',
  })

  // The canonical AssessmentDocument (§2). The preview, the PDF, Word and the
  // marking key all render THIS — one resolved layout, one set of metadata, one
  // marks model — rather than each deriving its own from the raw form.
  const paperDocument = useMemo(
    () => buildAssessmentDocument(assessmentDoc, serializedPreview.questions, { mode: 'paper' }),
    [assessmentDoc, serializedPreview.questions],
  )
  const markingKeyDocument = useMemo(
    () => buildAssessmentDocument(assessmentDoc, serializedPreview.questions, { mode: 'scheme' }),
    [assessmentDoc, serializedPreview.questions],
  )
  const paperBlocks = paperDocument.blocks
  const markingKeyBlocks = markingKeyDocument.blocks
  // The answer key and the topic order. The generator is asked to spread both,
  // but hand-typed, bank and scanned questions never pass through it, so the
  // finished paper is what gets checked. Each question's key is read against
  // the choice count that actually PRINTS for it (paper → section → question),
  // so a fix can never move an answer onto a hidden option.
  const choiceCountFor = useCallback((question, partId) => resolveConfiguredChoiceCount({
    paper: form,
    section: parts.find((p) => p.id === partId) || null,
    question,
    allowPerQuestion: Boolean(form.allowPerQuestionChoiceCount),
  }), [form, parts])
  const answerKey = useMemo(
    () => analyseAnswerKey(sections, { choiceCountFor }),
    [sections, choiceCountFor],
  )
  const topicSpread = useMemo(() => analyseTopicSpread(sections), [sections])
  // Matching and sequence questions printed in the order that answers them.
  const orderGiveaways = useMemo(() => findOrderGiveaways(sections), [sections])
  const shortChoices = useMemo(
    () => shortChoicesSuggestion(sections, { mcqOptionLayout: form.mcqOptionLayout }),
    [sections, form.mcqOptionLayout],
  )
  const warnings = useMemo(
    () => [
      ...computeSmartWarnings(assessmentDoc, serializedPreview.questions),
      ...answerKeyWarnings(answerKey),
      ...topicSpreadWarnings(topicSpread),
      ...orderGiveawayWarnings(orderGiveaways),
    ],
    [assessmentDoc, serializedPreview.questions, answerKey, topicSpread, orderGiveaways],
  )

  // Pre-publish validation — every blocking issue at once, folded into the
  // paper-health gate (PaperHealthModal) instead of the old "Save → toast →
  // fix → repeat" loop. The paper title is auto-generated (buildTitleFromForm), so we hand
  // the checker the resolved autoTitle rather than the raw (often blank)
  // form.title; that keeps the title check from firing on a paper whose name
  // the studio derives automatically.
  const validationResult = useMemo(
    () => collectQuizIssues({
      form: { title: autoTitle, subject: form.subject, grade: form.grade },
      sections,
      parts,
      questionNumbers,
      paper: true,
    }),
    [autoTitle, form.subject, form.grade, sections, parts, questionNumbers],
  )
  const validationIssues = validationResult.issues
  const errorCount = validationIssues.filter((i) => i.severity !== 'warn').length

  // Can this paper be downloaded / printed right now? Save was already gated on
  // these same blocking issues; the export buttons were not, which is how an
  // untouched starter block reached Word/PDF/Print as "1. (no question text)".
  // One decision drives both the buttons' disabled state and the click handler.
  // Required figures the catalog cannot draw, resolved with the SAME call the
  // exporters make. This is the one figure failure knowable before a render, and
  // knowing it here is what turns "the Word file came out with a hole in it"
  // into a button the teacher cannot click yet.
  // Assembled by the shared adapter, not here. The same six steps used to live
  // in this component and nowhere else, which is exactly why exporting the same
  // paper from the library list bypassed every one of them.
  const exportReadiness = useMemo(
    () => buildAssessmentExportReadiness({
      sections,
      parts,
      paperDetails: { title: autoTitle, subject: form.subject, grade: form.grade },
      // The paper's own settings, so the integrity checks read the answer-choice
      // count, the section marking rules and the declared totals the teacher set
      // rather than defaults.
      assessment: assessmentDoc,
      serialized: serializedPreview,
      // Already computed above for the error badges. Recomputing would be a
      // second answer to "what is wrong with this paper", and the day the two
      // disagree the badge and the banner tell a teacher different things.
      validationIssues,
      // The gate's resolver, not the preview's: it also refuses a figure whose
      // parameters cannot produce a true drawing, and the server export callable
      // runs the same one. See resolveFigureForExport.
      diagramResolver: resolveFigureForExport,
    }),
    [sections, parts, autoTitle, form.subject, form.grade, assessmentDoc, serializedPreview, validationIssues],
  )
  const exportGate = exportReadiness.gate
  // Two layers. Word asks only whether the paper is finished; Print and PDF also
  // ask whether it comes out of a browser correctly, which is what the measured
  // pagination answers. Keeping Word out of it is deliberate — see
  // printPdfReadiness.js.
  const printGate = useMemo(
    () => buildPrintPdfReadiness({ baseReadiness: exportReadiness, pagination }),
    [exportReadiness, pagination],
  )
  const wordGate = useMemo(
    () => buildWordReadiness({ baseReadiness: exportReadiness }),
    [exportReadiness],
  )
  // Which question cards to flag in the builder, so an unfinished question is
  // visible where it is fixed rather than only in the pre-export message.
  const questionIssues = useMemo(
    () => blockingIssuesByLocalId(validationIssues),
    [validationIssues],
  )

  // How far the paper has drifted from the blueprint it was generated against
  // (§3.4). The analysis tools use this to report planned-vs-actual instead of
  // reporting absence; a paper with no blueprint (hand-built, imported, or made
  // before blueprints existed) reports hasBlueprint:false and they fall back to
  // their own discovery view.
  const paperBlueprint = form.blueprint || null
  const blueprintDrift = useMemo(
    () => compareToBlueprint({
      blueprint: paperBlueprint,
      questions: serializedPreview.questions,
    }),
    [paperBlueprint, serializedPreview.questions],
  )

  // ── Rewrite ONE question (§3.6) ─────────────────────────────────────────
  // "I don't like question 4" used to mean regenerating the whole paper, which
  // threw away every question the teacher was happy with and every edit they had
  // made. Now one question is rewritten against the slot it occupies in the
  // paper's plan — same marks, same topic, same outcome, same thinking level —
  // and every other question object is left untouched
  // (src/utils/questionRegeneration.js holds that guarantee).
  const [rewritingKey, setRewritingKey] = useState(null)
  // A question the teacher has edited is confirmed before it is overwritten;
  // this holds the pending request while the confirm dialog is open.
  const [rewriteConfirm, setRewriteConfirm] = useState(null)
  // Idempotency lock: one intentional "rewrite this question" → one provider
  // call + one charge, even across a double-click / rapid tap / refresh / a
  // second tab. regenerateAssessmentQuestion.js's server-side reservation
  // enforces this; this is the client-side belt (mints + persists the key).
  const { run: runRegenerateLocked } = useAiOperationLock('assessment-studio:regenerate-question')

  function toggleQuestionLock(questionKey, locked) {
    setSections((prev) => setQuestionLock(prev, questionKey, locked).sections)
    showToast(locked
      ? 'Question locked — nothing will rewrite it.'
      : 'Question unlocked.')
  }

  async function rewriteQuestion(questionKey, { confirmed = false } = {}) {
    if (rewritingKey) return
    const question = flattenQuestions(sections)
      .find((q) => getQuestionKey(q) === questionKey)
    const verdict = canRegenerateQuestion(question)
    if (!verdict.allowed) {
      showToast(verdict.message, true)
      return
    }
    // Teacher edits are sacred: ask before replacing work they did by hand.
    if (verdict.confirm && !confirmed) {
      setRewriteConfirm({ questionKey, message: verdict.message })
      return
    }

    const number = questionNumbers[questionKey] || 0
    const slot = slotForQuestion(question, { blueprint: paperBlueprint, number, topic: form.topic })
    if (!slot) {
      showToast('Zed cannot rewrite this question. Write what it is about first, or edit it yourself.', true)
      return
    }

    setRewritingKey(questionKey)
    try {
      const payload = {
        grade: studioGradeToKbGrade(form.grade),
        subject: studioSubjectToKey(form.subject),
        framework: form.framework,
        assessmentType: form.assessmentType,
        slot,
        currentText: plainStem(question.text),
        avoid: avoidList(sections, questionKey),
      }
      const lockResult = await runRegenerateLocked({
        fingerprint: stableFingerprint(payload),
        action: async (idempotencyKey) => {
          const outcome = await regenerateAssessmentQuestion({ ...payload, idempotencyKey })
          if (!outcome.ok) {
            // The callable resolves rather than throws; a genuine failure must be
            // THROWN so the lock keeps the key reserved for a same-input retry
            // (never re-billed) instead of minting a fresh key.
            const err = new Error(outcome.error || 'Could not rewrite that question. Please try again.')
            err.response = outcome
            throw err
          }
          return outcome
        },
      })
      if (lockResult.reason === 'locked') return // a duplicate click slipped past rewritingKey
      const res = lockResult.ok ? lockResult.data : (lockResult.error?.response || {
        ok: false, error: lockResult.error?.message || 'Could not rewrite that question. Please try again.',
      })
      if (res.ok && res.data?.status === 'processing') {
        // The server already has this exact rewrite in flight (a retried call or
        // another tab) — the owning call will splice the result in.
        return
      }
      if (!res.ok) {
        showToast(res.error || 'Could not rewrite that question. Please try again.', true)
        return
      }
      const incoming = res.data?.question
      if (!incoming) {
        showToast('The rewrite came back empty — your question is unchanged.', true)
        return
      }
      // Splice in ONE question. Every other question object comes back
      // reference-identical, which is what keeps the rest of the paper — and
      // every teacher edit on it — exactly as it was.
      setSections((prev) => replaceQuestionInSections(prev, questionKey,
        // mapAiQuestion is the SAME converter the full-paper path uses, so a
        // rewritten question lands in exactly the shape a generated one does.
        (existing) => mergeRegeneratedQuestion(
          existing, asTrueFalse(mapAiQuestion(incoming).overrides), { slot },
        )).sections)
      showToast(`Question ${number} rewritten — the rest of the paper is unchanged.`)
    } finally {
      setRewritingKey(null)
    }
  }

  // The single "paper health" verdict — folds the blocking validation issues,
  // the advisory smart warnings, and the live paper stats into one object the
  // health gate (PaperHealthModal) renders, and that Save/Export gate on.
  // The pre-export validation report (§10). Built from the canonical document
  // and the measured layout, so the panel reports what a teacher is about to
  // print rather than what the editor happens to hold.
  const validationReport = useMemo(
    () => buildExportValidationReport({
      document: paperDocument,
      assessment: assessmentDoc,
      questions: serializedPreview.questions,
      pagination,
    }),
    [paperDocument, assessmentDoc, serializedPreview.questions, pagination],
  )

  const paperHealth = useMemo(
    () => computePaperHealth({
      validation: validationResult,
      smartWarnings: warnings,
      // The measured layout, so the panel a teacher is SENT to when an export
      // is refused actually lists the reason. Without it a layout refusal
      // opened a page saying everything was fine.
      pagination,
      // §10's full validation report — the defects a FINISHED paper can still
      // have: totals that do not add up, an answer that is no longer printed, a
      // question asking about a diagram it does not have, a formula that would
      // print as its own source. Every question can be complete and all four
      // still be true, so they cannot come from collectQuizIssues.
      report: validationReport,
      stats: {
        questionCount,
        totalMarks,
        // Named for what it is. It was still arriving as `estimatedPages`,
        // which is the name of the heuristic this replaced — a later reader
        // would reasonably treat it as a guess and round it, or fall back to
        // one when it is absent.
        printPdfPages: pagination.status === 'ready' ? pagination.pageCount : 0,
        estimatedMinutes,
        sectionCount: parts.length,
        duration: Number(form.duration) || 0,
      },
    }),
    [validationResult, warnings, pagination, validationReport, questionCount, totalMarks, estimatedMinutes, parts.length, form.duration],
  )

  // What the builder's status chip says is left: questions still to WRITE
  // (nothing in them yet) apart from things to FIX on questions already
  // started. Wording only — every gate still reads `paperHealth` above, where a
  // blank question blocks exactly as before. See lib/paperProgress.js.
  const paperProgress = useMemo(
    () => summarisePaperProgress({
      sections,
      issues: validationIssues,
      // Blockers that did not come from collectQuizIssues: the export report's.
      otherBlockerCount: Math.max(0, paperHealth.blockerCount - errorCount),
    }),
    [sections, validationIssues, paperHealth.blockerCount, errorCount],
  )

  /* ------------ helpers ------------ */
  const showToast = useCallback((message, isErr = false, ms = 2500) => {
    setToast({ message, isErr })
    window.clearTimeout(showToast._t)
    showToast._t = window.setTimeout(() => setToast(null), ms)
  }, [])

  // The one-tap fixes in Paper health. Each is planned against the paper
  // the teacher is looking at and lands as ONE sections change, so Undo takes
  // the whole fix back in one step.
  function handleSpreadAnswers() {
    const result = planAnswerSpread(sections, { choiceCountFor })
    if (result.sections !== sections) setSections(result.sections)
    showToast(describeSpreadResult(result), result.changes.length === 0 && !result.before.balanced)
  }
  function handleMixTopics() {
    const result = planTopicMix(sections)
    if (result.sections !== sections) setSections(result.sections)
    showToast(describeTopicMixResult(result), result.moved.length === 0 && !result.before.mixed)
  }
  function handleMixOrder() {
    const result = mixOrderGiveaways(sections)
    if (result.sections !== sections) setSections(result.sections)
    showToast(describeOrderMix(result), false, 4000)
  }
  function handleChoicesOnOneLine() {
    setF('mcqOptionLayout', 'horizontal')
    showToast('Choices now print on one line. Undo puts them back.')
  }

  // Visual Studio handoff (src/features/visualStudio): when this studio is
  // opened via "Send to Assessment Paper Studio" (?from=visual-studio), pull the
  // pending diagram out of sessionStorage and drop it onto the first question
  // — image above, blank "P: ___" rows + answer key as real question fields,
  // so the questions are never trapped inside the picture. Runs once on mount.
  useEffect(() => {
    if (isEditing) return
    if (!isVisualHandoffRequest(searchParams)) return
    const payload = consumeVisualHandoff()
    if (!payload) return
    const ALLOWED = ['imageUrl', 'imageAlt', 'imageWidth', 'diagramText', 'text', 'explanation', 'answerFormat', 'blankLabels']
    const patch = {}
    for (const k of ALLOWED) { if (payload[k] != null) patch[k] = payload[k] }
    // Assessment Diagram mode: the diagram is question 1 (image + instruction);
    // the scaffolded follow-up questions are appended as separate questions
    // BELOW it, so they're never trapped inside the picture.
    const followUps = Array.isArray(payload.followUps) ? payload.followUps : []
    setSections((prev) => {
      const base = (prev && prev.length) ? prev : [createStandaloneSection()]
      const next = [...base]
      next[0] = { ...next[0], question: { ...next[0].question, ...patch } }
      for (const fu of followUps) {
        if (!fu || !fu.text) continue
        next.push(createStandaloneSection({
          type: 'short_answer',
          detectedType: 'short_answer',
          options: [],
          correctAnswer: '',
          text: String(fu.text),
          marks: Number(fu.marks) || 2,
          answerFormat: fu.answerFormat || 'lines',
          answerLines: fu.answerLines != null ? fu.answerLines : null,
          blankLabels: Array.isArray(fu.blankLabels) ? fu.blankLabels : [],
          explanation: fu.explanation || '',
        }))
      }
      return next
    })
    setView('builder')
    showToast(followUps.length ? 'Diagram + questions added from Visual Studio' : 'Diagram added from Visual Studio')
    const sp = addressParams()
    sp.delete('from')
    writeAddressParams(sp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setF = useCallback((field, value) => {
    setForm(current => ({ ...current, [field]: value }))
  }, [])

  // ── The paper's own address ─────────────────────────────────────────────
  // A new paper lives at /new until it is saved. From then on the address bar
  // names the saved paper, so a refresh, a reopened tab or a copied link opens
  // that paper and not a blank one. Written straight to the browser's history:
  // the router would remount the studio under the teacher's cursor.
  const adoptedIdRef = useRef(null)
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const addressParams = useCallback(() => new URLSearchParams(
    adoptedIdRef.current ? window.location.search : searchParams,
  ), [searchParams])
  const writeAddressParams = useCallback((params) => {
    if (!adoptedIdRef.current) { setSearchParams(params, { replace: true }); return }
    const query = params.toString()
    window.history.replaceState(
      window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`,
    )
  }, [setSearchParams])
  function adoptAddress(id) {
    if (editId || !id || adoptedIdRef.current === id || !mountedRef.current) return
    if (window.location.pathname !== `${cfg.routeBase}/new`) return
    adoptedIdRef.current = id
    onAdopt?.(true)
    const query = viewRef.current === 'home' ? '' : `?view=${viewRef.current}`
    window.history.replaceState(window.history.state, '', `${cfg.routeBase}/${id}/edit${query}`)
  }

  // Sync view ↔ URL
  function changeView(next) {
    setView(next)
    const params = addressParams()
    if (next === 'home') params.delete('view')
    else params.set('view', next)
    writeAddressParams(params)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  // Filters the bank view opens with, read from the URL ONCE. The browser owns
  // its filter state from then on; recomputing this from `searchParams` would
  // let the write below feed back into the read and reset the teacher's typing.
  const bankViewFiltersRef = useRef(null)
  if (bankViewFiltersRef.current === null) {
    bankViewFiltersRef.current = bankFiltersFromParams(searchParams)
  }
  const bankViewFilters = bankViewFiltersRef.current

  // Mirror the bank view's filters back into the URL so the view is linkable
  // and survives a refresh — `replace` so filtering does not fill the back
  // button with every keystroke.
  const syncBankFiltersToUrl = useCallback((next) => {
    const params = bankFiltersToParams(next, addressParams())
    params.set('view', 'bank')
    writeAddressParams(params)
  }, [addressParams, writeAddressParams])

  function openSlide(name, opts = {}) {
    if (opts.questionKey != null) setEditorTargetKey(opts.questionKey)
    if (opts.insertAfter != null) setInsertAfterIndex(opts.insertAfter)
    else setInsertAfterIndex(null)
    setInsertPartId(opts.partId ?? null)
    setSlideover(name)
  }
  function closeSlide() {
    setSlideover(null)
    setEditorTargetKey(null)
    setInsertAfterIndex(null)
    setInsertPartId(null)
  }

  /* ------------ draft restore / autosave ------------ */
  // ── "Has the teacher touched this paper yet?" ──────────────────────────
  //
  // Nothing may be persisted — not a paper, not a question, not a draft row —
  // until the answer is yes. Loading /teacher/assessment-papers/new and doing
  // nothing used to file a paper holding one blank question about two seconds
  // later, on every visit, because this question was answered with a content
  // heuristic ("empty starter question AND no title AND no school name") that
  // the studio's OWN School-Profile seeding defeated: it writes the teacher's
  // school name onto an untouched paper, and the heuristic then read the paper
  // as edited. See isUntouchedPaper in assessmentAutosave.js.
  //
  // So the answer is identity against the baseline the machine established, and
  // every place the studio fills the paper in FOR the teacher re-arms that
  // baseline: the initial state here, the School-Profile seeding, "New paper",
  // and the edit-mode hydration of a saved paper. A teacher edit is then the
  // only thing that can make the paper differ from its baseline.
  // Settings → Advanced → "Autosave drafts". Off: no device draft, no cloud
  // draft and no library autosave — the paper is kept only when the teacher
  // presses Save (or downloads, which saves first). The one switch every other
  // studio already honours through useDraftManager / useDebouncedDraftWrite.
  const autosaveEnabled = useAutosavePreference()
  const pristineBaselineRef = useRef(null)
  // Latches on the first real edit, so a long paper is not re-serialised on
  // every keystroke for an answer that cannot change back. Re-arming clears it.
  const paperTouchedRef = useRef(false)
  const armPristineBaseline = useCallback((paper) => {
    pristineBaselineRef.current = paperSignature(paper)
    paperTouchedRef.current = false
  }, [])
  // The initial state IS the first baseline. Assigned during the first render
  // (not in an effect) so the very first run of the dirty-tracking effect below
  // already has something to compare against.
  if (pristineBaselineRef.current === null) armPristineBaseline({ form, sections, parts })
  const paperIsUntouched = useMemo(() => {
    if (paperTouchedRef.current) return false
    const untouched = isUntouchedPaper({ form, sections, parts }, pristineBaselineRef.current)
    if (!untouched) paperTouchedRef.current = true
    return untouched
    // pristineBaselineRef is a ref: re-arming it does not re-render, and every
    // re-arm site changes form/sections/parts in the same commit, which does.
  }, [form, sections, parts])
  // Live snapshot of the same answer, refreshed every render so the async draft
  // restore can re-check it AFTER the cloud read completes, without relying on
  // the stale `sections` captured when the effect first ran (the effect is keyed
  // only by uid). A ref, not state, because reading it must not re-run the effect.
  const isPaperUntouchedRef = useRef(true)
  isPaperUntouchedRef.current = paperIsUntouched
  // Latest committed paper, so an effect can compose the post-update values it
  // needs to re-arm the baseline with.
  const livePaperRef = useRef(null)
  livePaperRef.current = { form, sections, parts }

  // In edit mode we never restore the "new paper" draft — start as if a draft
  // was already considered so the restore effect below early-returns.
  const draftRestoredRef = useRef(isEditing)
  // Flips true once the draft restore has settled (loaded, found nothing, or
  // failed). The School-Profile seeding below waits on this so it never runs
  // before a restored draft lands and mistakes the half-restored paper for a
  // fresh one. It stays false in edit mode (the restore effect early-returns),
  // so seeding never touches a saved paper that already has its own branding.
  const [draftSettled, setDraftSettled] = useState(false)
  useEffect(() => {
    if (draftRestoredRef.current) return
    if (!currentUser?.uid) return
    if (!hasOnlyEmptyStarterSection(sections)) {
      draftRestoredRef.current = true
      setDraftSettled(true)
      return
    }
    draftRestoredRef.current = true
    // Autosave drafts is off: no draft is kept, so none is offered back either —
    // the same rule useDraftManager applies in every other studio. A draft left
    // from before the switch was turned off stays where it is, untouched, for
    // the day it is turned back on.
    if (!autosaveEnabled) {
      setDraftSettled(true)
      return
    }

    let cancelled = false
    // Pull the freshest draft across this device + the cloud. A 'remote' win
    // means the paper was last edited on another device.
    loadAssessmentDraftMerged(currentUser.uid).then(({ draft, source }) => {
      if (cancelled) return
      setDraftSettled(true)
      if (!draft) return
      // Re-check the LIVE state: don't clobber anything the teacher started
      // typing while the async cloud read was in flight.
      if (!isPaperUntouchedRef.current) return
      if (draft.form) setForm(current => ({ ...current, ...draft.form }))
      if (Array.isArray(draft.sections) && draft.sections.length) {
        // A draft is a paper not filed yet. Any saved id in it belongs to
        // another copy, and saving to it would fail.
        setSections(trueFalseSections(dropRemovedIds(
          draft.sections, new Set(draft.sections.flatMap(collectSectionFirestoreIds)),
        )))
      }
      if (Array.isArray(draft.parts)) setParts(draft.parts)
      // Restored draft is the new undo baseline — not the empty starter.
      resetUndoBaseline()
      if (draft.view === 'builder' || draft.view === 'preview') setView(draft.view)
      showToast(source === 'remote'
        ? 'Restored your draft from another device.'
        : 'Restored your unsaved draft.')
    }).catch(() => { /* draft restore is best-effort */ if (!cancelled) setDraftSettled(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid])

  // Load the teacher's saved School Profile. A new teacher has none yet, so the
  // school they gave at sign-up stands in for its name.
  const signupSchool = userProfile?.school || ''
  useEffect(() => {
    if (!currentUser?.uid) return
    let cancelled = false
    getSchoolProfile(currentUser.uid)
      .then(profile => {
        const next = withSignupSchool(profile, { school: signupSchool })
        if (!cancelled && next) setSchoolProfile(next)
      })
      .catch(() => { /* branding is best-effort — a fresh paper still works */ })
    return () => { cancelled = true }
  }, [currentUser?.uid, signupSchool])

  // Pre-brand a FRESH paper from the saved profile (school name + default
  // duration / cover instructions) so new papers print with the school
  // header without re-typing it. Runs once, only after the draft
  // restore has settled and only on an untouched paper — so it never
  // overwrites a restored draft or anything the teacher has started.
  // Fill in an untouched paper FOR the teacher. What we put there is not an
  // edit, so the baseline moves with it: otherwise the paper reads as changed
  // and the autosave files a paper holding one blank question.
  function seedUntouchedPaper(fill) {
    const seeded = fill(livePaperRef.current.form)
    // Read back at once by a second seed that lands before the next render.
    livePaperRef.current = { ...livePaperRef.current, form: seeded }
    setForm(seeded)
    armPristineBaseline(livePaperRef.current)
    // Undo must not step back past it: that would read as an edit too.
    resetUndoBaseline()
  }

  // The class and subject come from the Teaching Profile. Most teachers have it
  // on this device already (read as the form is made); on a new device it is
  // fetched, and used only while the paper is still untouched.
  useEffect(() => {
    const uid = currentUser?.uid
    if (isEditing || !draftSettled || !uid) return undefined
    if (profileSeedRef.current || !isPaperUntouchedRef.current) return undefined
    let cancelled = false
    Promise.all([getTeachingProfile(uid), listAssignments(uid)])
      .then(([profile, assignments]) => {
        if (cancelled || !assignments?.length) return
        const { id } = resolveActiveAssignmentId(profile || {}, assignments)
        const seed = assignmentSelectorSeed(assignments.find(a => a.id === id))
        const found = profileDefaults(seed)
        if (!found.framework) return
        profileSeedRef.current = seed
        if (!isPaperUntouchedRef.current) return
        seedUntouchedPaper(current => ({ ...current, ...found, ...linkDefaults(searchParams) }))
      })
      .catch(() => { /* best effort: the teacher can pick them */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSettled, currentUser?.uid, isEditing])

  const schoolDefaultsAppliedRef = useRef(false)
  useEffect(() => {
    if (schoolDefaultsAppliedRef.current) return
    if (!draftSettled || !schoolProfile) return
    schoolDefaultsAppliedRef.current = true
    if (!isPaperUntouchedRef.current) return
    seedUntouchedPaper(current => applySchoolProfileDefaults(current, schoolProfile))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSettled, schoolProfile])

  useEffect(() => {
    if (!currentUser?.uid) return
    // The cross-device draft is for unsaved NEW papers only. When editing an
    // existing assessment, the durable copy in Firestore is the source of
    // truth — don't shadow it with (or restore from) the new-paper draft.
    if (isEditing) return
    if (!draftRestoredRef.current) return
    // Once the paper is filed in the library (below), the library autosave is
    // the source of truth — stop maintaining a parallel "new paper" draft that
    // could otherwise resurrect as a duplicate on the next visit to /new.
    if (createdIdRef.current) return
    // Nothing to draft until the teacher has actually changed something. An
    // untouched paper holds only what the studio itself put there, and writing
    // that down leaves a draft row behind for a visit in which the teacher did
    // nothing at all.
    if (paperIsUntouched) return
    if (!autosaveEnabled) return
    const timer = setTimeout(() => {
      // Filed while this was waiting: a draft now would come back as a copy.
      if (createdIdRef.current) return
      const payload = { form, sections, parts, view }
      saveAssessmentDraft(currentUser.uid, payload)
      // Mirror to Firestore so the draft follows the teacher across devices.
      // Fire-and-forget; failures fall back to the local copy.
      saveAssessmentDraftRemote(currentUser.uid, payload)
      setDraftSavedAt(Date.now())
      // The device draft autosave has captured the latest edits — clear the
      // "unsaved" flag. NOTE: this does NOT clear `libraryDirty`; the library
      // copy is only current after a real persistAssessment.
      setDirty(false)
    }, 800)
    return () => clearTimeout(timer)
  }, [form, sections, parts, view, currentUser?.uid, isEditing, paperIsUntouched, autosaveEnabled])

  // ── The same safety for a SAVED paper ───────────────────────────────────
  // Until the library has an edit, this device does: a refresh, a closed tab or
  // a dead connection loses nothing. See lib/savedPaperCopy.js.
  useEffect(() => {
    if (!autosaveEnabled || !libraryDirty || paperIsUntouched || editLoading) return undefined
    if (!editId && !createdIdRef.current) return undefined
    const timer = setTimeout(() => keepOnDeviceRef.current(), 800)
    return () => clearTimeout(timer)
  }, [form, sections, parts, saveRound, libraryDirty, paperIsUntouched, autosaveEnabled, editLoading, editId])

  // ── Continuous autosave to the durable library ──────────────────────────
  // Files the paper in the teacher's library — and keeps it updated as they
  // edit — without an explicit "Save to library" click, so their work is never
  // stranded as a draft-only copy (covers every assessment type — tests and
  // examinations alike). Heavier than the device draft autosave (it serializes, uploads
  // images and writes the assessment doc), so it runs on a longer debounce,
  // never overlaps itself, and yields to an explicit save / export / import /
  // generation via the gate in shouldAutosaveToLibrary. Best-effort: a failure
  // leaves the draft holding the work and retries on the next edit.
  useEffect(() => {
    const ok = shouldAutosaveToLibrary({
      uid: currentUser?.uid,
      autosaveEnabled,
      // Questions with something in them — NOT the raw count, which includes
      // the blank starter question a new paper is seeded with.
      authoredQuestionCount,
      libraryDirty,
      saving,
      exporting,
      editLoading,
      importing: importingDocument,
      generating: aiGenerating,
      // Never autosave a paper that's been deleted (here or in another tab).
      deleted: deletedRef.current || isAssessmentDeleted(editId || createdIdRef.current),
    })
    autosaveDueRef.current = false
    if (!ok) return undefined
    // Saving a removed question or picture deletes the picture's file, so a
    // removal waits long enough for Undo.
    const removed = pendingDeletionsAfterRestore(
      [...savedRef.current.storedIds], [], restoreSavedIds(sections, savedRef.current),
    ).length > 0 || removesPicture(sections, savedRef.current)
    autosaveDueRef.current = !removed
    const timer = setTimeout(() => {
      // persistAssessment is single-flight via persistInFlightRef, so a manual
      // save/export that fires mid-debounce won't double-create the doc.
      runLibraryPersist().catch((err) => {
        console.error('Library autosave failed', err)
        // Surface a PERSISTENT failure to the teacher (the status badge flips
        // to "Autosave failed") — but only from the second consecutive
        // failure, so a one-off network blip stays silent. The autosave
        // retries on the next edit either way, and any successful save
        // (autosave or explicit) clears the flag in persistAssessment.
        autosaveFailStreakRef.current += 1
        if (autosaveFailStreakRef.current >= 2) setAutosaveFailed(true)
      })
    }, removed ? REMOVAL_HOLD_MS : 2000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, sections, parts, saveRound, libraryDirty, authoredQuestionCount, saving, exporting,
    editLoading, importingDocument, aiGenerating, currentUser?.uid, autosaveEnabled])

  // ── Deletion guard: stop autosaving a paper the teacher just deleted ──
  // If THIS paper is deleted from the library (in this tab or another), latch it
  // so no pending/in-flight autosave can re-create it, and tell the teacher.
  useEffect(() => subscribeAssessmentDeletion((id, deleted) => {
    if (!deleted) return
    if (id && (id === editId || id === createdIdRef.current)) {
      deletedRef.current = true
      clearPaperCopy(currentUser?.uid, id)
      showToast('This paper was deleted from your library.', true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [editId])

  // ── Edit mode: load the existing assessment + its questions ──────────
  // Hydrates the same in-memory shape the builder already uses, so every
  // block type (incl. essay/numeric/matching/sequence and short-answer
  // passage sub-questions) reopens exactly as saved.
  useEffect(() => {
    if (!isEditing || !editId || !currentUser?.uid) return
    let cancelled = false
    setEditLoading(true)
    setEditError(null)
    Promise.all([getAssessmentById(editId), getAssessmentQuestions(editId)])
      .then(([assessment, questions]) => {
        if (cancelled) return
        if (!assessment) { setEditError('notfound'); setEditLoading(false); return }
        if (!isAdmin && assessment.createdBy !== currentUser.uid) {
          setEditError('denied'); setEditLoading(false); return
        }
        // The paper's metadata says it has content but the questions read came
        // back empty. getAssessmentQuestions re-throws on a read error, so an
        // error would already have been caught by the outer .catch() above.
        // A zero-length result here therefore means one of two things: the paper
        // genuinely has no questions, or there is a data inconsistency (subcollection
        // missing but the counts say otherwise). shouldBlockHydration() resolves
        // the ambiguity using the
        // summary doc's questionCount / totalMarks: if either is > 0 with zero
        // questions, that is a failed read. Hydrating it would show a blank
        // editor and the next autosave would clobber the real counts with 0 —
        // permanent data loss. Fail loudly so the teacher can retry safely.
        if (shouldBlockHydration({ assessment, questions })) {
          setEditError('loadfailed'); setEditLoading(false); return
        }
        // Defaults under the saved values, never what the form happens to hold:
        // a field this paper does not store would keep another paper's.
        const hydratedForm = { ...makeDefaultForm(), ...mapAssessmentToForm(assessment) }
        setForm(hydratedForm)
        // §6 — a paper saved with its choices baked into the stem AND stored
        // separately prints them twice. Repaired on read rather than by a
        // one-off migration script, so a paper is fixed the moment a teacher
        // opens it and nothing has to be run against the whole collection.
        //
        // Nothing is saved by this: the repair is applied to the in-memory
        // paper, and it only reaches Firestore when the teacher next saves —
        // which is also when they have SEEN the result. A migration that
        // rewrote teacher content unattended is exactly what this avoids.
        const cleaned = sanitizePaperStems(questions)
        if (cleaned.changed) {
          showToast(
            `Removed a duplicated answer list from ${cleaned.report.removed.length} `
            + `question${cleaned.report.removed.length === 1 ? '' : 's'} — the choices now print once.`,
          )
        }
        const hydrated = hydrateQuizSections(
          cleaned.questions,
          assessment.passages || [],
          assessment.parts || [],
          assessment.pagebreaks || [],
        )
        // True / False used to be a multiple choice with two empty choices, which
        // blocks every download. Read as what it is; saved so on the next edit.
        hydrated.sections = trueFalseSections(hydrated.sections)
        setSections(hydrated.sections)
        setParts(hydrated.parts)
        savedRef.current = createPaperSession(
          hydrated.sections.flatMap(collectSectionFirestoreIds), hydrated.sections,
        )
        // The saved paper as loaded is the new "untouched" baseline: reopening a
        // paper is not editing it, so it must not arm an autosave that rewrites
        // the doc (and, for a paper repaired on read, does so unattended).
        armPristineBaseline({
          form: hydratedForm, sections: hydrated.sections, parts: hydrated.parts,
        })
        // The loaded paper is the new undo baseline — not the empty starter.
        resetUndoBaseline()
        // The loaded paper is already in the library and not yet edited.
        setSavedToLibrary(true)
        setDirty(false)
        setLibraryDirty(false)
        // Don't let the freshly-loaded setState flip the "unsaved" badge or
        // trigger a draft restore that clobbers it.
        draftRestoredRef.current = true
        dirtyTrackingReadyRef.current = false
        // Edits this device holds that never reached the library.
        pruneOldPaperCopies()
        const copy = autosaveEnabled ? readPaperCopy(currentUser.uid, editId) : null
        const decision = paperCopyDecision({
          copy,
          saved: { form: hydratedForm, sections: hydrated.sections, parts: hydrated.parts },
          savedAtMs: timeMs(assessment.updatedAt) || timeMs(assessment.createdAt),
        })
        if (decision !== 'none') setFoundCopy({ copy, ask: decision === 'ask' })
        else if (copy) clearPaperCopy(currentUser.uid, editId)
        if (searchParams.get('health')) {
          // "Show me", from the papers list: straight to what is left to fix.
          setHealthOpen(true)
          const params = addressParams()
          params.delete('health')
          writeAddressParams(params)
        }
        setEditLoading(false)
      })
      .catch((err) => {
        // The rules refuse a paper that was deleted exactly as they refuse
        // somebody else's, so 'permission-denied' is "gone or not yours" and
        // trying again cannot help. Any other failure is the connection: show
        // the 'loadfailed' state with Try again, not a false "not found".
        if (cancelled) return
        setEditError(err?.code === 'permission-denied' ? 'notfound' : 'loadfailed')
        setEditLoading(false)
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, isEditing, currentUser?.uid, isAdmin])

  // Mark the paper "dirty" the moment its content changes, so the status badge
  // can show "Unsaved changes" until the debounced autosave above clears it.
  // The first run (initial mount + async draft restore) is skipped so an
  // untouched paper never reads as unsaved; a real library save also clears it.
  const dirtyTrackingReadyRef = useRef(false)
  const trackedPaperRef = useRef(null)
  useEffect(() => {
    const tracked = trackedPaperRef.current
    trackedPaperRef.current = { form, sections, parts }
    if (!dirtyTrackingReadyRef.current) { dirtyTrackingReadyRef.current = true; return }
    // Everything the studio seeds for the teacher — defaults, deep-link params,
    // School-Profile branding, a "New paper" reset — re-arms the baseline, so a
    // paper that still matches it has not been edited and must not arm either
    // autosave. This is the trigger condition Bug 1 came down to.
    if (paperIsUntouched) return
    // Nor is a save filling in the ids and picture addresses it has stored.
    if (tracked && tracked.form === form && tracked.parts === parts
      && tracked.sections !== sections
      && isSaveFold(sections, tracked.sections, saveFoldsRef.current)) return
    setDirty(true)
    setLibraryDirty(true)
    setSavedToLibrary(false)
  }, [form, sections, parts, paperIsUntouched])

  // Put found edits back, as an edit: Undo takes them away again, and the
  // autosave files them. Runs after the tracking above has seen the saved paper.
  function restoreFoundCopy({ copy }) {
    const stored = savedRef.current.storedIds
    const gone = new Set(copy.sections.flatMap(collectSectionFirestoreIds).filter(id => !stored.has(id)))
    setForm({ ...makeDefaultForm(), ...copy.form })
    setSections(trueFalseSections(dropRemovedIds(copy.sections, gone)))
    setParts(Array.isArray(copy.parts) ? copy.parts : [])
    showToast('We brought back changes from this device that were not saved yet. Undo takes them away.', false, 7000)
  }
  useEffect(() => {
    if (!foundCopy || foundCopy.ask || editLoading) return
    setFoundCopy(null)
    restoreFoundCopy(foundCopy)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundCopy, editLoading])

  useEffect(() => () => revokeImportedQuizAssets(importedAssets), [importedAssets])

  /* ------------ paper-level undo / redo ------------ */
  // TipTap handles undo *inside* each text field; this covers structural
  // edits — add/remove/reorder questions & parts, header fields, type
  // switches — over the whole paper's form + sections + parts.
  const undoableValue = useMemo(() => ({ form, sections, parts }), [form, sections, parts])
  // Latest snapshot, read by the baseline-reset effect below without making it
  // depend on (and re-run for) every keystroke.
  const undoableValueRef = useRef(undoableValue)
  undoableValueRef.current = undoableValue
  const applyUndoable = useCallback((snap) => {
    if (!snap) return
    const restored = applyUploadedImageUrls(
      restoreSavedIds(snap.sections, savedRef.current),
      savedRef.current.uploadedById,
    )
    setForm(snap.form)
    setSections(restored)
    setParts(snap.parts)
    // A restored picture may be only an address: once its removal was saved, the
    // file was deleted.
    if (restoresDeletedPicture(restored, livePaperRef.current.sections, savedRef.current)) {
      showToast('Restored. Check the picture: it may need adding again.')
    }
  }, [showToast])
  const { undo, redo, canUndo, canRedo, reset: resetUndo } = useUndoRedo(undoableValue, applyUndoable, { isEqual: samePaperContent })

  // Wholesale paper replacements (edit-mode load, AI "create paper", document
  // import, cross-device draft restore) must re-seed the undo baseline to the
  // NEW content. Without this the hook's baseline stays the empty starter, so
  // the first Ctrl+Z on a loaded/imported/AI paper silently wipes it back to a
  // single blank question. Each replace site bumps this token; the effect then
  // reseeds from the post-update value.
  const [undoBaselineToken, setUndoBaselineToken] = useState(0)
  const resetUndoBaseline = useCallback(() => setUndoBaselineToken((n) => n + 1), [])
  useEffect(() => {
    if (undoBaselineToken === 0) return
    resetUndo(undoableValueRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoBaselineToken])

  // Leaving the page: a tab close, a refresh, a switch to another app (which on
  // a phone may be the last this page hears). Whatever is unsaved is kept on
  // this device, and the library save that was waiting is started. The browser
  // asks "Leave site?" only when the device could not keep it, or when the
  // teacher has autosave off.
  const keepOnDeviceRef = useRef(null)
  keepOnDeviceRef.current = () => {
    const uid = currentUser?.uid
    if (!uid || !libraryDirty || paperIsUntouched || editLoading || editError) return true
    const id = editId || createdIdRef.current
    if (deletedRef.current || isAssessmentDeleted(id)) return true
    if (!autosaveEnabled) return false
    const paper = livePaperRef.current
    if (id) return writePaperCopy(uid, id, paper)
    const at = Date.now()
    saveAssessmentDraft(uid, { ...paper, view: viewRef.current })
    return (loadAssessmentDraft(uid)?.savedAt || 0) >= at && !holdsUnsavedPicture(paper.sections)
  }
  useEffect(() => {
    const onHide = () => {
      keepOnDeviceRef.current()
      if (autosaveDueRef.current) runLibraryPersistRef.current().catch(() => {})
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') onHide() }
    const onBeforeUnload = (e) => {
      if (keepOnDeviceRef.current()) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [])

  // Global keyboard shortcuts. We deliberately let the browser/TipTap handle
  // Ctrl+Z while focus is in a text field so typing-level undo keeps working;
  // only when focus is outside an editable element do we drive paper undo.
  useEffect(() => {
    function onKeyDown(e) {
      // e.key can be undefined for some IME/soft-keyboard (Android) keydown
      // events — guard so the handler never throws "Cannot read properties of
      // undefined (reading 'toLowerCase')" and crash the studio.
      const key = (e.key || '').toLowerCase()
      if (key !== 'z' && key !== 'y') return
      if (!(e.ctrlKey || e.metaKey)) return
      const el = e.target
      const tag = el?.tagName
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
        el?.isContentEditable
      if (editable) return
      const wantRedo = key === 'y' || (key === 'z' && e.shiftKey)
      e.preventDefault()
      if (wantRedo) redo()
      else undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  /* ------------ recent papers (home + bank views) ------------ */
  useEffect(() => {
    // The bank view needs them too: "Use" with no paper open offers this list
    // as the answer to "insert into what?".
    if (view !== 'home' && view !== 'bank') return
    if (!currentUser?.uid) return
    let cancelled = false
    getMyAssessments(currentUser.uid)
      .then(list => {
        if (cancelled) return
        // One unified studio, one collection — recent papers show every
        // assessment type (tests and examinations alike), most-recent-first.
        const scoped = Array.isArray(list) ? list : []
        setRecentPapers(scoped.slice(0, 8))
        setRecentFailed(false)
        setRecentLoaded(true)
      })
      .catch(err => {
        console.warn('Failed to load recent papers:', err)
        if (!cancelled) setRecentFailed(true)
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, currentUser?.uid, recentAttempt])

  /* ------------ section + part mutators ------------ */
  function updateSection(sectionIndex, updater) {
    setSections(prev => prev.map((section, index) =>
      index === sectionIndex ? updater(section) : section,
    ))
  }
  // The same, for a result that arrives after a wait: `target` names the section
  // by id and is looked up in the paper as it stands NOW. A deleted section means
  // the result has nowhere to go and is dropped. See lib/sectionTarget.js.
  function updateTargetSection(target, updater) {
    setSections(prev => {
      const at = resolveSectionIndex(prev, target)
      return at === -1 ? prev : prev.map((section, index) => (index === at ? updater(section) : section))
    })
  }
  function updateStandaloneQuestion(sectionIndex, field, value) {
    updateSection(sectionIndex, section => ({
      ...section,
      question: {
        ...section.question,
        [field]: value,
        // A human typing in a question makes it their work: a later rewrite asks
        // before replacing it (§3.6). Only fields a person actually authors count
        // — an upload finishing or a renumber is the studio's doing, not theirs.
        ...(isAuthoredEdit(field) ? { teacherEdited: true } : null),
      },
    }))
  }
  // Apply a partial patch from the import review screen to a single item,
  // routing by its kind (standalone question / passage / passage sub-question).
  // Some patches arrive after a wait (a redraw, a table rebuild), so the item is
  // found by id and dropped if the teacher has deleted it meanwhile.
  function patchReviewItem(item, patch) {
    if (!item || !patch) return
    updateTargetSection(item, section => {
      if (item.kind === 'passage') {
        return { ...section, passage: { ...section.passage, ...patch } }
      }
      if (item.kind === 'passage-question') {
        const at = resolvePassageQuestionIndex(section.passage?.questions, item)
        const questions = (section.passage?.questions || []).map((q, i) =>
          i === at ? { ...q, ...patch } : q,
        )
        return { ...section, passage: { ...section.passage, questions } }
      }
      if (!section.question) return section
      return { ...section, question: { ...section.question, ...patch } }
    })
  }
  // Free the review-only original page object URLs. Safe to call repeatedly.
  function revokeReviewPageImages() {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return
    Object.values(reviewPageImages).forEach(url => {
      if (typeof url === 'string' && url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url) } catch { /* already revoked */ }
      }
    })
  }
  function closeImportReview() {
    setReviewingImport(false)
    revokeReviewPageImages()
    setReviewPageImages({})
  }
  // Append a blank question the OCR missed, from the review screen.
  function handleAddReviewQuestion() {
    setSections(prev => [...prev, createStandaloneSection({
      requiresReview: true,
      reviewNotes: ['Added during review — type the question, options and answer.'],
    })])
    showToast('Blank question added — it is at the end of the paper.')
  }
  // Replace a review item's figure with a teacher-cropped PNG blob. Diagrams are
  // line art, so upload the lossless PNG straight (no JPEG re-compression).
  async function handleCropReviewFigure(item, blob) {
    if (!blob || !currentUser?.uid) return
    try {
      const path = `assessment-images/${currentUser.uid}/${Date.now()}-review-crop.png`
      const snapshot = await uploadBytes(storageRef(storage, path), blob, { contentType: 'image/png' })
      const imageUrl = await getDownloadURL(snapshot.ref)
      patchReviewItem(item, { imageUrl, imageAssetId: '' })
      showToast('Figure cropped.')
    } catch (error) {
      showToast(`Crop failed: ${getErrorMessage(error)}`, true)
    }
  }
  // Persist a cleaned figure produced in-browser by "Clean original drawing" and
  // return its Storage URL — the chooser patches the item via its onResolved.
  // Diagrams are line art, so the lossless PNG is uploaded straight.
  async function handleCleanReviewFigure(item, blob) {
    if (!blob || !currentUser?.uid) return null
    const path = `assessment-images/${currentUser.uid}/${Date.now()}-review-clean.png`
    const snapshot = await uploadBytes(storageRef(storage, path), blob, { contentType: 'image/png' })
    return getDownloadURL(snapshot.ref)
  }
  function moveSection(sectionIndex, direction) {
    setSections(prev => {
      const next = [...prev]
      const target = sectionIndex + direction
      if (target < 0 || target >= next.length) return next
      ;[next[sectionIndex], next[target]] = [next[target], next[sectionIndex]]
      return next
    })
  }
  // Drag-to-reorder. moveSection swaps with a neighbour, which is the right
  // primitive for ↑/↓ but wrong for a drop three blocks away: replaying it as N
  // swaps moves every block in between as a side effect. This is one splice.
  function reorderSection(fromIndex, toIndex) {
    setSections(prev => {
      if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= prev.length) return prev
      const target = Math.max(0, Math.min(prev.length - 1, toIndex))
      if (target === fromIndex) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIndex, 1)
      next.splice(target, 0, moved)
      return next
    })
  }
  function removeSectionAt(sectionIndex) {
    setSections(prev => {
      const next = prev.filter((_, index) => index !== sectionIndex)
      return next.length ? next : [createStandaloneSection()]
    })
  }
  // A copy is a new question: without its own localId the two would share one
  // key, so an edit, a rewrite or a saved id meant for one reaches the other.
  function questionCopy(question) {
    const { localId: _original, ...rest } = question
    return { ...rest, _id: null }
  }
  function duplicateSectionAt(sectionIndex) {
    setSections(prev => {
      const source = prev[sectionIndex]
      if (!source) return prev
      const cloned = source.kind === 'passage'
        ? createPassageSection({
            ...source.passage,
            id: undefined,
            questions: (source.passage.questions || []).map(questionCopy),
          })
        : buildStandaloneSection(questionCopy(source.question))
      const next = [...prev]
      next.splice(sectionIndex + 1, 0, cloned)
      return next
    })
  }

  // Clear the whole paper body back to a single blank block. The next save
  // deletes the saved questions, as it does for any that left the paper. Header fields (title,
  // grade, school, etc.) are left intact — this clears questions, not the
  // paper's identity. Tracked by the undo stack, so a stray click is one
  // Ctrl+Z away.
  function clearAllBlocks() {
    setSections([createStandaloneSection()])
    setParts([])
  }

  // Every way of adding to the paper goes through here. `afterIndex` null and no
  // section named means "at the end": after the last block the teacher sees, in
  // its section. What was added is scrolled into view, and the returned sentence
  // says which question it is.
  function insertSectionsAfter(afterIndex, newSections, partId = null) {
    const place = (prev) => {
      const spot = afterIndex == null && !partId
        ? endOfPaper(prev, parts, form.ungroupedOrder ?? 0)
        : { index: afterIndex, partId }
      const placed = newSections.map(section => withSectionPart(section, spot.partId))
      if (hasOnlyEmptyStarterSection(prev)) return placed
      const at = spot.index == null ? prev.length : spot.index + 1
      return [...prev.slice(0, at), ...placed, ...prev.slice(at)]
    }
    setSections(place)
    const first = newSections[0]
    revealBlock(first)
    const numbers = buildQuestionNumberMap(serializeQuizSections(place(sections), parts).questions)
    const question = first?.kind === 'passage' ? first.passage?.questions?.[0] : first?.question
    const number = question ? numbers[getQuestionKey(question)] : 0
    if (!number) return 'Block added.'
    if (newSections.length > 1) return `Added ${newSections.length} questions, starting at question ${number}.`
    return first.kind === 'passage' ? `Added. Its questions start at question ${number}.` : `Added as question ${number}.`
  }
  function insertSectionAfter(afterIndex, newSection, partId = null) {
    return insertSectionsAfter(afterIndex, [newSection], partId)
  }

  // "Add another question", under the last block of the paper. Repeats the
  // shape of the question before it, in the same section; where "the same
  // again" has no obvious meaning the block picker opens at that spot instead.
  // Appends even on the untouched starter paper — unlike insertSectionAfter,
  // which REPLACES a lone blank starter, and would make this button look dead
  // on the very screen it is for.
  function addAnotherQuestion(afterIndex) {
    const spec = nextQuestionSpec(sections, afterIndex)
    if (!spec) {
      openSlide('blocks', { insertAfter: afterIndex, partId: sectionPartId(sections[afterIndex]) })
      return
    }
    const next = insertStandaloneSection(sections, spec)
    setSections(next.sections)
    revealQuestion(next.insertedQuestionId)
  }

  function addPart() {
    const part = createPartGroup({ order: parts.length, title: '' })
    // Leave the title blank (the A/B/C letter is derived from position, so it
    // stays correct after a reorder; the title input is for an optional
    // descriptive name like "Multiple Choice"). Matches CreateQuizV2/EditQuizV2.
    setParts(prev => [...prev, { ...part, order: prev.length }])
    revealQuestion(part.id)
  }
  // Reorder a whole Section (Part) relative to the other sections AND the block
  // of loose / ungrouped questions. `direction` is -1 (up) or +1 (down).
  // Swapping a section past the ungrouped block is how a teacher puts a section
  // header "on top" of questions that aren't in any section yet. We rewrite both
  // the parts[] order (which drives the A/B/C letter) and `ungroupedOrder`
  // (where the loose-questions block sits) so the builder, preview, PDF and DOCX
  // all stay in step.
  function moveSectionGroup(partId, direction) {
    const hasUngrouped = sections.some(section => {
      const pid = section.kind === 'passage'
        ? section.partId ?? null
        : section.question?.partId ?? null
      return !pid
    })
    const groups = orderPaperGroups(parts, form.ungroupedOrder ?? 0, hasUngrouped)
    const fromIndex = groups.findIndex(group => group.type === 'part' && group.part.id === partId)
    const toIndex = fromIndex + direction
    if (fromIndex < 0 || toIndex < 0 || toIndex >= groups.length) return
    const reordered = [...groups]
    ;[reordered[fromIndex], reordered[toIndex]] = [reordered[toIndex], reordered[fromIndex]]
    const ungroupedIndex = reordered.findIndex(group => group.type === 'ungrouped')
    const partsBeforeUngrouped = ungroupedIndex < 0
      ? 0
      : reordered.slice(0, ungroupedIndex).filter(group => group.type === 'part').length
    setParts(reordered
      .filter(group => group.type === 'part')
      .map((group, index) => ({ ...group.part, order: index })))
    setF('ungroupedOrder', partsBeforeUngrouped)
  }
  function updatePart(partId, field, value) {
    setParts(prev => prev.map(part => part.id === partId ? { ...part, [field]: value } : part))
  }
  function removePart(partId) {
    setParts(prev => prev.filter(part => part.id !== partId).map((part, i) => ({ ...part, order: i })))
    setSections(prev => prev.map(section => {
      if (section.kind === 'passage' && section.partId === partId) {
        return {
          ...section,
          partId: null,
          passage: {
            ...section.passage,
            questions: (section.passage.questions || []).map(q =>
              q.partId === partId ? { ...q, partId: null } : q,
            ),
          },
        }
      }
      if (section.kind === 'standalone' && section.question?.partId === partId) {
        return { ...section, question: { ...section.question, partId: null } }
      }
      return section
    }))
  }
  function assignSectionToPart(sectionId, partId) {
    setSections(prev => prev.map(section => {
      if (section.id !== sectionId) return section
      return withSectionPart(section, partId)
    }))
  }

  /* ------------ passage child question mutators ------------ */
  function updatePassageQuestion(sectionIndex, questionIndex, field, value) {
    updateSection(sectionIndex, section => ({
      ...section,
      passage: {
        ...section.passage,
        questions: section.passage.questions.map((question, index) => (
          index === questionIndex
            // Same rule as a standalone question: a human's edit is marked so a
            // rewrite asks before replacing it.
            ? {
              ...question,
              [field]: value,
              ...(isAuthoredEdit(field) ? { teacherEdited: true } : null),
            }
            : question
        )),
      },
    }))
  }
  function addPassageQuestion(sectionIndex, type = 'short_answer') {
    updateSection(sectionIndex, section => ({
      ...section,
      passage: {
        ...section.passage,
        questions: [
          ...section.passage.questions,
          emptyPassageQuestion({
            passageId: section.passage.id,
            type,
            options: type === 'mcq' ? ['', '', '', ''] : [],
            correctAnswer: type === 'mcq' ? 0 : '',
          }),
        ],
      },
    }))
  }
  function removePassageQuestion(sectionIndex, questionIndex) {
    updateSection(sectionIndex, section => ({
      ...section,
      passage: {
        ...section.passage,
        questions: section.passage.questions.filter((_, index) => index !== questionIndex),
      },
    }))
  }

  /* ------------ image upload ------------ */
  async function uploadStandaloneQuestionImage(sectionIndex, file) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast('Only JPG, PNG, and WEBP images are allowed.', true)
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('Image must be under 15 MB.', true)
      return
    }
    const sectionId = sections[sectionIndex]?.id
    updateStandaloneQuestion(sectionIndex, 'imageUploading', true)
    try {
      const compressed = await compressImage(file)
      const path = `assessment-images/${currentUser.uid}/${Date.now()}-q-${sectionIndex}.jpg`
      const snapshot = await uploadBytes(storageRef(storage, path), compressed, { contentType: 'image/jpeg' })
      const imageUrl = await getDownloadURL(snapshot.ref)
      updateTargetSection({ sectionId }, section => ({
        ...section,
        question: {
          ...section.question,
          imageUrl,
          imageAssetId: '',
          imageUploading: false,
          imageUploadStep: '',
        },
      }))
      showToast('Image attached.')
    } catch (error) {
      updateTargetSection({ sectionId }, section => ({
        ...section,
        question: { ...section.question, imageUploading: false },
      }))
      showToast(`Upload failed: ${getErrorMessage(error)}`, true)
    }
  }
  function removeStandaloneQuestionImage(sectionIndex) {
    updateSection(sectionIndex, section => ({
      ...section,
      question: { ...section.question, imageUrl: '', imageAssetId: '' },
    }))
  }

  // Passage image upload (used primarily by Map passages but also available
  // for comprehension passages that want a header illustration).
  async function uploadPassageImage(sectionIndex, file) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast('Only JPG, PNG, and WEBP images are allowed.', true)
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('Image must be under 15 MB.', true)
      return
    }
    const sectionId = sections[sectionIndex]?.id
    updateTargetSection({ sectionId }, section => ({
      ...section,
      passage: { ...section.passage, imageUploading: true },
    }))
    try {
      const compressed = await compressImage(file)
      const path = `assessment-images/${currentUser.uid}/${Date.now()}-p-${sectionIndex}.jpg`
      const snapshot = await uploadBytes(storageRef(storage, path), compressed, { contentType: 'image/jpeg' })
      const imageUrl = await getDownloadURL(snapshot.ref)
      updateTargetSection({ sectionId }, section => ({
        ...section,
        passage: { ...section.passage, imageUrl, imageUploading: false },
      }))
      showToast('Image attached.')
    } catch (error) {
      updateTargetSection({ sectionId }, section => ({
        ...section,
        passage: { ...section.passage, imageUploading: false },
      }))
      showToast(`Upload failed: ${getErrorMessage(error)}`, true)
    }
  }
  function removePassageImage(sectionIndex) {
    updateSection(sectionIndex, section => ({
      ...section,
      passage: { ...section.passage, imageUrl: '' },
    }))
  }

  // Per-option image upload (image-only and text+image MCQs).
  // `optionMedia` is a parallel array to `options`: optionMedia[i] = { imageUrl, alt }.
  async function uploadStandaloneOptionImage(sectionIndex, optionIndex, file) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast('Only JPG, PNG, and WEBP images are allowed.', true)
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Option image must be under 10 MB.', true)
      return
    }
    const sectionId = sections[sectionIndex]?.id
    try {
      const compressed = await compressImage(file, 600, 0.85)
      const path = `assessment-images/${currentUser.uid}/${Date.now()}-q-${sectionIndex}-opt-${optionIndex}.jpg`
      const snapshot = await uploadBytes(storageRef(storage, path), compressed, { contentType: 'image/jpeg' })
      const imageUrl = await getDownloadURL(snapshot.ref)
      updateTargetSection({ sectionId }, section => {
        const { options, optionMedia } = section.question
        const slot = { imageUrl, alt: optionMedia?.[optionIndex]?.alt || '' }
        return {
          ...section,
          question: {
            ...section.question,
            options: optionsThrough(options, optionIndex),
            optionMedia: withOptionMedia(optionMedia, options, optionIndex, slot),
          },
        }
      })
      showToast('Option image attached.')
    } catch (error) {
      showToast(`Upload failed: ${getErrorMessage(error)}`, true)
    }
  }
  function removeStandaloneOptionImage(sectionIndex, optionIndex) {
    updateSection(sectionIndex, section => {
      const existing = Array.isArray(section.question.optionMedia) ? section.question.optionMedia : []
      const next = [...existing]
      next[optionIndex] = null
      return { ...section, question: { ...section.question, optionMedia: next } }
    })
  }

  /* ------------ Create paper with AI ------------ */
  // Receives { blocks, assessment, form: aiPaperForm, mode } from
  // CreatePaperModal: blocks are studio-ready sections/parts from
  // aiPaperToSections. 'replace' swaps the whole paper; 'append' adds
  // after the existing questions (the empty starter section is dropped).
  function handleApplyAiPaper({ blocks: made, assessment, form: aiPaperForm, mode }) {
    const blocks = { ...made, sections: trueFalseSections(made.sections) }
    const partOffset = mode === 'append' ? parts.length : 0
    // Does the generated paper stand alone, or join work already here?
    const isWholePaper = mode === 'replace' || hasOnlyEmptyStarterSection(sections)
    const newParts = blocks.parts.map((p, i) => ({ ...p, order: partOffset + i }))
    // Compute the committed sections array explicitly so the auto-diagram pass
    // attaches images to the same blocks that land in state.
    const baseSections = mode === 'replace'
      ? (blocks.sections.length ? blocks.sections : [createStandaloneSection()])
      : (hasOnlyEmptyStarterSection(sections) ? blocks.sections : [...sections, ...blocks.sections])
    setSections(baseSections)
    if (mode === 'replace') {
      setParts(newParts)
    } else {
      setParts(prev => [...prev, ...newParts])
    }
    // Fill paper metadata the teacher hasn't set yet — including their school
    // name from the saved School Profile (falling back to the most recent
    // saved paper), so AI-created papers print with the school header without
    // re-typing it each time.
    // The modal's assessmentType picker shares the SAME canonical registry as
    // the builder's own dropdown (paperTaxonomy.js ASSESSMENT_TYPES), so the
    // value it emits is applied straight through — no translation table.
    // The modal now emits a canonical subject KEY ('numeracy',
    // 'integrated_science'); the studio form carries a display label, so map
    // it back to something human-readable for the header/exports. The grade
    // goes with it — the combined maths/science area prints as
    // "Pre-Mathematics and Science" at Nursery/Reception and "Mathematics and
    // Science" from Grade 1, and never as its `numeracy` slug.
    const aiSubjectLabel = aiPaperForm.subject
      ? kbSubjectLabel(aiPaperForm.subject, aiPaperForm.grade) : ''
    // Builder + modal now share one level value scheme (bare number for primary
    // grades, 'G8'…'G12' for the forms). Carry the modal's chosen value through
    // verbatim so a Form paper stays a Form and is never relabelled a Grade.
    const aiStudioGrade = String(aiPaperForm.grade || '')
    setForm(f => {
      const lastWithSchool = recentPapers.find(p => (p.schoolName || '').trim())
      const recentBranding = {
        schoolName: lastWithSchool?.schoolName || '',
      }
      const branding = brandingForAiPaper(f, schoolProfile, recentBranding)
      return {
        ...f,
        // Grade/subject were chosen explicitly in the modal — the paper
        // follows them (unlike the fields below, which only backfill).
        grade: aiStudioGrade || f.grade,
        subject: aiSubjectLabel || f.subject,
        framework: normalizeStudioFramework(aiPaperForm.framework || f.framework),
        // The term was chosen explicitly in the modal, so the paper follows it —
        // like grade/subject/type above, and UNLIKE the backfill-only fields
        // below. It used to read `f.term || aiPaperForm.term`, and the form's
        // term always has a value ('1' from makeDefaultForm), so the teacher's
        // choice was silently discarded: pick Term 2, get a Term 1 paper, with
        // "TERM 1" printed in its title. That is Bug 2's misreported term.
        term: String(aiPaperForm.term || f.term || ''),
        // The paper was planned and written for the time chosen in the modal, so
        // it prints that time. (form.duration always holds a value, so
        // `f.duration || …` never let it through.) Added to existing work, the
        // teacher's own duration stays.
        duration: (isWholePaper && Number(aiPaperForm.durationMinutes)) || f.duration,
        assessmentType: aiPaperForm.assessmentType || f.assessmentType,
        // Carry the generated paper's blueprint onto the studio form so the
        // analysis tools can verify against it and the save persists it.
        blueprint: aiPaperForm.blueprint || f.blueprint || null,
        coverInstructions: f.coverInstructions ||
          String(assessment?.header?.instructions || ''),
        // brandingForAiPaper already implements per-field form-wins, so all
        // its outputs apply — not just the school name.
        schoolName: branding.schoolName,
        schoolLogoUrl: branding.schoolLogoUrl,
        motto: branding.motto,
        address: branding.address,
        emisNumber: branding.emisNumber,
        footerText: branding.footerText,
      }
    })
    setCreatePaperOpen(false)
    closeSlide()
    changeView('builder')
    // The applied AI paper is the new undo baseline — not the empty starter.
    resetUndoBaseline()
    const flagged = blocks.warnings.length
    showToast(
      `AI paper ${mode === 'replace' ? 'created' : 'added'} — ` +
      `${blocks.questionCount} questions, ${blocks.totalMarks} marks.` +
      (flagged ? ` ${flagged} flagged for review.` : ' Review before saving.'),
    )
    // Close the diagram loop immediately. With "Draw diagrams automatically"
    // on (the default), generate every figure now; otherwise open the fixup
    // panel so the teacher attaches/generates them in one click rather than
    // discovering gaps at print time.
    if (countDiagramJobs(baseSections) > 0) {
      if (aiPaperForm?.autoDiagrams !== false) {
        runAutoDiagrams(baseSections)
      } else {
        setDiagramFixOpen(true)
      }
    }
  }

  // Attach a picture-bank / AI-generated figure to a diagram-flagged
  // question and clear its "Diagram needed" review note (un-flagging the
  // question entirely when that was the only note). `silent` suppresses the
  // per-attach toast during the automatic batch pass.
  // `target` is a diagram job (its section's id), not a position.
  function attachDiagramToSection(target, url, { silent = false } = {}) {
    if (!url) return
    updateTargetSection(target, section => {
      if (section.kind === 'passage') {
        const passage = section.passage || {}
        if (silent && (passage.imageUrl || passage.imageDiagram)) return section
        return {
          ...section,
          passage: {
            ...passage,
            imageUrl: url,
            imageAssetId: '',
            questions: (passage.questions || []).map(q => {
              if (!(q.reviewNotes || []).some(n => String(n).startsWith('Diagram needed:'))) return q
              const notes = q.reviewNotes.filter(n => !String(n).startsWith('Diagram needed:'))
              return { ...q, reviewNotes: notes, requiresReview: notes.length > 0 }
            }),
          },
        }
      }
      // The automatic pass never replaces a picture the teacher added meanwhile.
      if (!section.question || (silent && (section.question.imageUrl || section.question.imageDiagram))) return section
      const remainingNotes = (section.question.reviewNotes || [])
        .filter(n => !String(n).startsWith('Diagram needed:'))
      return {
        ...section,
        question: {
          ...section.question,
          imageUrl: url,
          imageAssetId: '',
          reviewNotes: remainingNotes,
          requiresReview: remainingNotes.length > 0,
        },
      }
    })
    if (!silent) showToast('Diagram attached.')
  }

  // Attach a generated figure to one option of a picture-based MCQ. Clears
  // the slot's pending brief and, once every option has its image, drops the
  // "Picture options needed" review note.
  function attachOptionDiagramToSection(target, optionIndex, url, { silent = false } = {}) {
    if (!url) return
    updateTargetSection(target, section => {
      if (!section.question) return section
      const existing = Array.isArray(section.question.optionMedia) ? section.question.optionMedia : []
      const next = existing.map(slot => (slot ? { ...slot } : slot))
      const slot = next[optionIndex] || { alt: '' }
      if (silent && (slot.imageUrl || slot.diagram)) return section
      next[optionIndex] = { ...slot, imageUrl: url, alt: slot.alt || '', diagramBrief: '' }
      const stillNeeds = next.some(s => s && s.diagramBrief && !s.imageUrl)
      const remainingNotes = (section.question.reviewNotes || [])
        .filter(n => !String(n).startsWith('Picture options needed'))
      return {
        ...section,
        question: {
          ...section.question,
          optionMedia: next,
          reviewNotes: stillNeeds ? section.question.reviewNotes : remainingNotes,
          requiresReview: stillNeeds ? section.question.requiresReview : remainingNotes.length > 0,
        },
      }
    })
  }

  // Generate every pending figure on a freshly created AI paper, in the
  // background, with a progress banner. Reused implementation lives in
  // utils/autoGenerateDiagrams. Whatever's left (cap/error) opens the panel.
  async function runAutoDiagrams(snapshot) {
    const total = Math.min(countDiagramJobs(snapshot), DIAGRAM_AUTO_CAP)
    if (total === 0) return
    setAutoDiagram({ running: true, done: 0, total })
    // The paper this pass was started from may not be on screen yet: it was set
    // in the same tick. Until a render replaces this array, nothing was deleted.
    const beforeRender = livePaperRef.current?.sections
    const result = await autoGenerateDiagrams(snapshot, {
      // Style selector, not a backend: 'recraft' = B&W line art rendered on
      // gpt-image-1 (the Recraft service itself was decommissioned).
      provider: 'recraft',
      cap: DIAGRAM_AUTO_CAP,
      attachStem: (target, url) => attachDiagramToSection(target, url, { silent: true }),
      attachOption: (target, oi, url) => attachOptionDiagramToSection(target, oi, url, { silent: true }),
      isWanted: (job) => {
        const now = livePaperRef.current?.sections || []
        if (now === beforeRender) return true
        const section = now[resolveSectionIndex(now, job)]
        if (section?.kind === 'passage') return !section.passage?.imageUrl && !section.passage?.imageDiagram
        const question = section?.question
        if (!question) return false
        if (job.kind === 'stem') return !question.imageUrl && !question.imageDiagram
        const slot = question.optionMedia?.[job.optionIndex]
        return !slot?.imageUrl && !slot?.diagram
      },
      onProgress: ({ done, total: t }) => setAutoDiagram({ running: true, done, total: t }),
    })
    setAutoDiagram({ running: false, done: result.done, total: result.total })
    if (result.error) {
      showToast(`Drew ${result.done}/${result.total} diagrams — ${result.error}`, true)
    } else if (result.done > 0) {
      showToast(`Added ${result.done} diagram${result.done === 1 ? '' : 's'} to the paper.`)
    }
    if (result.remaining > 0) setDiagramFixOpen(true)
    window.setTimeout(() => setAutoDiagram(null), 4000)
  }


  /* ------------ AI generation ------------ */
  async function handleGenerateQuestions(topicOverride) {
    // Zed AI questions are for Pro and Max teachers (2026-12-21).
    if (!requirePaidTeacherAi({ userProfile, isAdmin, tool: 'assessment' })) return
    // Multi-topic: the picker collects an array of topics + sub-topics. Join
    // them for the generator (which grounds on the joined string + spreads the
    // questions across every listed topic), mirroring the full-paper modal.
    const topicsList = Array.isArray(aiForm.topics) ? aiForm.topics.filter(Boolean) : []
    const subtopicsList = Array.isArray(aiForm.subtopics) ? aiForm.subtopics.filter(Boolean) : []
    const topic = (topicOverride
      ? String(topicOverride)
      : (topicsList.join('; ') || aiForm.topic || form.topic || '')).trim().slice(0, 240)
    if (!topic) {
      showToast('Add at least one topic so Zed can generate questions.', true)
      return
    }
    // A readable title falls back to the first topic rather than the whole
    // '; '-joined list, which would run long across several topics.
    const titleTopic = topicsList[0] || topic
    await runGenerateQuestions(async () => {
      try {
        const { questions: generated, warning: kbWarning } = await generateAIQuizQuestions({
          subject: form.subject,
          grade: form.grade,
          topic,
          subtopic: subtopicsList.join('; ').slice(0, 300),
          count: aiForm.count,
          type: aiForm.type,
          framework: normalizeStudioFramework(form.framework),
        })
        const { usable, dropped } = partitionUsableQuestions(generated)
        if (!usable.length) {
          showToast('Zed could not generate questions. Try again.', true)
          return
        }
        // Nothing touches the paper yet — the batch lands in the review panel
        // (AiReviewPanel inside AiSlide) for an accept/discard pass, with the
        // dropped-as-incomplete count reported instead of silently swallowed.
        setAiReview({
          questions: usable,
          droppedCount: dropped.length,
          askedCount: Number(aiForm.count) || 0,
          titleTopic,
          kbWarning: kbWarning || '',
        })
      } catch (error) {
        // Map daily-cap / timeout / offline to calm copy instead of a raw
        // callable string ("resource-exhausted", "internal", …).
        showToast(friendlyMessage(error, 'AI generation failed. Please try again.'), true)
      }
    })
  }

  // "Add N questions" from the review panel — the only path that inserts the
  // quick-generated questions into the paper.
  function handleConfirmAiReview(acceptedQuestions) {
    if (!aiReview) return
    const list = Array.isArray(acceptedQuestions) ? acceptedQuestions : []
    if (!list.length) { setAiReview(null); return }
    const nextSections = list.map(q => buildStandaloneSection({
      ...q,
      options: q.options?.length ? q.options : ['', '', '', ''],
    }))
    insertSectionsAfter(null, nextSections)
    if (!form.title.trim()) setF('title', `${paperGradeLabel(form.grade)} ${form.subject} - ${aiReview.titleTopic}`)
    const dropped = aiReview.droppedCount
    showToast(dropped
      ? `Added ${nextSections.length} question${nextSections.length === 1 ? '' : 's'} — ${dropped} incomplete ${dropped === 1 ? 'was' : 'were'} dropped.`
      : `Added ${nextSections.length} AI-generated question${nextSections.length === 1 ? '' : 's'}. Review before saving.`)
    if (aiReview.kbWarning) {
      const warning = aiReview.kbWarning
      setTimeout(() => showToast(warning), 1500)
    }
    setAiReview(null)
    closeSlide()
    if (view !== 'builder') changeView('builder')
  }

  /* ------------ AI diagram generation ------------ */
  // The generated PNG lives in Firebase Storage; we attach it as the
  // imageUrl of a fresh "structured" question whose text is the prompt
  // itself, so teachers can immediately edit the question wording.
  // `style` is one of the legacy wire values 'recraft' | 'openai' | 'kie' —
  // pure style selectors (line art / photoreal / colour illustration); every
  // one of them renders on gpt-image-1 since Recraft and Kie were
  // decommissioned.
  async function handleGenerateDiagram(prompt, style = 'recraft') {
    const clean = String(prompt || '').trim()
    if (!clean) {
      showToast('Describe the diagram you want to generate.', true)
      return
    }
    setGeneratingDiagram(true)
    try {
      const { url } = await generateDiagram({ prompt: clean, provider: style })
      const newSection = buildStandaloneSection({
        type: 'diagram',
        detectedType: 'diagram',
        text: clean,
        imageUrl: url,
        // The generation prompt is a ready description of the figure — seed
        // the alt text with it so the image isn't shipped without one.
        imageAlt: clean.slice(0, 300),
        marks: 5,
        options: [],
        correctAnswer: '',
        wordBank: [],
      })
      insertSectionAfter(null, newSection)
      showToast('Diagram generated. Edit the question text or word bank to label it.')
      closeSlide()
      if (view !== 'builder') changeView('builder')
    } catch (error) {
      const raw = error?.message || ''
      // Every style renders on gpt-image-1, so a key/config failure means
      // image generation is down for ALL styles — never advise switching
      // styles (the old copy said "Switch to Line art", which fails the
      // same way and just wastes the teacher's time).
      const isKeyConfigIssue =
        /OPENAI_API_KEY|KIE_API_KEY|openai|photoreal|colour illustration|kie/i.test(raw)
        && /(invalid|not configured|not available|unavailable|rotate)/i.test(raw)
      const message = isKeyConfigIssue
        ? 'Image generation is temporarily unavailable — please try again shortly.'
        : (raw || 'Diagram generation failed.')
      showToast(message, true)
    } finally {
      setGeneratingDiagram(false)
    }
  }

  /* ------------ Diagram Scanner (Clean Diagram Camera) ------------ */
  // Upload a cleaned diagram blob from the scanner to Storage and return its URL.
  async function uploadCleanedDiagram(blob) {
    const contentType = blob?.type || 'image/png'
    const ext = contentType.includes('png') ? 'png' : 'jpg'
    const path = `assessment-images/${currentUser.uid}/${Date.now()}-diagram.${ext}`
    const snapshot = await uploadBytes(storageRef(storage, path), blob, { contentType })
    return getDownloadURL(snapshot.ref)
  }

  // "Create new question" from the scanner: a fresh diagram question seeded with
  // the cleaned figure (mirrors handleGenerateDiagram's section shape).
  async function handleScannerCreateQuestion({ blob, alt }) {
    if (!blob) { showToast('Clean a diagram first.', true); return }
    try {
      const imageUrl = await uploadCleanedDiagram(blob)
      const newSection = buildStandaloneSection({
        type: 'diagram',
        detectedType: 'diagram',
        text: '',
        imageUrl,
        imageAlt: String(alt || '').slice(0, 300),
        marks: 5,
        options: [],
        correctAnswer: '',
        requiresReview: true,
      })
      insertSectionAfter(null, newSection)
      setDiagramScannerOpen(false)
      showToast('Diagram added as a new question. Add the question wording.')
      if (view !== 'builder') changeView('builder')
    } catch (error) {
      showToast(`Could not add the diagram: ${getErrorMessage(error)}`, true)
    }
  }

  // "Save to diagram bank": stage the cleaned figure into the shared picture bank
  // so it can be reused on future papers.
  async function handleScannerSaveToBank({ blob, alt, name }) {
    if (!blob) { showToast('Clean a diagram first.', true); return }
    try {
      const fileName = `${(name || alt || 'diagram').slice(0, 60).replace(/[^\w-]+/g, '-') || 'diagram'}.png`
      const file = new File([blob], fileName, { type: blob.type || 'image/png' })
      await uploadBankPicture(file, {
        name: String(name || alt || 'Scanned diagram').slice(0, 120),
        keywords: String(alt || '').slice(0, 200),
        subject: studioSubjectToKey(form.subject) || PICTURE_BANK_SUBJECTS_GENERIC,
        gradeBand: '',
        uid: currentUser.uid,
      })
      showToast('Diagram saved to the picture bank.')
    } catch (error) {
      showToast(`Could not save to the bank: ${getErrorMessage(error)}`, true)
    }
  }

  /* ------------ document import ------------ */
  function handleImportDocument(fileOrFiles, importOptions = {}) {
    const files = Array.isArray(fileOrFiles) ? fileOrFiles.filter(Boolean) : (fileOrFiles ? [fileOrFiles] : [])
    if (!files.length) return
    const hasExistingWork = !hasOnlyEmptyStarterSection(sections)
    if (hasExistingWork) {
      setPendingImportDoc({ files, importOptions })
      return
    }
    runImportDocument(files, importOptions)
  }

  async function runImportDocument(files, importOptions = {}) {
    const file = files.length > 1
      ? { name: `${files[0].name} (+${files.length - 1} more)` }
      : files[0]
    const hasExistingWork = !hasOnlyEmptyStarterSection(sections)
    setImportingDocument(true)
    try {
      const imported = await importQuizDocument(files, importOptions)
      // Guard before any state mutation: a zero-extraction result must never
      // wipe the current paper or reset the undo baseline.
      if (!importHasQuestions(imported)) {
        showToast('No questions extracted. Try a different file.', true)
        return false
      }
      setImportedAssets(assetsById(imported.imageAssets))
      setForm(current => ({
        ...current,
        title: current.title.trim() && hasExistingWork ? current.title : imported.quiz.title,
        // Topic is intentionally left untouched on import — imported papers
        // span many CBC topics; the teacher should keep their own value or
        // leave the field blank rather than have the title stamped in.
        grade: imported.quiz.grade || current.grade,
        subject: imported.quiz.subject || current.subject,
        mode: 'imported_document',
        importStatus: imported.importStatus,
        sourceFileName: imported.quiz.sourceFileName,
        sourceContentType: imported.quiz.sourceContentType,
        importWarnings: imported.warnings,
      }))
      setSections(imported.sections?.length
        ? trueFalseSections(imported.sections)
        : imported.questions.map(q => buildStandaloneSection(q)))
      setParts(Array.isArray(imported.parts) ? imported.parts : [])
      // The imported paper is the new undo baseline — not the empty starter.
      resetUndoBaseline()
      setImportSummary({
        ...imported.summary,
        fileName: file.name,
        importStatus: imported.importStatus,
        smartApplied: imported.smartApplied,
        warnings: imported.warnings,
      })
      const importedCount = (imported.sections?.length || imported.questions?.length || 0)
      const smartTag = imported.smartApplied ? '✨ Smart-imported ' : 'Imported '
      showToast(`${smartTag}${importedCount} question${importedCount === 1 ? '' : 's'}. Review before saving.`)
      changeView('builder')
      closeSlide()
      // Photo/scanned imports open the page-by-page review screen over the
      // builder so figures and answers are checked before editing. Document
      // imports (which have a text layer) go straight to the builder.
      if (imported.scanned) {
        revokeReviewPageImages()
        setReviewPageImages(imported.pageImageUrls || {})
        setReviewingImport(true)
      }
      return true
    } catch (error) {
      console.error(error)
      showToast(`Import failed: ${getErrorMessage(error)}`, true)
      return false
    } finally {
      setImportingDocument(false)
    }
  }

  /* ------------ validation + save ------------ */
  // Every blocking issue is gathered up-front by `collectQuizIssues`
  // (see validationResult / paperHealth above) and shown together in the
  // paper-health gate, so the teacher fixes them in one pass instead
  // of the old "Save → toast → fix → Save → toast → fix" loop.

  // Uploads in-memory imported image blobs (produced by documentQuizImporter)
  // to Firebase Storage and returns a Map<assetId, downloadUrl>. The kindSlug
  // (e.g. "question", "passage", "option") is interpolated into the filename
  // so we can distinguish where each upload originated when auditing Storage.
  async function uploadImportedAssets(assetIds, kindSlug, paper) {
    const uploadedById = new Map()
    if (!assetIds.length) return uploadedById
    if (!currentUser?.uid) throw new Error('Please sign in before saving imported quiz images.')

    const uploadedRefs = []
    try {
      for (const assetId of assetIds) {
        const asset = paper.importedAssets[assetId]
        if (!asset?.blob) {
          throw new Error('An imported image is no longer available. Please re-import the document.')
        }
        const sourceFile = new File([asset.blob], asset.fileName || `${assetId}.jpg`, {
          type: asset.contentType || 'image/jpeg',
        })
        const uploadBlob = await compressImage(sourceFile)
        const fileName = `${Date.now()}-${kindSlug}-${safeStorageName(assetId)}.jpg`
        const path = `assessment-images/${currentUser.uid}/imports/${fileName}`
        const ref = storageRef(storage, path)
        const snapshot = await uploadBytes(ref, uploadBlob, {
          contentType: 'image/jpeg',
          customMetadata: {
            sourceFileName: paper.form.sourceFileName || '',
            sourcePath: asset.sourcePath || '',
          },
        })
        uploadedRefs.push(snapshot.ref)
        uploadedById.set(assetId, await getDownloadURL(snapshot.ref))
      }
    } catch (error) {
      const { deleteObject } = await import('firebase/storage')
      await Promise.all(uploadedRefs.map(ref =>
        deleteObject(ref).catch(cleanupError => console.warn('Orphaned upload cleanup failed:', cleanupError))
      ))
      throw error
    }

    return uploadedById
  }

  // Phase 3 extends this beyond question.imageAssetId to also walk each
  // question's optionMedia[] so per-option imports survive the save.
  async function uploadImportedQuestionImages(questionsToSave, paper) {
    const assetIds = new Set()
    questionsToSave.forEach(q => {
      if (q.imageAssetId) assetIds.add(q.imageAssetId)
      if (Array.isArray(q.optionMedia)) {
        q.optionMedia.forEach(slot => {
          if (slot && typeof slot === 'object' && slot.imageAssetId) {
            assetIds.add(slot.imageAssetId)
          }
        })
      }
      // Stacked extra figures from a multi-figure scanned question.
      if (Array.isArray(q.images)) {
        q.images.forEach(img => {
          if (img && typeof img === 'object' && img.imageAssetId) {
            assetIds.add(img.imageAssetId)
          }
        })
      }
    })
    const uploadedById = await uploadImportedAssets(Array.from(assetIds), 'question', paper)
    if (!uploadedById.size) return { questions: questionsToSave, uploadedById }
    const questions = questionsToSave.map(q => {
      const next = { ...q }
      const stemUrl = uploadedById.get(q.imageAssetId)
      if (stemUrl) {
        next.imageUrl = stemUrl
        next.imageAssetId = ''
      }
      if (Array.isArray(q.optionMedia)) {
        next.optionMedia = q.optionMedia.map(slot => {
          if (!slot || typeof slot !== 'object') return slot
          const url = slot.imageAssetId ? uploadedById.get(slot.imageAssetId) : null
          if (!url) return slot
          const { imageAssetId: _unused, ...rest } = slot
          return { ...rest, imageUrl: url }
        })
      }
      if (Array.isArray(q.images)) {
        next.images = q.images.map(img => {
          if (!img || typeof img !== 'object') return img
          const url = img.imageAssetId ? uploadedById.get(img.imageAssetId) : null
          // Replace the transient object URL with the uploaded one and drop the
          // asset id; keep already-uploaded entries (no imageAssetId) as-is.
          const { imageAssetId: _unused, ...rest } = img
          return url ? { ...rest, url } : rest
        })
      }
      return next
    })
    // Surface the asset→URL map so the caller can write the same Storage URLs
    // back into the live `sections` state before the transient blobs are
    // revoked (otherwise on-screen imported figures break after save).
    return { questions, uploadedById }
  }

  // Same shape as uploadImportedQuestionImages, but for the parallel
  // passages[] list. Without this, a passage diagram extracted by the
  // importer would persist as a dead blob: URL after save.
  async function uploadImportedPassageImages(passagesToSave, paper) {
    const assetIds = Array.from(new Set(passagesToSave.map(p => p.imageAssetId).filter(Boolean)))
    const uploadedById = await uploadImportedAssets(assetIds, 'passage', paper)
    if (!uploadedById.size) return { passages: passagesToSave, uploadedById }
    const passages = passagesToSave.map(p => {
      const uploadedUrl = uploadedById.get(p.imageAssetId)
      if (!uploadedUrl) return p
      return { ...p, imageUrl: uploadedUrl, imageAssetId: '' }
    })
    return { passages, uploadedById }
  }

  // Put what a save stored back on the screen: the question ids, so the next
  // save UPDATES those questions instead of creating them again, and the
  // Storage address of each imported figure, before its temporary one is
  // revoked. The result is recorded as a fold, not an edit.
  function applySaveResults() {
    setSections(current => {
      const next = applyUploadedImageUrls(
        restoreSavedIds(current, savedRef.current), savedRef.current.uploadedById,
      )
      if (next !== current) saveFoldsRef.current.set(next, current)
      return next
    })
  }

  // The paper as it stands now, for a save to work from. Read from refs, never
  // from the render a save was started in: a caller that waited for another
  // save would otherwise write the older paper, without the ids that save
  // assigned, and file every question a second time.
  function capturePaper() {
    return {
      ...livePaperRef.current,
      importedAssets: importedAssetsRef.current,
      session: savedRef.current,
    }
  }

  // Persist the current paper to the teacher's durable library (create or
  // update). Shared by the explicit Save button and the auto-save-on-download
  // path. Does NOT gate on validation, toast, or navigate — callers decide.
  // Returns the assessment id. Uses editId (edit route) or the in-session
  // createdIdRef so repeated saves update one doc instead of duplicating.
  async function persistAssessment(paper = capturePaper()) {
    const { form, sections, parts, session } = paper
    // False once "New paper" has started another paper in this same studio.
    const isOpenPaper = () => savedRef.current === session
    // Resurrection guard: if this paper was deleted (from the library list, in
    // this tab or another), never write it back. Returns the id without touching
    // Firestore so callers that await this resolve cleanly. Checked here — the
    // single choke-point every save path (autosave, explicit, on-download) funnels
    // through — so no code path can slip a write past it.
    const existingId = editId || session.createdId
    if (existingId && ((isOpenPaper() && deletedRef.current) || isAssessmentDeleted(existingId))) {
      if (isOpenPaper()) deletedRef.current = true
      return existingId
    }
    const sectionsForSave = restoreSavedIds(
      applyUploadedImageUrls(sections, session.uploadedById), session,
    )
    // Every stored question that is no longer in the paper, however it left.
    const removedIds = pendingDeletionsAfterRestore([...session.storedIds], [], sectionsForSave)
    const serialized = serializeQuizSections(sectionsForSave, parts)
    const { questions: questionsForSave, uploadedById: questionUploads } =
      await uploadImportedQuestionImages(serialized.questions, paper)
    questionUploads.forEach((url, assetId) => session.uploadedById.set(assetId, url))
    const { passages: passagesForSave, uploadedById: passageUploads } =
      await uploadImportedPassageImages(serialized.passages, paper)
    passageUploads.forEach((url, assetId) => session.uploadedById.set(assetId, url))
    // Defensive: catch any blob: URL that slipped through the upload pass
    // before it can land in Firestore and break for every learner.
    assertNoBlobImageUrls(questionsForSave, passagesForSave)
    const totalMarksForSave = questionsForSave.reduce((sum, q) => sum + (q.marks || 1), 0)
    const library = classifyForLibrary({
      libraryType: LIBRARY_TYPES.ASSESSMENTS,
      // The curriculum decides the folder: a 2013 paper files under OBC.
      ...assessmentLibraryGrade(form.grade, form.framework),
      term: form.term,
      subject: STUDIO_TO_LIBRARY_SUBJECT[form.subject] || form.subject,
      assessmentType: STUDIO_TO_LIBRARY_ASSESSMENT_TYPE[form.assessmentType] || form.assessmentType,
    })
    const finalTitle = form.title.trim() || buildTitleFromForm(form)
    // Shared payload for both create and update so an edited paper round-trips
    // every field the builder sets — cover toggles, page breaks, MCQ layout
    // and import metadata included.
    const assessmentPayload = {
      title: finalTitle,
      // Where the title came from, recorded so a later migration never has to
      // guess whether a name is ours to rewrite. 'auto' = generated from this
      // paper's own fields and safe to regenerate; 'manual' = a human named it.
      titleSource: form.title.trim() ? 'manual' : 'auto',
      subject: form.subject,
      grade: form.grade,
      term: form.term,
      year: form.year,
      duration: form.duration,
      topic: form.topic,
      assessmentType: form.assessmentType,
      framework: normalizeStudioFramework(form.framework),
      schoolName: form.schoolName,
      schoolLogoUrl: form.schoolLogoUrl || '',
      motto: form.motto || '',
      address: form.address || '',
      emisNumber: form.emisNumber || '',
      footerText: form.footerText || '',
      className: form.className,
      paperName: form.paperName,
      assessmentDate: form.assessmentDate,
      coverInstructions: form.coverInstructions,
      showNameField: form.showNameField,
      showDateField: form.showDateField,
      showMarksField: form.showMarksField,
      showClassField: form.showClassField,
      mcqOptionLayout: form.mcqOptionLayout,
      mcqAnswerChoiceCount: form.mcqAnswerChoiceCount,
      // §3/§4/§9. Saved beside the legacy field rather than replacing it, so a
      // paper written by this build still opens in a cached older bundle.
      answerChoiceCount: form.mcqAnswerChoiceCount ?? null,
      allowPerQuestionChoiceCount: Boolean(form.allowPerQuestionChoiceCount),
      showQuestionMarks: form.showQuestionMarks !== false,
      gradeNumberStyle: form.gradeNumberStyle || 'numeral',
      nameFieldStyle: form.nameFieldStyle || 'name',
      nameFieldLabel: form.nameFieldLabel || '',
      layout: {
        pageSize: form.pageSize || 'a4',
        orientation: form.orientation || 'portrait',
        margins: form.margins || 'normal',
        bodyFont: form.bodyFont || 'auto',
        bodySize: form.bodySize || 'auto',
      },
      optionLetterCase: form.optionLetterCase || 'auto',
      // The header design and its settings, as one small map beside `layout`.
      headerStyle: headerStyleFromForm(form),
      // Header band or cover page, and which cover — beside `headerStyle`.
      firstPage: firstPageFromForm(form),
      ungroupedOrder: form.ungroupedOrder ?? 0,
      endOfPaperText: form.endOfPaperText,
      footerCode: resolveFooterCode(form, buildFooterCode(form)),
      footerCodeSource: footerCodeSource(form),
      passages: passagesForSave,
      pagebreaks: serialized.pagebreaks,
      parts: serialized.parts,
      passageCount: passagesForSave.length,
      totalMarks: totalMarksForSave,
      questionCount: questionsForSave.length,
      // Phase 10: see CreateQuizV2 comment — fresh count, persisted so the
      // badge/chip/banner stay honest as flagged questions get fixed.
      reviewCount: form.mode === 'imported_document'
        ? questionsForSave.filter(q => q.requiresReview).length
        : 0,
      mode: form.mode,
      importStatus: form.mode === 'imported_document'
        ? (questionsForSave.some(q => q.requiresReview) ? 'needs_review' : (form.importStatus || 'success'))
        : form.importStatus,
      sourceFileName: form.sourceFileName,
      sourceContentType: form.sourceContentType,
      importWarnings: form.importWarnings,
      // The blueprint the paper was generated against — saved so reopening the
      // paper can still verify it against what it set out to be, and so a later
      // single-question regeneration knows which slot it must refill.
      ...(form.blueprint ? { blueprint: form.blueprint } : {}),
      library,
    }

    const targetId = editId || session.createdId
    let idMap
    if (targetId) {
      noteSaveStarted(currentUser.uid, targetId)
      // Updates and adds the questions on the screen, and deletes the stored
      // ones that left it.
      idMap = await updateAssessmentWithQuestions(
        targetId,
        { ...assessmentPayload, updatedBy: currentUser.uid },
        questionsForSave,
        removedIds,
      )
      recordSave(session, { questions: questionsForSave, idMap, deleted: removedIds })
    } else {
      const newAssessmentId = await createAssessment({ ...assessmentPayload, createdBy: currentUser.uid })
      // Claim the id BEFORE anything that can throw. The parent doc now exists,
      // so from here on every save of this paper must be an UPDATE to it.
      // saveAssessmentQuestions below rejects on a Zod failure
      // (questionWritePayload.js) or a validQuestionFields() rules rejection;
      // when it did, this assignment was skipped, the ref stayed null, and the
      // 2s debounced autosave minted a brand-new orphan paper on the very next
      // keystroke — repeatedly. Entry is single-flight (saves are chained in
      // runLibraryPersist), so these plain writes aren't actually racy.
      // eslint-disable-next-line require-atomic-updates
      session.createdId = newAssessmentId
      if (isOpenPaper()) createdIdRef.current = newAssessmentId
      idMap = await saveAssessmentQuestions(newAssessmentId, questionsForSave)
      recordSave(session, { questions: questionsForSave, idMap })
      // The freshly-created paper now owns its questions; clear the
      // new-paper draft so it doesn't resurrect on the next visit — unless
      // another new paper has since been started and drafted over it.
      if (isOpenPaper() || isPaperUntouchedRef.current) {
        clearAssessmentDraft(currentUser.uid)
        clearAssessmentDraftRemote(currentUser.uid)
      }
    }
    if (!isOpenPaper()) {
      clearPaperCopy(currentUser.uid, session.createdId || targetId)
      return session.createdId || targetId
    }
    // Every question is stored: the paper can be opened from its own address.
    adoptAddress(session.createdId)

    // Without this the next autosave would create every new question again —
    // the "30 → 90" duplication — and every on-screen imported figure would
    // break when its temporary address is revoked below.
    applySaveResults()
    // Only the figures this save had: a document imported while it ran keeps its own.
    // Not while the import is being checked: "Keep original image" may still put
    // back a scan this save did not hold. The next save after that lets them go.
    if (!reviewingImportRef.current) {
      setImportedAssets(current => (current === paper.importedAssets ? {} : current))
    }
    // A successful save (autosave or explicit) ends any autosave-failure run.
    autosaveFailStreakRef.current = 0
    setAutosaveFailed(false)
    // Saved means the paper on the screen is the paper that was saved. Anything
    // typed while the save ran is still unsaved, and gets its own save.
    const live = livePaperRef.current
    if (live.form === form && live.parts === parts
      && isSaveFold(live.sections, sections, saveFoldsRef.current)) {
      setDirty(false)
      setLibraryDirty(false)
      setSavedToLibrary(true)
      unsavedRef.current = false
      clearPaperCopy(currentUser.uid, targetId || session.createdId)
    } else {
      setSaveRound(round => round + 1)
    }
    return targetId || session.createdId
  }

  // Single-flight wrapper around persistAssessment, shared by the library
  // autosave, the explicit Save, and the auto-save-on-download. Coalesces
  // concurrent calls onto one in-flight write so a brand-new paper can never be
  // created twice (e.g. an autosave firing the instant the teacher hits Save).
  function runLibraryPersist() {
    return persistInFlightRef.current || startPersist(() => persistAssessment())
  }

  const runLibraryPersistRef = useRef(null)
  runLibraryPersistRef.current = runLibraryPersist

  // The same, but for a caller that needs the LATEST paper stored: it waits for
  // a running save, then saves again. With `paper` it saves that captured paper
  // even if the studio has moved on to another one.
  function saveLatest(paper) {
    const running = persistInFlightRef.current
    if (!running) return startPersist(() => persistAssessment(paper))
    return startPersist(() => running.catch(() => {}).then(() => persistAssessment(paper)))
  }

  function startPersist(work) {
    const p = work().finally(() => {
      if (persistInFlightRef.current === p) persistInFlightRef.current = null
    })
    persistInFlightRef.current = p
    return p
  }

  /* ------------ leaving a paper ------------ */
  // Would going somewhere else now lose an edit? Same test as the autosave: a
  // paper with no written question is not filed. With autosave off nothing is
  // filed without Save, so any edit counts and the teacher is asked.
  const unsavedRef = useRef(false)
  unsavedRef.current = libraryDirty && !paperIsUntouched && !editLoading && !editError
    && Boolean(currentUser?.uid)
    && !(deletedRef.current || isAssessmentDeleted(editId || createdIdRef.current))
    && (!autosaveEnabled || authoredQuestionCount > 0)

  // Every way out that this page owns goes through here: save first, or ask.
  async function leaveTo(path) {
    const go = () => navigate(path)
    if (!unsavedRef.current) { go(); return }
    if (!autosaveEnabled) { setLeaveConfirm({ run: go }); return }
    keepOnDeviceRef.current()
    showToast('Saving your changes…')
    const outcome = await settleWithin(saveLatest(), LEAVE_SAVE_WAIT_MS)
    if (outcome === 'failed') setLeaveConfirm({ run: go, failed: true })
    else go()
  }

  // Starting another paper inside this studio: the open one is captured and
  // saved behind the new one, which takes the screen at once.
  function replaceOpenPaper(start) {
    if (!unsavedRef.current) { start(); return }
    if (!autosaveEnabled) { setLeaveConfirm({ run: start }); return }
    if (editId || createdIdRef.current) keepOnDeviceRef.current()
    saveLatest(capturePaper()).catch(error => {
      console.error('Saving the previous paper failed', error)
      showToast(`Your last paper was not saved: ${getErrorMessage(error)}`, true)
    })
    start()
  }

  // The teacher chose to leave without saving: nothing may ask, or save, again.
  function giveUpChanges() {
    unsavedRef.current = false
    clearPaperCopy(currentUser?.uid, editId || createdIdRef.current)
    setDirty(false)
    setLibraryDirty(false)
  }

  // The ways out this page does not own: the sidebar, the phone dock, the
  // browser's Back. With autosave on, whatever is unsaved is saved as the
  // studio closes; with it off, the website's menus ask first.
  const leaveRef = useRef(null)
  leaveRef.current = {
    flush: () => {
      if (!unsavedRef.current || !autosaveEnabled) return
      keepOnDeviceRef.current()
      saveLatest().catch(() => {})
    },
    mayLeave: () => autosaveEnabled || !unsavedRef.current
      || window.confirm('This paper has changes that are not saved. Leave without saving?'),
  }
  useEffect(() => setActiveShellNavGuard(() => leaveRef.current.mayLeave()), [])
  useEffect(() => () => leaveRef.current.flush(), [])

  // The actual save — persist to the library, confirm, and leave. Gated by the
  // health check below; also called by the health gate's "Save to library"
  // button once the paper is clear of blockers.
  async function persistAndExit() {
    setHealthOpen(false)
    setSaving(true)
    try {
      const wasUpdate = Boolean(editId || createdIdRef.current)
      // Waits for a running autosave (it captured slightly older content), then
      // saves the current paper — never the autosave's snapshot of it.
      await saveLatest()
      const { sections, parts, form } = livePaperRef.current
      const savedId = editId || createdIdRef.current
      // Central Question Bank — capture this paper's questions in the
      // background (no Share button). On the explicit save only, not the
      // library autosave, so we don't re-capture on every keystroke. Best-effort
      // and fire-and-forget; capture must never block or fail the save.
      try {
        const saved = serializeQuizSections(sections, parts)
        captureQuestionsToBank(
          currentUser.uid,
          withSharedParts(sanitizePaperStems(saved.questions).questions, saved.passages),
          { subject: form.subject, grade: form.grade, topic: form.topic },
          'assessment_studio',
          {
            sourceRef: (q) => (q._id && savedId ? `assessments/${savedId}/questions/${q._id}` : ''),
          },
        )
      } catch { /* capture is best-effort */ }
      // Warm the common export (paper Word) in the background so the teacher's
      // first download after saving is already cached ("Preparing paper" only
      // shows once). Fire-and-forget — never blocks or fails the save.
      try { prewarmExports(editId || createdIdRef.current) } catch { /* best-effort */ }
      showToast(wasUpdate ? 'Changes saved.' : 'Saved to your library!')
      setTimeout(() => navigate(cfg.routeBase), 900)
    } catch (error) {
      console.error(error)
      showToast(`Failed to save: ${getErrorMessage(error)}`, true)
      setSaving(false)
    }
  }

  async function handleSave() {
    // Open the paper-health gate when anything blocks a clean save, so the
    // teacher sees — and fixes — every issue (plus advisories + the AI check)
    // in one pass instead of bailing on the first error with a toast. A clean
    // paper saves straight away — no nagging modal on the happy path.
    if (!paperHealth.ready) {
      setHealthOpen(true)
      return
    }
    await persistAndExit()
  }

  // Seed the builder from a ready-made template (paperTemplates.js). Replaces
  // the blank canvas; if the teacher already has work, the template is appended
  // after it (mirrors how an AI paper is added in "append" mode).
  function handleApplyTemplate(template) {
    const { sections: tplSections, parts: tplParts, formPatch } = instantiateTemplate(template)
    const empty = hasOnlyEmptyStarterSection(sections)
    const partOffset = empty ? 0 : parts.length
    const orderedParts = tplParts.map((p, i) => ({ ...p, order: partOffset + i }))
    const safeSections = tplSections.length ? tplSections : [createStandaloneSection()]
    setSections(empty ? safeSections : [...sections, ...tplSections])
    setParts(empty ? orderedParts : [...parts, ...orderedParts])
    // Apply the template's suggested duration when it's seeding a fresh paper
    // (replace mode) — the template defines the paper, so its duration should
    // win. When appending to existing work, keep the teacher's own duration.
    // (form.duration always defaults to 60, so the old `form.duration ||
    // formPatch.duration` fallback could never actually apply a template's
    // duration — the template's "90 min"/"30 min" shown on the card was silently
    // dropped and every templated paper stayed at 60.)
    if (formPatch.duration && empty) setF('duration', Number(formPatch.duration))
    setTemplateOpen(false)
    closeSlide()
    changeView('builder')
    // The applied template is the new undo baseline — not the empty starter.
    resetUndoBaseline()
    showToast(`“${template.name}” added — fill in the questions, then save.`)
  }

  /* ------------ export (Word / Print) ------------ */
  // html2canvas-based PDF export stays removed — it mangled the paper layout
  // too often. Print / Save-as-PDF goes through printAssessmentAsPdf (the
  // same buildPaperLayout print window the library list uses), so the printed
  // paper matches the studio preview and the marking key prints with answers.
  async function handleExport(kind, mode = 'paper') {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'assessment' })) return
    // An unfinished paper must not reach Word, PDF, Print or the answer sheet —
    // a blank question prints as a blank numbered line with empty options, and
    // a teacher only discovers it after running off 40 copies. The message
    // names the offending question numbers; the health panel lists everything.
    // The route decides which gate applies. `print` and `pdf` render through
    // the browser, so they answer to the measured layout as well; `docx` does
    // not, because Word paginates with its own engine and a Chromium-measured
    // layout says nothing about it.
    const routeGate = (kind === 'print' || kind === 'pdf') ? printGate : wordGate
    if (routeGate.blocked) {
      showToast(routeGate.message, true)
      if (routeGate.reason !== 'empty' && routeGate.reason !== 'layout-checking') setHealthOpen(true)
      return
    }
    // For Print: open the window NOW, synchronously in the click handler —
    // browsers block window.open() once we've awaited the autosave below.
    // (Mirrors AssessmentList's pre-opened-window pattern.)
    // A PDF the server cannot draw as the teacher made it (a diagram, a table,
    // sub-questions, a cover page, a square root…) opens the print window too:
    // that is the renderer that draws the whole paper.
    // Offline there is no server to ask, so the browser does the work.
    const offline = isOffline()
    const serverFile = !offline && (kind === 'docx' || kind === 'pdf')
      ? assessServerExportSupport(assessmentDoc, serializedPreview.questions, {
        format: kind, mode: mode === 'scheme' ? 'scheme' : 'paper',
      }).supported
      : false
    const printsInBrowser = kind === 'print' || (kind === 'pdf' && mode === 'paper' && !serverFile)
    let printWin = null
    if (printsInBrowser && mode !== 'answersheet' && !printSavesPdf()) {
      printWin = openPrintWindow()
      if (!printWin) {
        showToast('Your browser blocked the print window. Please allow pop-ups for this site and try again.', true)
        return
      }
    }
    // The Android app cannot print: the same paper is made into a PDF and saved.
    const saveAsPdf = async () => {
      showToast('Making the PDF. This can take a minute.', false, 60000)
      let lost = 0
      await printAssessmentAsPdf(assessmentDoc, serializedPreview.questions, {
        mode: mode === 'scheme' ? 'scheme' : 'paper',
        attribution: isFreePlanTeacher({ userProfile, isAdmin }),
        filename: buildAssessmentName({
          title: assessmentDoc.title,
          grade: assessmentDoc.grade,
          subject: assessmentDoc.subject,
          variant: mode === 'scheme' ? 'Marking Key' : undefined,
          ext: 'pdf',
        }),
        onImageFailures: (n) => { lost = n },
      })
      if (lost) showToast(picturesMissing(lost), true, 8000)
      else showToast(PDF_SAVED)
    }
    setExporting(true)
    try {
      // Auto-save the paper to the teacher's library before handing over the
      // download, so a downloaded paper is never lost — matching every other
      // studio. Only when it passes the pre-publish checklist (errorCount 0):
      // an incomplete paper still downloads but isn't filed here (the
      // continuous library autosave files it separately). Best-effort and
      // silent — a save failure must not block the download the teacher just
      // asked for. Gated on LIBRARY dirtiness (not the device-draft flag, which
      // the per-keystroke autosave clears) so a re-download always writes the
      // latest edits. Never for long: offline a save does not answer at all, and
      // the download is made from the paper on the screen, not the saved one.
      let savedCopyIsCurrent = !libraryDirty
      if (!offline && shouldAutosaveOnDownload({
        errorCount,
        libraryDirty,
        hasLibraryDoc: Boolean(editId || createdIdRef.current),
      })) {
        const save = saveLatest()
        save.catch(saveErr => console.error('Auto-save on download failed', saveErr))
        savedCopyIsCurrent = await settleWithin(save, EXPORT_SAVE_WAIT_MS) === 'done'
      }
      // ── Branded, cached download (server pipeline) ──────────────────────
      // For the three server-rendered export types (paper Word, marking-key
      // Word, paper PDF) request the cached export and download it FROM
      // zedexams.com via /downloads/assessments/... — no client generation, no
      // firebasestorage.googleapis.com URL, and an unchanged paper streams its
      // pre-generated file. Only when the paper is already saved (has an id) and
      // valid; a brand-new/invalid paper, or any server failure, falls straight
      // through to the existing in-browser download below so nothing regresses.
      const savedId = editId || createdIdRef.current
      const serverExportType = (kind === 'docx' && mode === 'paper') ? 'paper-docx'
        : (kind === 'docx' && mode === 'scheme') ? 'scheme-docx'
          : (kind === 'pdf' && mode === 'paper') ? 'paper-pdf'
            : null
      const printPaperInNewWindow = async () => {
        if (printSavesPdf()) {
          await saveAsPdf()
          return
        }
        const win = openPrintWindow()
        if (win) {
          printAssessmentAsPdf(assessmentDoc, serializedPreview.questions, {
            mode: 'paper', win, attribution: isFreePlanTeacher({ userProfile, isAdmin }),
          })
        } else {
          showToast('Could not prepare the PDF. Please allow pop-ups and use Print / Save as PDF.', true)
        }
      }
      // The server draws the SAVED paper, so only when that is this paper.
      if (serverExportType && serverFile && savedId && !savedCopyIsCurrent && kind === 'pdf') {
        await printPaperInNewWindow()
        return
      }
      if (serverExportType && serverFile && savedId && savedCopyIsCurrent && mode !== 'answersheet') {
        try {
          const res = await startBrandedDownload({
            assessmentId: savedId,
            exportType: serverExportType,
            onStatus: (s) => {
              if (s.status === 'preparing') {
                showToast('Preparing paper… this happens once, then downloads are instant.')
              }
            },
          })
          showToast(res.cacheHit ? 'Download started.' : 'Download ready — starting now.')
          return
        } catch (brandedErr) {
          // Fall through to the in-browser download. PDF has no in-browser blob
          // path (it prints), so route a failed branded PDF to the print window.
          console.warn('Branded export unavailable, using in-app download', brandedErr)
          if (kind === 'pdf') {
            await printPaperInNewWindow()
            return
          }
        }
      }
      // Auto-titles (e.g. "Grade 4 Mathematics - Fractions") read well as-is;
      // a custom title gets grade/subject prepended so the file still says
      // what it is. buildAssessmentName handles both.
      const docName = (variant, ext = 'docx') => buildAssessmentName({
        title: assessmentDoc.title,
        grade: assessmentDoc.grade,
        subject: assessmentDoc.subject,
        variant,
        ext,
      })
      // Print renders the shared buildPaperLayout blocks into the pre-opened
      // window and needs nothing from the docx assembler, so short-circuit
      // before loading it. (answersheet mode always builds a .docx — even on
      // a 'print' kind — matching prior behaviour.)
      if (printsInBrowser && mode !== 'answersheet') {
        if (printSavesPdf()) {
          await saveAsPdf()
          return
        }
        printAssessmentAsPdf(assessmentDoc, serializedPreview.questions, {
          mode: mode === 'scheme' ? 'scheme' : 'paper',
          win: printWin,
          attribution: isFreePlanTeacher({ userProfile, isAdmin }),
        })
        return
      }
      // Loaded on demand so the docx assembler stays out of the Studio's
      // initial chunk — it only arrives when a teacher actually exports.
      const { downloadAssessmentDocx, downloadAnswerSheetDocx } = await loadWordExporter()
        .catch((cause) => {
          throw Object.assign(new Error(isOffline()
            ? 'You are offline. Connect once to download Word.'
            : 'Word could not be loaded. Check your internet and try again.'), { code: 'word-not-loaded', cause })
        })
      // Standalone answer sheet (bubble grid) — its own builder, not the
      // full-paper layout.
      if (mode === 'teacherscript') {
        const { downloadTeacherScriptDocx } = await import('../../../utils/teacherScriptDocx')
        await downloadTeacherScriptDocx(assessmentDoc, serializedPreview.questions, docName("Teacher's Script"))
        showToast("Teacher's script download started.")
        return
      }
      if (mode === 'answersheet') {
        await downloadAnswerSheetDocx(assessmentDoc, serializedPreview.questions, docName('Answer Sheet'), { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
        showToast('Answer sheet download started.')
        return
      }
      if (kind === 'docx') {
        const result = await downloadAssessmentDocx(assessmentDoc, serializedPreview.questions, docName(mode === 'scheme' ? 'Marking Key' : undefined), { mode, attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
        // A figure that couldn't be embedded renders as a dashed-red
        // placeholder in the paper — downloading still succeeds, but the
        // teacher must hear about it BEFORE printing 40 copies.
        const failed = Number(result?.failedImages || 0)
        // A figure that WILL embed but relies on colour to tell its parts apart
        // is a different warning: the paper is fine on screen and unanswerable
        // once photocopied in black and white (§4.2). Reported after the
        // embed-failure toast, which is the more serious of the two.
        const unprintable = Array.isArray(result?.unprintableFigures)
          ? result.unprintableFigures
          : []
        // There is deliberately no unresolved-figure branch here. A required
        // figure that did not render THROWS (UnresolvedFigureError, handled in
        // the catch below), so a `result` reaching this line cannot carry one.
        // A branch for it would be unreachable code with a story attached, and
        // if a future stage ever reports without refusing, that change should
        // arrive with its own handling rather than find a dormant one waiting.
        if (failed > 0) {
          showToast(`Download started, but ${failed} figure${failed === 1 ? '' : 's'} could not be embedded — marked in the paper.`, true)
        } else if (unprintable.length === 1) {
          showToast(unprintable[0].warning, true)
        } else if (unprintable.length > 1) {
          showToast(
            `Download started. ${unprintable.length} pictures use colour to tell their `
            + 'parts apart and will lose that detail if you print in black and white.',
            true,
          )
        } else {
          showToast('Word download started.')
        }
      }
    } catch (error) {
      console.error(error)
      // Don't strand a blank pre-opened print window when the export dies
      // before writing into it.
      try { printWin?.close() } catch { /* window already gone */ }
      // A refused export is not a crash: the teacher needs the repair
      // instruction, not "Export failed:" in front of it. Recognised by its
      // code rather than by instanceof, because the exporter is loaded through
      // a dynamic import and a duplicated module would break the identity check.
      if (error?.code === 'unresolved-figure') showToast(getErrorMessage(error), true)
      else if (error?.code === 'word-not-loaded') showToast(error.message, true, 10000)
      else showToast(`Export failed: ${getErrorMessage(error)}`, true)
    } finally {
      setExporting(false)
    }
  }

  // Preview is where Word is downloaded from. Its code is fetched as Preview
  // opens, so a connection that drops afterwards does not stop the download.
  useEffect(() => {
    if (view !== 'preview' && view !== 'marking-key') return
    loadWordExporter().catch(() => { /* asked again, and reported, on Download */ })
  }, [view])

  /* ------------ block picker ------------ */
  function handleBlockPick(blockKey) {
    const baseQuestion = (type, overrides = {}) => buildStandaloneSection({
      type,
      detectedType: type,
      ...overrides,
    })
    let newSection = null
    // Early-years presets (trace, count, picture sum, …) — each is a question
    // carrying an 'Early Years' catalogue figure, editable like any other.
    if (isEarlyYearsBlockKey(blockKey)) {
      const added = insertSectionAfter(insertAfterIndex, baseQuestion('diagram', earlyYearsQuestion(blockKey)), insertPartId)
      showToast(`${added} Use “Edit shape” on it to change the picture.`)
      closeSlide()
      return
    }
    switch (blockKey) {
      case 'mcq':
        newSection = baseQuestion('mcq', { options: ['', '', '', ''], correctAnswer: 0, marks: 1 })
        break
      case 'short_answer':
        newSection = baseQuestion('short_answer', { options: [], correctAnswer: '', marks: 2 })
        break
      case 'structured':
        newSection = baseQuestion('diagram', { options: [], correctAnswer: '', marks: 5 })
        break
      case 'essay':
        newSection = baseQuestion('essay', { options: [], correctAnswer: '', marks: 6 })
        break
      case 'true_false':
        newSection = baseQuestion('tf', { ...TRUE_FALSE_SEED, options: [...TRUE_FALSE_SEED.options], marks: 1 })
        break
      case 'fill_in_blank':
        // Dedicated Fill-in-the-Blanks: an instruction + word bank + a set of
        // A/B/C/D statements, each with its own blank(s). Seeded with 4 empty
        // statements (the most common Zambian test-paper size) so the teacher
        // fills in sentences rather than wiring up the structure.
        newSection = baseQuestion('fill_blanks', {
          options: [],
          correctAnswer: '',
          text: 'Fill in the blanks.',
          wordBank: [],
          wordBankReuse: false,
          statements: [
            { text: '', answers: [''] },
            { text: '', answers: [''] },
            { text: '', answers: [''] },
            { text: '', answers: [''] },
          ],
          marks: 4,
        })
        break
      case 'numeric':
        newSection = baseQuestion('numeric', {
          options: [],
          correctAnswer: '',
          numericTolerance: 0,
          numericUnit: '',
          marks: 1,
        })
        break
      case 'matching':
        // Start with 3 empty pairs and no correct mapping — teachers usually
        // type 4–6 pairs but 3 is enough to show the UI without overwhelming.
        newSection = baseQuestion('matching', {
          options: [],
          correctAnswer: '',
          matchingLeft: ['', '', ''],
          matchingRight: ['', '', ''],
          matchingAnswer: [-1, -1, -1],
          marks: 3,
        })
        break
      case 'sequence':
        // Sequence questions ask the student to put items in order.
        // 4 empty slots is the most common shape (life cycles, process
        // steps, historical events).
        newSection = baseQuestion('sequence', {
          options: [],
          correctAnswer: '',
          sequenceItems: ['', '', '', ''],
          sequenceAnswer: [0, 0, 0, 0],
          marks: 4,
        })
        break
      case 'data_table':
        // Data/Table is structured-with-a-table: the teacher attaches a
        // small data table to a short_answer-style question. Seeded with
        // 2 headers + 3 rows so the editor has visible structure.
        newSection = baseQuestion('short_answer', {
          options: [],
          correctAnswer: '',
          marks: 3,
          tableData: {
            headers: ['Column A', 'Column B'],
            rows: [['', ''], ['', ''], ['', '']],
          },
        })
        break
      case 'draw_label':
        // Draw & Label is a structured question with a blank canvas
        // under the prompt for the student to draw their own diagram.
        // Default canvas is 200pt tall — about a third of an A4 page.
        newSection = baseQuestion('diagram', {
          options: [],
          correctAnswer: '',
          marks: 5,
          drawingHeight: 200,
        })
        break
      case 'passage':
        newSection = createPassageSection()
        break
      case 'map':
        // Map questions are passages whose kind is 'map' — the data model
        // (PASSAGE_KIND_MAP) was already plumbed; this just exposes it as
        // a first-class block type with its own block picker tile.
        newSection = createPassageSection({ passageKind: 'map' })
        break
      case 'diagram_stimulus':
        // Diagram-Based Question: one instruction/stem, then a figure, then
        // follow-up sub-questions underneath (passageKind 'diagram'). This is
        // the correct layout for "Study the diagram below and answer the
        // questions that follow." — the instruction prints first, the diagram
        // next, and the sub-questions below it (not all crammed above it).
        newSection = createPassageSection({
          passageKind: 'diagram',
          title: 'Study the diagram below and answer the questions that follow.',
          questions: [
            { type: 'short_answer', options: [], correctAnswer: '', marks: 1, answerFormat: 'lines', answerLines: 2 },
          ],
        })
        break
      case 'source_stimulus':
        // Source-Based Question: a passage / table / chart / map source, then
        // follow-up sub-questions. Same passage data model, passageKind
        // 'source'. The teacher attaches the source (text and/or image) and
        // adds the questions underneath.
        newSection = createPassageSection({
          passageKind: 'source',
          title: 'Study the source below and answer the questions that follow.',
          questions: [
            { type: 'short_answer', options: [], correctAnswer: '', marks: 1, answerFormat: 'lines', answerLines: 2 },
          ],
        })
        break
      case 'labelled_diagram':
        // Labelled Diagram Question: a diagram stimulus whose first sub-question
        // uses the "labelled blanks" answer format (P: ____, Q: ____, R: ____)
        // so the student names each labelled part.
        newSection = createPassageSection({
          passageKind: 'diagram',
          title: 'Study the diagram below and answer the questions that follow.',
          questions: [
            {
              type: 'short_answer',
              options: [],
              correctAnswer: '',
              marks: 3,
              text: 'Name the parts labelled P, Q and R.',
              answerFormat: 'labelled_blanks',
              blankLabels: ['P', 'Q', 'R'],
            },
          ],
        })
        break
      case 'diagram_image': {
        // Image-first diagram question: the teacher attaches a picture (or
        // generates one) and asks learners to label/describe it. This tile
        // used to mis-wire to 'structured' — same underlying 'diagram' type
        // but no figure intent — so picking it silently added a figure-less
        // block. The 'Diagram needed:' note is the same convention the AI
        // paper flow uses; attachDiagramToSection clears it on attach.
        const section = baseQuestion('diagram', {
          options: [],
          correctAnswer: '',
          marks: 5,
          requiresReview: true,
          reviewNotes: ['Diagram needed: attach a picture or generate one from the question editor.'],
        })
        const added = insertSectionAfter(insertAfterIndex, section, insertPartId)
        showToast(`${added} Now add its picture.`)
        // Open the editor on the new question so the image lands right away
        // instead of being discovered missing at print time.
        openSlide('editor', { questionKey: section.question.localId })
        return
      }
      case 'image_identify': {
        // Image Identify is a diagram-with-labels question rendered in
        // "identify" mode: numbered markers print on the image, and the
        // student writes the matching term on numbered blank lines below.
        // Reuses all the diagramLabels infrastructure (PR #430). Mirrors
        // diagram_image exactly: flags requiresReview so the teacher knows an
        // image must be attached, and opens the editor slide immediately.
        const identifySection = baseQuestion('diagram', {
          options: [],
          correctAnswer: '',
          marks: 5,
          diagramText: 'Identify the labelled parts',
          diagramMode: 'identify',
          requiresReview: true,
          reviewNotes: ['Diagram needed: attach a picture or generate one from the question editor.'],
        })
        const added = insertSectionAfter(insertAfterIndex, identifySection, insertPartId)
        showToast(`${added} Now add its picture.`)
        openSlide('editor', { questionKey: identifySection.question.localId })
        return
      }
      case 'pagebreak':
        newSection = createPagebreakSection()
        break
      case 'section': {
        addPart()
        showToast('Section added.')
        closeSlide()
        return
      }
      case 'ai_generate':
      case 'generate_diagram':
        // Both AI block-picker entries open the AI tools slide; the free-form
        // diagram generator (DiagramGeneratorAction) lives there alongside
        // question generation.
        openSlide('ai')
        return
      case 'question_bank':
        setBankPicker({ open: true, afterIndex: insertAfterIndex })
        closeSlide()
        return
      case 'paste_import':
        setPasteSlide({ open: true, afterIndex: insertAfterIndex, partId: insertPartId })
        closeSlide()
        return
      default:
        showToast('That block type is coming soon.', true)
        return
    }
    if (newSection) {
      showToast(insertSectionAfter(insertAfterIndex, newSection, insertPartId))
    }
    closeSlide()
  }

  // Save the question currently being edited (inline card) into the teacher's
  // reusable bank. Paper-specific links are stripped in the service.
  async function handleSaveToBank(question) {
    if (!currentUser?.uid) { showToast('Sign in to save questions.', true); return }
    if (!richTextHasContent(question?.text)) {
      showToast('Add question text before saving to the bank.', true)
      return
    }
    try {
      const shared = sections.find(s => s.kind === 'passage' && s.id === question.passageId)?.passage
      await saveQuestionToBank(currentUser.uid, withSharedParts([question], shared ? [shared] : [])[0], {
        subject: form.subject, grade: form.grade, topic: form.topic,
      })
      showToast('Saved to your question bank.')
    } catch (error) {
      showToast(`Could not save: ${getErrorMessage(error)}`, true)
    }
  }

  // Insert questions parsed from pasted plain text at the captured position.
  function handlePasteInsert(parsedQuestions) {
    if (!parsedQuestions.length) return
    if (view !== 'builder') changeView('builder')
    const added = insertSectionsAfter(pasteSlide.afterIndex, parsedQuestions.map(buildStandaloneSection), pasteSlide.partId)
    setPasteSlide({ open: false, afterIndex: null })
    showToast(added)
  }

  /* ------------ Question Bank: Use → place → insert ------------ */

  // Pressing Use never inserts. It computes where the question is ALLOWED to go
  // from the paper's own structure and asks — see questionBankPlacement.js for
  // why a silent insert is the failure worth an extra click.
  function handleBankUse(row, bankQuestion) {
    const question = bankQuestion || parseBankQuestion(row)
    if (!question) { showToast('Could not read that question.', true); return }
    const plan = buildPlacementPlan({ sections, parts }, { type: question.type || row?.type })
    setPlacement({
      row,
      question,
      plan,
      conflict: optionCountConflict(question, form.mcqAnswerChoiceCount),
    })
  }

  // Splice the paper's own copy in at the chosen position. Everything after it
  // renumbers automatically because numbering is derived from sections[] order
  // (buildQuestionNumberMap), not stored on the question — so the paper total,
  // the spec table and the marking key all follow from this one splice.
  function insertBankCopyAt(question, row, option) {
    const copy = asTrueFalse(buildInsertedQuestion(question, row, { uid: currentUser?.uid }))
    if (!copy) return null

    let insertedQuestionId = null
    setSections(prev => {
      // A blank starter paper has one empty slot; the copy REPLACES it rather
      // than landing after it, or every paper started from the bank opens with
      // an empty Q1 the teacher has to delete.
      // Asked of the paper as it is now, never taken from the plan: replacing a
      // question somebody wrote loses it.
      if (prev.length === 0 || hasOnlyEmptyStarterSection(prev)) {
        const result = insertBankSection([], { partId: option?.partId ?? null, question: copy, shared: question.passage })
        insertedQuestionId = result.insertedQuestionId
        return result.sections
      }
      const result = insertBankSection(prev, {
        anchorId: option?.anchorId ?? null,
        mode: option?.mode || 'after',
        partId: option?.partId ?? null,
        question: copy,
        shared: question.passage,
      })
      insertedQuestionId = result.insertedQuestionId
      return result.sections
    })

    // Bookkeeping only — atomic increment, fire-and-forget. Insert success is
    // defined solely by the local-state splice above; a failed counter update is
    // swallowed by bumpQuestionUsage and never surfaces to the teacher. Fired
    // once per insert, so the counter counts inserts.
    if (row?.id) bumpQuestionUsage(row.id)
    return insertedQuestionId
  }

  // Scroll the freshly inserted card into view and flash it, so a question that
  // landed in the middle of a long paper is visibly THERE rather than reported
  // as inserted somewhere off-screen.
  function revealBlock(section) {
    revealQuestion(section?.kind === 'standalone' ? section.question?.localId : section?.id)
  }
  function revealQuestion(localId) {
    if (!localId || typeof document === 'undefined') return
    setTimeout(() => {
      if (!mountedRef.current) return
      const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(localId) : localId
      const el = document.querySelector(`[data-question-id="${escaped}"], [data-block-id="${escaped}"]`)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('is-just-inserted')
      setTimeout(() => el.classList.remove('is-just-inserted'), 1800)
    }, 80)
  }

  // From the paper check: `index` counts the printed questions from 0.
  function goToQuestionAt(index) {
    const question = serializedPreview.questions[index]
    if (!question) return
    setVerifyOpen(false)
    if (view !== 'builder') changeView('builder')
    const key = getQuestionKey(question)
    revealQuestion(question.localId || key)
  }

  function handleConfirmPlacement(option, opts = {}) {
    const pending = placement
    if (!pending) return
    const insertedQuestionId = insertBankCopyAt(pending.question, pending.row, option)
    setPlacement(null)
    // The bank panel deliberately stays open so a teacher can insert several in
    // a row without reopening it.
    if (view !== 'builder') changeView('builder')
    revealQuestion(insertedQuestionId)
    if (opts.openEditor && insertedQuestionId) {
      setEditorTargetKey(insertedQuestionId)
      setSlideover('editor')
    }
    showToast(`Inserted ${option?.label?.replace(/ \(end of section\)$/, '') || 'into the paper'} — this copy is yours to edit.`)
  }

  // "This paper has nowhere to put a multiple-choice question." Adding the
  // section and inserting into it is ONE action, because a Part with no
  // questions is not yet a position: the picker would reopen with nothing new
  // to offer.
  function handleAddSectionForPlacement(type) {
    const pending = placement
    if (!pending) return
    const part = createPartGroup({ order: parts.length, title: placementTypeLabel(type) })
    setParts(prev => [...prev, { ...part, order: prev.length }])
    const last = sections[sections.length - 1]
    const insertedQuestionId = insertBankCopyAt(pending.question, pending.row, {
      anchorId: last?.id ?? null,
      mode: 'after',
      partId: part.id,
      replaceStarter: hasOnlyEmptyStarterSection(sections),
    })
    setPlacement(null)
    if (view !== 'builder') changeView('builder')
    revealQuestion(insertedQuestionId)
    showToast(`Added a ${placementTypeLabel(type)} section and inserted the question.`)
  }

  // Which bank questions this paper already uses, and as which number.
  const bankInPaper = {}
  for (const question of serializedPreview.questions) {
    const from = question.sourceQuestionId || question.sourceBankId
    if (from && !bankInPaper[from]) bankInPaper[from] = questionNumbers[getQuestionKey(question)]
  }

  // Use from the bank VIEW with no paper open: start a blank paper and place
  // the question into it. The placement step still runs — a one-question paper
  // has exactly one position, but it is shown rather than assumed.
  function handleStartNewPaperWithQuestion(row, bankQuestion) {
    // Resolve ONCE. The caller may hand over only the row, and reading the type
    // off an undefined `question` would silently plan for an MCQ whatever the
    // question actually is.
    const question = bankQuestion || parseBankQuestion(row)
    if (!question) { showToast('Could not read that question.', true); return }
    replaceOpenPaper(() => startNewPaperWithQuestion(row, question))
  }
  function startNewPaperWithQuestion(row, question) {
    startBlankPaper()
    changeView('builder')
    setBankPicker({ open: true, afterIndex: null })
    setPlacement({
      row,
      question,
      // The paper is blank as of this call, so the plan is the blank-paper plan.
      plan: buildPlacementPlan({ sections: [], parts: [] }, { type: question.type || row?.type }),
      conflict: optionCountConflict(question, form.mcqAnswerChoiceCount),
    })
  }

  // Resume an insert that started in the bank view against a DIFFERENT paper.
  // "Insert into…" navigates to that paper's edit route carrying ?bankInsert=<id>;
  // the question itself is re-read from the bank here rather than carried
  // through the URL, so what lands in the paper is the canonical record and not
  // a stale copy of it serialised into a link.
  const bankInsertId = searchParams.get('bankInsert')
  useEffect(() => {
    if (!bankInsertId || editLoading) return undefined
    let alive = true
    setBankUseBusyId(bankInsertId)
    getBankQuestion(bankInsertId)
      .then(row => {
        if (!alive) return
        setBankUseBusyId('')
        const sp = addressParams()
        sp.delete('bankInsert')
        writeAddressParams(sp)
        if (!row) { showToast('That question is no longer in the bank.', true); return }
        handleBankUse(row, parseBankQuestion(row))
      })
      .catch(() => { if (alive) setBankUseBusyId('') })
    return () => { alive = false }
    // Runs once per requested row id — re-running on every sections/parts change
    // would reopen the picker over the teacher's own choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankInsertId, editLoading])

  // Passive nudge — count bank questions matching the paper's topic. Fetches
  // the (bounded) bank once, caches it, and recomputes the count as the paper's
  // grade/subject/topic change. Read-only + best-effort: searchQuestionBank
  // swallows its own errors, so this can never break the studio.
  useEffect(() => {
    if (view !== 'builder' || !currentUser?.uid || bankPicker.open) return undefined
    let alive = true
    async function run() {
      let rows = bankRowsRef.current
      if (!rows) {
        const res = await searchQuestionBank(currentUser.uid, { scope: 'all', sort: 'newest' })
        if (!alive) return
        rows = res.rows || []
        // Idempotent one-time cache of the bounded bank read; a concurrent set
        // would write the same rows, so the atomic-update lint is a false
        // positive here.
        // eslint-disable-next-line require-atomic-updates
        bankRowsRef.current = rows
      }
      const count = countTopicMatches(rows, {
        grade: form.grade, subject: form.subject, topic: form.topic,
      })
      if (alive) setBankNudge(count > 0 ? { count } : null)
    }
    run()
    return () => { alive = false }
  }, [view, currentUser?.uid, bankPicker.open, form.grade, form.subject, form.topic])

  // Full "blank paper" reset used by HomeView's "New paper" button.
  // Key fix: resets createdIdRef.current to null so the 2s library autosave
  // does NOT overwrite the previously created paper with the blank one's content.
  function startBlankPaper() {
    // Revoke any object URLs from a previous import session.
    revokeImportedQuizAssets(importedAssets)
    setImportedAssets({})
    // Reset questions + sections to a single empty starter.
    const blankSections = [createStandaloneSection()]
    const blankForm = applySchoolProfileDefaults(
      { ...makeDefaultForm(), ...newPaperDefaults({ seed: profileSeedRef.current }) }, schoolProfile,
    )
    setSections(blankSections)
    setParts([])
    // Reset all form fields to defaults, then re-apply school profile branding.
    setForm(blankForm)
    // A blank paper is untouched by definition. Re-arm the baseline to it, or
    // the reset itself reads as an edit and files a phantom paper — clicking
    // "New paper" was a second route to Bug 1, alongside loading /new.
    armPristineBaseline({ form: blankForm, sections: blankSections, parts: [] })
    // Clear the session identity so the next library write creates a fresh doc
    // instead of overwriting the paper that was previously saved this session.
    createdIdRef.current = null
    savedRef.current = createPaperSession()
    // Back to the new-paper address: the next line that writes it is the
    // router's own, so a refresh here opens a new paper and not the last one.
    adoptedIdRef.current = null
    onAdopt?.(false)
    // The paper that was deleted is not this one.
    deletedRef.current = false
    // Clear import state.
    setImportSummary(null)
    // Clear autosave status flags.
    autosaveFailStreakRef.current = 0
    setAutosaveFailed(false)
    setSavedToLibrary(false)
    setDirty(false)
    setLibraryDirty(false)
    // Reset undo stack so Ctrl+Z on the new blank paper doesn't resurface the
    // previous paper.
    resetUndoBaseline()
    changeView('builder')
  }

  // HomeView's "Create with AI" entry points: land on a fresh blank paper
  // (same reset as "Blank paper") then open the same Create-paper-with-AI
  // modal the builder toolbar uses, so there's one AI paper flow, not two.
  function openCreatePaperFromHome() {
    replaceOpenPaper(() => {
      startBlankPaper()
      setCreatePaperOpen(true)
    })
  }

  /* ------------ render ------------ */
  // Edit mode: hold the builder behind a loader until the saved paper is
  // hydrated, and short-circuit to a clear message when it's missing or the
  // teacher doesn't own it (admins can edit any paper).
  if (isEditing && editLoading) {
    return (
      <div className="studio-v2">
        <SeoHelmet title={`Edit ${cfg.noun}`} noIndex />
        <div style={{ padding: '48px 16px' }} className="space-y-4">
          {[1, 2, 3].map(item => (
            <Skeleton key={item} height={96} className="!rounded-2xl" />
          ))}
        </div>
      </div>
    )
  }

  if (isEditing && editError) {
    const notFound = editError === 'notfound'
    // The questions read failed — this paper is intact, we just couldn't fetch
    // it. Never reuse the "deleted" copy here: a teacher told their 40-question
    // exam is gone will rebuild it rather than retry.
    const loadFailed = editError === 'loadfailed'
    return (
      <div className="studio-v2">
        <SeoHelmet title={`Edit ${cfg.noun}`} noIndex />
        <div className="theme-text py-20 text-center">
          <div className="mb-3 text-5xl" aria-hidden="true">{loadFailed ? '📶' : '🔒'}</div>
          <h2 className="text-display-xl theme-text mb-2">
            {loadFailed
              ? `Couldn't open this ${cfg.noun}`
              : notFound ? `${cfg.Noun} not found` : 'Access denied'}
          </h2>
          <p className="theme-text-muted text-body mb-5">
            {loadFailed
              ? `Your questions are safe — the connection dropped while loading them. Check your internet and try again.`
              : notFound
                ? 'This was deleted, or it belongs to another account.'
                : `You can only edit ${cfg.nounPlural} you created.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {loadFailed ? (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="theme-accent-fill theme-on-accent rounded-xl px-6 py-2.5 text-sm font-black transition-all duration-fast ease-out shadow-elev-sm shadow-elev-inner-hl hover:-translate-y-px hover:shadow-elev-md"
              >
                Try again
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => navigate(cfg.routeBase)}
              className={loadFailed
                ? 'sv-btn sv-btn-outline'
                : 'theme-accent-fill theme-on-accent rounded-xl px-6 py-2.5 text-sm font-black transition-all duration-fast ease-out shadow-elev-sm shadow-elev-inner-hl hover:-translate-y-px hover:shadow-elev-md'}
            >
              ← Back to {cfg.nounPlural}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
    <div className="studio-v2">
      <SeoHelmet title={isEditing ? `Edit ${cfg.noun}` : cfg.studioName} noIndex />

      {/* The document bar and the view tabs pin together. Home has no tabs: no
          paper is open there, and its own buttons are the ways in. */}
      <StudioTopStack>
        <TopBar
          paper={form}
          saving={Boolean(saving)}
          dirty={dirty}
          draftSavedAt={draftSavedAt}
          savedToLibrary={savedToLibrary}
          autosaveFailed={autosaveFailed}
          autosaveOff={!autosaveEnabled}
          // Back steps out one level. From inside a NEW paper that is the
          // studio's Home (templates, Create with AI, recent papers) — the
          // bottom dock used to carry a Home button for this, and the dock is
          // gone. From Home, and from a saved paper being edited, it leaves
          // for the papers list: dropping an edit into the new-paper Home
          // would put its "New paper" reset one tap from overwriting the
          // loaded paper with a blank.
          onBack={() => (isEditing || view === 'home' ? leaveTo(cfg.routeBase) : changeView('home'))}
          onSave={view === 'home' ? null : handleSave}
          canSave={questionCount > 0}
          onOpenDetails={() => setDetailsOpen(true)}
          onHelp={guide.openGuide}
        />
        {view !== 'home' && <StudioTabs view={view} onChange={changeView} />}
      </StudioTopStack>

      {/* Tapping the title on a phone. The sheet carries the FULL name — the
          one thing a cut title could not — plus the paper-level fields that
          stand on their own; grade/subject/curriculum route to the header form
          that knows how they scope each other. */}
      <PaperDetailsSheet
        open={detailsOpen}
        paper={form}
        assessmentTypes={ASSESSMENT_TYPE_VALUES}
        onChange={(key, value) => setF(key, value)}
        onClose={() => setDetailsOpen(false)}
        onEditAll={() => { changeView('builder'); setHeaderEditorOpen(true) }}
      />

      {view === 'home' && (
        <HomeView
          recentPapers={recentPapers}
          recentFailed={recentFailed && recentPapers.length === 0}
          recentLoading={!recentLoaded && !recentFailed}
          onRetryRecent={() => { setRecentFailed(false); setRecentAttempt((n) => n + 1) }}
          eyebrow={cfg.eyebrow}
          onNewPaper={() => replaceOpenPaper(startBlankPaper)}
          onOpenPaper={(paperId) => leaveTo(`${cfg.routeBase}/${paperId}/edit`)}
          onCreateWithAi={openCreatePaperFromHome}
          onTemplate={() => setTemplateOpen(true)}
          onLibrary={() => leaveTo(cfg.routeBase)}
          onBank={() => changeView('bank')}
          onHelp={guide.openGuide}
          questionCount={questionCount}
        />
      )}

      {/* The Question Bank, in the one place it lives. The standalone
          /teacher/question-bank page redirects here with its filters intact. */}
      {view === 'bank' && (
        <QuestionBankView
          uid={currentUser?.uid}
          initialFilters={bankViewFilters}
          onFiltersChange={syncBankFiltersToUrl}
          // "A paper is open" is authored content, not a mounted studio: a
          // pristine paper is the blank one every visit starts on, and treating
          // that as open would insert into a paper the teacher never began.
          hasOpenPaper={isEditing || authoredQuestionCount > 0}
          // The tab opens on this paper's class and subject, as the drawer does.
          context={isEditing || authoredQuestionCount > 0 ? { grade: form.grade, subject: form.subject } : null}
          inPaper={bankInPaper}
          recentPapers={recentPapers}
          busyUseId={bankUseBusyId}
          onUse={handleBankUse}
          onUseInPaper={(paperId, row) => leaveTo(`${cfg.routeBase}/${paperId}/edit?bankInsert=${encodeURIComponent(row.id)}`)}
          onStartNewPaper={handleStartNewPaperWithQuestion}
        />
      )}

      {view === 'builder' && bankNudge && !bankPicker.open && authoredQuestionCount < BANK_HINT_UNTIL
        && nudgeDismissedFor !== (form.topic || '') && (
          <div className="mx-auto max-w-3xl mt-3 flex items-center gap-3 rounded-xl border border-line bg-accent-tint px-3.5 py-2 text-[13px] text-ink">
            <span className="flex-1">
              <strong>{bankNudge.count}</strong> bank question{bankNudge.count === 1 ? '' : 's'} match
              {form.topic ? <> <strong>{form.topic}</strong></> : ' your paper'} — insert instead of rewriting?
            </span>
            <button
              type="button"
              className="rounded-lg bg-accent hover:bg-accent-deep text-on-accent font-bold px-3 py-1"
              onClick={() => setBankPicker({ open: true, afterIndex: null })}
            >
              Open bank
            </button>
            <button
              type="button"
              className="text-accent-text hover:text-accent-text text-lg leading-none"
              aria-label="Dismiss suggestion"
              onClick={() => setNudgeDismissedFor(form.topic || '')}
            >
              ×
            </button>
          </div>
      )}

      {view === 'builder' && (
        <BuilderView
          form={form}
          setF={setF}
          sections={sections}
          parts={parts}
          questionNumbers={questionNumbers}
          questionIssues={questionIssues}
          questionCount={questionCount}
          totalMarks={totalMarks}
          pagination={pagination}
          estimatedMinutes={estimatedMinutes}
          autoTitle={autoTitle}
          footerCode={footerCode}
          warnings={warnings}
          onAddBlock={(afterIndex, partId) => openSlide('blocks', { insertAfter: afterIndex, partId })}
          onAddQuestion={addAnotherQuestion}
          onOpenBank={() => setBankPicker({ open: true, afterIndex: null })}
          onEditQuestion={(key) => openSlide('editor', { questionKey: key })}
          onMoveSection={moveSection}
          onReorderSection={reorderSection}
          onMoveGroup={moveSectionGroup}
          onRemoveSection={removeSectionAt}
          onDuplicateSection={duplicateSectionAt}
          onSaveToBank={handleSaveToBank}
          onToggleLock={toggleQuestionLock}
          onRewriteQuestion={rewriteQuestion}
          rewritingKey={rewritingKey}
          onUpdateStandaloneQuestion={updateStandaloneQuestion}
          onUploadStandaloneImage={uploadStandaloneQuestionImage}
          onRemoveStandaloneImage={removeStandaloneQuestionImage}
          onUploadStandaloneOptionImage={uploadStandaloneOptionImage}
          onRemoveStandaloneOptionImage={removeStandaloneOptionImage}
          onUpdateSection={updateSection}
          onUploadPassageImage={uploadPassageImage}
          onRemovePassageImage={removePassageImage}
          onUpdatePassageQuestion={updatePassageQuestion}
          onAddPassageQuestion={addPassageQuestion}
          onRemovePassageQuestion={removePassageQuestion}
          onUpdatePart={updatePart}
          onRemovePart={removePart}
          onAssignSectionToPart={assignSectionToPart}
          onImportDocument={handleImportDocument}
          onScan={() => setScanOpen(true)}
          importing={importingDocument}
          importSummary={importSummary}
          onDismissImportSummary={() => setImportSummary(null)}
          onCreatePaper={() => setCreatePaperOpen(true)}
          onVerifyPaper={() => setVerifyOpen(true)}
          onClearAll={() => setClearAllOpen(true)}
          onOpenDiagramFix={() => setDiagramFixOpen(true)}
          diagramsNeeded={countDiagramsNeeded(sections)}
          onOpenAi={() => openSlide('ai')}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          headerMode={headerMode}
          onOpenHeader={() => setHeaderEditorOpen(true)}
          onCloseHeader={() => setHeaderEditorOpen(false)}
          onOpenHeaderDesign={() => openSlide('header-design')}
          health={paperHealth}
          progress={paperProgress}
          onShowHealth={() => setHealthOpen(true)}
          onShowTemplates={() => setTemplateOpen(true)}
          assessmentTypes={ASSESSMENT_TYPE_VALUES}
          assessmentTypeLabel="Assessment type"
        />
      )}

      {view === 'preview' && (
        <StudioOutputBoundary onRetry={() => changeView('builder')}>
          <PaperRenderView
            mode="paper"
            blocks={paperBlocks}
            document={paperDocument}
            pagination={pagination}
            assessment={assessmentDoc}
            changeView={changeView}
            onExport={(kind) => handleExport(kind, 'paper')}
            onExportAnswerSheet={(kind) => handleExport(kind, 'answersheet')}
            onExportTeacherScript={offersTeacherScript({ questions: serializedPreview.questions, earlyYears: isEarlyYearsLevel(form.grade) })
              ? () => handleExport('docx', 'teacherscript')
              : undefined}
            exportGate={exportGate}
            printGate={printGate}
            questions={serializedPreview.questions}
            onSave={handleSave}
            saving={saving}
            exporting={exporting}
            showSave
          />
        </StudioOutputBoundary>
      )}

      {view === 'marking-key' && (
        <StudioOutputBoundary onRetry={() => changeView('builder')}>
          <PaperRenderView
            mode="scheme"
            blocks={markingKeyBlocks}
            document={markingKeyDocument}
            pagination={keyPagination}
            assessment={assessmentDoc}
            changeView={changeView}
            onExport={(kind) => handleExport(kind, 'scheme')}
            exportGate={exportGate}
            printGate={printGate}
            onSave={handleSave}
            saving={saving}
            exporting={exporting}
          />
        </StudioOutputBoundary>
      )}

      {/* The teacher's filing copy. A separate view rather than a download
          button, because it is a document a head teacher checks — so it has to
          be readable, and correctable, before it is filed. */}
      {view === 'tos' && (
        <StudioOutputBoundary onRetry={() => changeView('builder')}>
          <TableOfSpecificationView
            blueprint={paperBlueprint}
            questions={serializedPreview.questions}
            meta={tosMeta}
          />
        </StudioOutputBoundary>
      )}

      {slideover && <div className="sv-scrim open" onClick={closeSlide} />}

      <BlockPickerSlide
        open={slideover === 'blocks'}
        onClose={closeSlide}
        onPick={handleBlockPick}
        earlyYears={isEarlyYearsLevel(form.grade)}
      />
      <HeaderDesignSlide
        open={slideover === 'header-design'}
        onClose={closeSlide}
        form={form}
        assessment={assessmentDoc}
        questions={serializedPreview.questions}
        totalMarks={totalMarks}
        profileBadgeUrl={schoolProfile?.schoolLogoUrl || ''}
        onApply={(changes) => {
          setForm((current) => ({ ...current, ...changes }))
          closeSlide()
        }}
      />
      <AiSlide
        open={slideover === 'ai'}
        onClose={closeSlide}
        aiForm={aiForm}
        setAiForm={setAiForm}
        form={form}
        questions={serializedPreview.questions}
        questionNumbers={questionNumbers}
        generating={aiGenerating}
        onGenerate={handleGenerateQuestions}
        review={aiReview}
        onConfirmReview={handleConfirmAiReview}
        onDiscardReview={() => setAiReview(null)}
        onImport={handleImportDocument}
        onScan={() => setScanOpen(true)}
        importing={importingDocument}
        onGenerateDiagram={handleGenerateDiagram}
        generatingDiagram={generatingDiagram}
        onOpenDiagramScanner={() => { closeSlide(); setDiagramScannerOpen(true) }}
        onOpenMarkingKey={() => { closeSlide(); changeView('marking-key') }}
        onOpenSpecTable={() => { closeSlide(); changeView('tos') }}
        onCreatePaper={() => setCreatePaperOpen(true)}
        onUpdatePaperMeta={(k, v) => setF(k, v)}
        diagramsNeeded={countDiagramsNeeded(sections)}
        onOpenDiagramFix={() => { closeSlide(); setDiagramFixOpen(true) }}
        onVerifyPaper={() => { closeSlide(); setVerifyOpen(true) }}
        drift={blueprintDrift}
      />
      {createPaperOpen && (
        <CreatePaperModal
          paperMeta={{ grade: form.grade, subject: form.subject, term: form.term, framework: form.framework, assessmentType: form.assessmentType, mcqAnswerChoiceCount: form.mcqAnswerChoiceCount, schoolName: form.schoolName, title: autoTitle, teacherName: userProfile?.displayName || currentUser?.displayName || '' }}
          savedDuration={schoolProfile?.defaultDuration || null}
          savedPreset={paperDifficultyPreset(userProfile)}
          onApply={handleApplyAiPaper}
          onClose={() => setCreatePaperOpen(false)}
        />
      )}
      {diagramFixOpen && (
        <DiagramFixupPanel
          sections={sections}
          subject={studioSubjectToKey(form.subject)}
          questionNumbers={questionNumbers}
          onAttach={attachDiagramToSection}
          onAttachOption={attachOptionDiagramToSection}
          onClose={() => setDiagramFixOpen(false)}
        />
      )}
      {diagramScannerOpen && (
        <DiagramScanner
          title="Diagram Scanner"
          onCreateQuestion={handleScannerCreateQuestion}
          onSaveToBank={handleScannerSaveToBank}
          onClose={() => setDiagramScannerOpen(false)}
        />
      )}
      {autoDiagram && (
        <div className="sv-autodiagram-toast">
          <Icon name={autoDiagram.running ? 'spinner' : 'check'} size={15} spin={autoDiagram.running} />
          {autoDiagram.running
            ? `Drawing diagrams… ${autoDiagram.done}/${autoDiagram.total}`
            : `Diagrams ready (${autoDiagram.done}/${autoDiagram.total})`}
        </div>
      )}
      <QuizVerifyModal
        open={verifyOpen}
        quizId=""
        form={{
          grade: studioGradeToKbGrade(form.grade),
          subject: studioSubjectToKey(form.subject),
          topic: form.topic || '',
          subtopic: '',
          difficulty: '',
        }}
        sections={sections}
        parts={parts}
        wording={PAPER_CHECK_WORDING}
        onGoToQuestion={goToQuestionAt}
        onClose={() => setVerifyOpen(false)}
      />
      {/* Paper-health gate — the single pre-save/export checklist. Opened from
          the builder/preview "Paper health" chip, or automatically when Save is
          attempted on a paper that still has blocking issues. Folds the
          blocking issues, advisory warnings, paper stats and the AI quality
          check into one panel. */}
      <PaperHealthModal
        open={healthOpen}
        health={paperHealth}
        onClose={() => setHealthOpen(false)}
        onVerify={() => { setHealthOpen(false); setVerifyOpen(true) }}
        patterns={{
          answerKey,
          topics: topicSpread,
          onSpreadAnswers: handleSpreadAnswers,
          onMixTopics: handleMixTopics,
          order: orderGiveaways,
          onMixOrder: handleMixOrder,
          shortChoices,
          onChoicesOnOneLine: handleChoicesOnOneLine,
        }}
        primaryAction={{
          label: 'Save to library',
          icon: 'save',
          busy: saving,
          busyLabel: 'Saving…',
          disabled: paperHealth.blockerCount > 0,
          title: paperHealth.blockerCount > 0
            ? 'Fix the blocking issues before saving'
            : 'Save this paper to your library',
          onClick: persistAndExit,
        }}
      />
      {/* Ready-made paper templates — common Zambian formats that seed the
          builder with empty-but-typed sections. */}
      <PaperTemplatePicker
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        onPick={handleApplyTemplate}
      />
      <EditorSlide
        open={slideover === 'editor'}
        onClose={closeSlide}
        targetKey={editorTargetKey}
        sections={sections}
        onUpdateStandaloneQuestion={updateStandaloneQuestion}
        onUpdatePassageQuestion={updatePassageQuestion}
        questionNumbers={questionNumbers}
        parts={parts}
        mcqChoiceCount={form.mcqAnswerChoiceCount}
        allowPerQuestionChoiceCount={Boolean(form.allowPerQuestionChoiceCount)}
      />

      <QuestionBankPanel
        open={bankPicker.open}
        uid={currentUser?.uid}
        context={{ grade: form.grade, subject: form.subject, topic: form.topic }}
        inPaper={bankInPaper}
        onUse={handleBankUse}
        busyUseId={bankUseBusyId}
        onClose={() => setBankPicker({ open: false, afterIndex: null })}
      />

      {/* Nothing reaches the paper until a position is chosen. */}
      <QuestionBankPlacementPicker
        open={Boolean(placement)}
        plan={placement?.plan}
        question={placement?.question}
        row={placement?.row}
        optionConflict={placement?.conflict}
        onConfirm={handleConfirmPlacement}
        onAddSection={handleAddSectionForPlacement}
        onCancel={() => setPlacement(null)}
      />

      <PasteImportSlide
        open={pasteSlide.open}
        onClose={() => setPasteSlide({ open: false, afterIndex: null })}
        onInsert={handlePasteInsert}
      />

      {toast && (
        <div className={`sv-action-toast show ${toast.isErr ? 'err' : ''}`}>
          {toast.message}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(foundCopy?.ask) && !editLoading}
        title="Which changes do you want?"
        message="This device has changes to this paper that were never saved. The paper was also saved after that, maybe on another device."
        confirmLabel="Use the changes on this device"
        cancelLabel="Keep the saved paper"
        variant="primary"
        onConfirm={() => { const found = foundCopy; setFoundCopy(null); restoreFoundCopy(found) }}
        onCancel={() => { clearPaperCopy(currentUser?.uid, editId); setFoundCopy(null) }}
        onDismiss={() => setFoundCopy(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingImportDoc)}
        title="Replace current questions?"
        message="Questions extracted from this document will replace the questions currently in the builder."
        confirmLabel="Replace questions"
        variant="danger"
        onConfirm={() => {
          const pending = pendingImportDoc
          setPendingImportDoc(null)
          if (pending) runImportDocument(pending.files, pending.importOptions)
        }}
        onCancel={() => setPendingImportDoc(null)}
      />

      {/* Teacher edits are sacred (§3.6): a question the teacher changed by hand
          is never silently overwritten by a rewrite — they are told what they
          will lose and asked. Locking a question skips this entirely by
          refusing the rewrite outright. */}
      <ConfirmDialog
        open={Boolean(rewriteConfirm)}
        title="Replace your edits to this question?"
        message={`${rewriteConfirm?.message || ''} Lock a question instead if you want it left exactly as it is.`}
        confirmLabel="Rewrite it anyway"
        variant="danger"
        onConfirm={() => {
          const pending = rewriteConfirm
          setRewriteConfirm(null)
          if (pending) rewriteQuestion(pending.questionKey, { confirmed: true })
        }}
        onCancel={() => setRewriteConfirm(null)}
      />

      <ConfirmDialog
        open={Boolean(leaveConfirm)}
        title="Leave without saving?"
        message={leaveConfirm?.failed
          ? 'This paper could not be saved. If you leave now, your last changes are lost.'
          : 'This paper has changes that are not saved. Press Save first to keep them.'}
        confirmLabel="Leave without saving"
        cancelLabel="Keep editing"
        variant="danger"
        onConfirm={() => {
          const pending = leaveConfirm
          setLeaveConfirm(null)
          // Answered: the change is given up, so leaving must not ask or save again.
          giveUpChanges()
          pending?.run()
        }}
        onCancel={() => setLeaveConfirm(null)}
      />

      <ConfirmDialog
        open={clearAllOpen}
        title="Clear all questions?"
        message="Every question and section is removed and the builder returns to a blank canvas. Your header details (title, grade, subject, school) are kept. You can bring them back with Undo, at the top of the Build tab."
        confirmLabel="Clear all"
        variant="danger"
        onConfirm={() => {
          clearAllBlocks()
          setClearAllOpen(false)
        }}
        onCancel={() => setClearAllOpen(false)}
      />

      <ScanPaperModal
        key={currentUser?.uid || 'signed-out'}
        open={scanOpen}
        uid={currentUser?.uid || ''}
        onClose={() => setScanOpen(false)}
        converting={importingDocument}
        // Pressing "Finish & Convert" after a full preview is the explicit
        // confirmation, so we run the import directly (no extra "replace?"
        // prompt) and convert every captured page together as one ordered
        // multi-page paper. Returns success so the scanner only releases its
        // saved session when the OCR actually landed.
        onConvert={(files) => runImportDocument(files)}
      />

      <ImportReviewScreen
        open={reviewingImport}
        sections={sections}
        pageImageUrls={reviewPageImages}
        context={{ subject: form.subject, grade: form.grade, topic: form.topic }}
        onPatchItem={patchReviewItem}
        onAddQuestion={handleAddReviewQuestion}
        onCropFigure={handleCropReviewFigure}
        onCleanFigure={handleCleanReviewFigure}
        onClose={closeImportReview}
        onDone={closeImportReview}
      />
    </div>
    {/* Outside .studio-v2 on purpose: that scope resets every <button>
        (no border, no fill, no padding), which strips the guide's own.
        The two shortcuts are offered on Home only. Both start a NEW paper,
        so from inside a paper they would replace the teacher's work; there
        the guide is the steps and nothing else. One overlay at a time: the
        guide closes before the next one opens, since both listen for
        Escape. */}
    <StudioGuide
      open={guide.open}
      onClose={guide.closeGuide}
      title={`How the ${cfg.studioName} works`}
      steps={ASSESSMENT_GUIDE_STEPS}
      primary={view === 'home' && !isEditing ? {
        label: 'Create with AI',
        note: 'Choose the class, subject and topics. You check the plan before anything is written.',
        onClick: () => { guide.closeGuide(); openCreatePaperFromHome() },
      } : undefined}
      secondary={view === 'home' && !isEditing ? {
        label: 'Start from a template',
        note: 'A ready-made layout with empty sections for your own questions.',
        onClick: () => { guide.closeGuide(); setTemplateOpen(true) },
      } : undefined}
    />
    </>
  )
}

/* ==================================================================
 * Sub-components live in ./studio/AssessmentBars, AssessmentHomeView,
 * AssessmentBuilderView, and AssessmentBlocks — imported above.
 * ================================================================== */
