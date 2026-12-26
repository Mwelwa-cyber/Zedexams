import { hasReadablePaperSource } from '../../../shared/utils/publishedPaperAssets'
import { isEmptyQuiz, gradeMismatch, classificationTitle } from '../lib/quizHealth'
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Search, Plus, Download, X, ChevronRight, ChevronDown, Sparkles,
  FileText, BookOpen, ListChecks, Check, FolderOpen,
  Eye, PencilLine, Clock, AlertTriangle,
  EyeOff, Layers, Trash2, SlidersHorizontal,
  CheckCircleIcon as CheckCircle, TrophyIcon as Trophy,
} from '../../../shared/components/icons'
import { isNativePlatform } from '../../../utils/runtime'
import { useNetworkStatus } from '../../../hooks/useNetworkStatus'
import { useFirestore } from '../../../hooks/useFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import Skeleton from '../../../shared/components/Skeleton'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { isExamOnly } from '../../../utils/quizClassification.js'
import { summarizeImportReview } from '../../../utils/importReviewSummary.js'
import {
  bulkDeletePaperWarning, deletePaperWarning, describeQuizPaperLink, unassignWarning,
} from '../lib/quizPaperLink.js'
import { checkQuizzes } from '../lib/quizPublishCheck.js'
import {
  classifyPatch, classifyToast, contentPublishPatch, contentUnpublishPatch,
  isListedExamOnly, isPastPaperQuiz, legacyClassificationPatch, matchesQuizTypeFilter,
  needsClassification, publishToast, quizListStatus, splitForClassify,
} from '../lib/contentQuizClassification.js'
import { SUBJECTS as CURRICULUM_SUBJECTS, PAPER_SUBJECTS, normalizeSubject } from '../../../config/curriculum'
import {
  PAPER_STATUSES, listAllPapersForAdmin, updatePaper, deletePaper, splitAssetsByRole,
} from '../../../utils/pastPapers'
import ImportReviewBadge from '../components/ImportReviewBadge'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'

// Three first-class content types share one admin home. Past papers are folded
// in as their own tab but stay out of the practice / exam-only choice: that is
// for our own quizzes, not the past-paper archive.
const TABS = [
  { id: 'quizzes',    label: 'Quizzes',     icon: ListChecks },
  { id: 'lessons',    label: 'Lessons',     icon: BookOpen },
  { id: 'pastpapers', label: 'Past Papers', icon: FileText },
]

const SUBJECT_COLORS = {
  English:             'bg-purple-100 text-purple-700',
  'Integrated Science':'bg-orange-100 text-orange-700',
  Mathematics:         'bg-blue-100   text-blue-700',
  'Social Studies':    'bg-teal-100   text-teal-700',
  'Expressive Art':    'bg-rose-100   text-rose-700',
  'Technology Studies':'bg-cyan-100   text-cyan-700',
  Cinyanja:            'bg-pink-100   text-pink-700',
  // legacy
  Science:             'bg-orange-100 text-orange-700',
  'Expressive Arts':   'bg-rose-100   text-rose-700',
  'Home Economics':    'bg-pink-100   text-pink-700',
}

const STATUS_CFG = {
  published: { label: 'Published', dot: 'bg-green-500',  pill: 'bg-green-100 text-green-700'   },
  pending:   { label: 'Waiting',   dot: 'bg-yellow-400', pill: 'bg-yellow-100 text-yellow-700' },
  draft:     { label: 'Draft',     dot: 'bg-gray-400',   pill: 'bg-gray-100 text-gray-600'     },
  archived:  { label: 'Archived',  dot: 'bg-slate-400',  pill: 'bg-slate-200 text-slate-700'   },
  rejected:  { label: 'Sent back', dot: 'bg-red-500',    pill: 'bg-red-100 text-red-600'       },
}

// Leading '' is the "all subjects" filter option; the rest is the
// learner catalogue, not a second copy of it.
const SUBJECTS = ['', ...PAPER_SUBJECTS.map((s) => s.label)]

const SORTS = [
  { id: 'code',   label: 'Topic code' },
  { id: 'recent', label: 'Recently edited' },
  { id: 'title',  label: 'Title A–Z' },
]

// How many rows are drawn before "Show more". Search and Select all still cover every row.
const ROWS_AT_ONCE = 50

const QUIZ_TYPES = [
  ['practice', 'Practice'],
  ['exam_only', 'Exam only'],
  ['from_past_paper', 'From past paper'],
  ['draft', 'Drafts'],
  ['pending', 'Waiting for approval'],
  ['unpublished', 'Not published'],
  ['unclassified', 'No type'],
]

const LS = {
  tab:     'zed:cl:tab',
  sort:    'zed:cl:sort',
  collapsed: 'zed:cl:collapsed',
}

// Shared surface + control styling. Softer than the old "sticker" look: white
// cards, hairline navy border, a whisper of shadow — orange is reserved for the
// one primary action so it reads as the call-to-action, not decoration.
const SOFT_CARD  = 'rounded-2xl border border-[#0F1B2D]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,27,45,0.05)]'
const SELECT_CLS = 'w-full sm:w-auto rounded-xl border border-[#0F1B2D]/15 bg-white px-3 py-2 text-sm font-bold text-[#0F1B2D] focus:border-[#D97757] focus:outline-none focus:ring-2 focus:ring-[#D97757]/20 transition'

// Tinted icon chips for the stat cards. The "warning" tone is also applied to
// the whole card so "Needs Review" stands out without shouting.
const STAT_TONES = {
  slate:   { chip: 'bg-[#0F1B2D]/[0.07] text-[#0F1B2D]' },
  green:   { chip: 'bg-emerald-100 text-emerald-700' },
  amber:   { chip: 'bg-amber-100 text-amber-700' },
  blue:    { chip: 'bg-blue-100 text-blue-700' },
  pink:    { chip: 'bg-pink-100 text-pink-700' },
  warning: { chip: 'bg-amber-200 text-amber-800', card: 'border-amber-300 bg-amber-50 shadow-[0_1px_2px_rgba(180,83,9,0.08)]' },
}

// ── helpers ────────────────────────────────────────────────────────────────
// Topics are often numbered in CBC style ("6.1 Building Africa Together").
// Parse the leading dotted code so a subject section reads top-to-bottom in
// curriculum order. Items without a code sort to the end of their group.
function parseTopicCode(item) {
  const src = item?.topic || item?.title || ''
  const m = String(src).match(/^\s*(\d+(?:\.\d+)+|\d+)(?=[\s.)–-]|$)/)
  return m ? m[1] : ''
}
function codeSortKey(code) {
  if (!code) return Number.POSITIVE_INFINITY
  return code.split('.').reduce((acc, n, i) => acc + (Number(n) || 0) / Math.pow(1000, i), 0)
}
function editedAt(item) {
  const ts = item?.updatedAt ?? item?.createdAt
  const d = ts?.toDate?.() ?? (ts ? new Date(ts) : null)
  return d && !Number.isNaN(d.getTime()) ? d.getTime() : 0
}
// Short "x ago" label for the card's last-updated line.
function relativeTime(item) {
  const t = editedAt(item)
  if (!t) return null
  const min = Math.floor((Date.now() - t) / 60000)
  if (min < 1)  return 'just now'
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24)  return `${hr}h ago`
  const d = Math.floor(hr / 24)
  if (d < 30)   return `${d}d ago`
  const mo = Math.floor(d / 30)
  if (mo < 12)  return `${mo}mo ago`
  return `${Math.floor(mo / 12)}y ago`
}
function paperSubjectLabel(p) {
  return CURRICULUM_SUBJECTS.find(s => s.id === p?.subject)?.label || p?.subject || 'Other'
}
function paperStoragePaths(p) {
  return [p.pdfPath, p.markSchemePath, ...((p.assets || []).map(a => a?.path))].filter(Boolean)
}
function sortItems(items, sortBy, tab) {
  const arr = [...items]
  if (sortBy === 'title') {
    arr.sort((a, b) => (a.title || '').localeCompare(b.title || ''))
  } else if (sortBy === 'recent') {
    arr.sort((a, b) => editedAt(b) - editedAt(a))
  } else if (tab === 'pastpapers') {
    // Past papers have no topic code — newest year first reads naturally.
    arr.sort((a, b) => (b.year || 0) - (a.year || 0) || (a.title || '').localeCompare(b.title || ''))
  } else {
    arr.sort((a, b) => {
      const ka = codeSortKey(parseTopicCode(a))
      const kb = codeSortKey(parseTopicCode(b))
      if (ka !== kb) return ka - kb
      return (a.title || '').localeCompare(b.title || '')
    })
  }
  return arr
}

// ── primitives ─────────────────────────────────────────────────────────────
function Pill({ children, color, title }) {
  return <span title={title} className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${color}`}>{children}</span>
}

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.draft
  return (
    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1.5 ${cfg.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

function Box({ checked, onClick, label }) {
  return (
    <button
      type="button"
      aria-label={label || 'Select'}
      aria-pressed={checked}
      onClick={onClick}
      className={`h-[18px] w-[18px] flex-shrink-0 grid place-items-center rounded-[5px] border-2 transition-colors ${
        checked ? 'bg-[#D97757] border-[#D97757]' : 'bg-white border-[#0F1B2D]/25 hover:border-[#D97757]'
      }`}
    >
      {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
    </button>
  )
}

// Three-dot glyph for the "More" trigger — no lucide MoreVertical in our set.
function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="12" cy="19" r="1.9" />
    </svg>
  )
}

function MenuItem({ onClick, danger, icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-bold transition-colors ${
        danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-[#FBF7EF]'
      }`}
    >
      {icon && <Icon as={icon} size="sm" className={danger ? 'text-red-500' : 'text-[#4A5A6E]'} />}
      <span className="flex-1">{children}</span>
    </button>
  )
}

// ── compact status banner ───────────────────────────────────────────────────
// Soft, low-profile alert: a tinted icon chip, a one-line title + short
// explanation, and a single action button on the right.
const BANNER_TONES = {
  info:    { wrap: 'border-sky-200 bg-sky-50',     chip: 'bg-sky-100 text-sky-700',     title: 'text-sky-900',   text: 'text-sky-700' },
  warning: { wrap: 'border-amber-200 bg-amber-50', chip: 'bg-amber-100 text-amber-700', title: 'text-amber-900', text: 'text-amber-700' },
}
function StatusBanner({ tone = 'info', icon, title, desc, action }) {
  const t = BANNER_TONES[tone] ?? BANNER_TONES.info
  return (
    <div className={`flex items-center gap-3 rounded-xl border ${t.wrap} px-3 py-2.5`}>
      <span className={`grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg ${t.chip}`}>
        <Icon as={icon} size="sm" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] font-black leading-tight ${t.title}`}>{title}</p>
        {desc && <p className={`mt-0.5 text-[11.5px] font-semibold leading-snug ${t.text}`}>{desc}</p>}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  )
}

// Long quizzes (EXAM_ONLY_QUESTION_THRESHOLD questions or more) are exam-only:
// they stay out of the learners' quiz list. The rule lives in
// utils/quizClassification.js, which the editor's Publish uses too.

// ── compact item card ─────────────────────────────────────────────────────
function Row({ tab, item, selected, onSelect, menuOpen, onMenu, actions, busy }) {
  const navigate = useNavigate()
  const id = item.id || item._id || ''
  const code = tab === 'pastpapers' ? '' : parseTopicCode(item)

  // type / status badges per tab
  let badges = null
  let meta = null
  let editTo = '/admin/content'
  let preview = null

  if (tab === 'quizzes') {
    const quizType = item.quizType
    const examOnly = isExamOnly(item)
    const qCount = item.questionCount
    const duration = item.durationMinutes || item.duration
    // The card reads the denormalised questionCount off the quiz doc, which can
    // drift to 0 while the questions subcollection (and passages) still hold
    // real content — a paper then looks empty and deletable when it isn't. When
    // the count is 0 but other signals say there IS content (a nonzero review
    // count, or embedded passages), flag it as "out of sync" instead of showing
    // a bare "0 Q". scripts/repair-quiz-passages-and-counts.mjs repairs these.
    const reviewSignal = Number(item.reviewCount) || 0
    const passageSignal = Number(item.passageCount) || 0
    const countOutOfSync =
      (Number(item.questionCount) || 0) === 0 && (reviewSignal > 0 || passageSignal > 0)
    const mismatch = gradeMismatch(item)
    editTo = id ? `/admin/quizzes/${id}/edit` : '/admin/content'
    preview = id ? { href: `/quiz/${id}`, label: item.isPublished ? 'Preview' : 'Test draft' } : null
    meta = [
      countOutOfSync ? 'Question count is wrong' : qCount == null ? '' : `${qCount} question${qCount === 1 ? '' : 's'}`,
      duration ? `${duration} min` : '',
    ].filter(Boolean).join(' · ')
    badges = (
      <>
        <StatusPill status={quizListStatus(item)} />
        {countOutOfSync && (
          <Pill color="bg-red-100 text-red-700" title="This quiz says it has 0 questions, but questions are still saved in it. Do not delete it. Open it with Edit to see them.">
            Not empty: open it first
          </Pill>
        )}
        {isEmptyQuiz(item) && (
          <Pill color="bg-red-100 text-red-700" title="This quiz holds no questions, so learners would open an empty paper. Re-import the paper or delete the quiz.">
            No questions
          </Pill>
        )}
        {mismatch && (
          <Pill color="bg-amber-100 text-amber-800" title={`The title says Grade ${mismatch.titleGrade} but the quiz is filed under Grade ${mismatch.fieldGrade}, so Grade ${mismatch.titleGrade} learners will not find it.`}>
            Grade mismatch
          </Pill>
        )}
        {isPastPaperQuiz(item) && <Pill color="bg-violet-100 text-violet-700" title="The Past Paper Studio made this quiz for a paper. Publishing it or taking it down here keeps it the paper's quiz.">Past paper</Pill>}
        {isListedExamOnly(item) && <Pill color="bg-amber-100 text-amber-700">Exam-only</Pill>}
        {quizType === 'practice' && !examOnly && <Pill color="bg-green-100 text-green-700">Practice</Pill>}
        {needsClassification(item) && <Pill color="bg-amber-100 text-amber-800" title="No learner list shows this quiz until it is marked Practice or Exam-only.">No type</Pill>}
        {item.isDemo && <Pill color="bg-sky-100 text-sky-700">Demo</Pill>}
        {item.sourcePastPaperId && !isPastPaperQuiz(item) && <Pill color="bg-violet-100 text-violet-700">From paper</Pill>}
        <ImportReviewBadge record={item} />
      </>
    )
  } else if (tab === 'lessons') {
    const status = item.status ?? (item.isPublished ? 'published' : 'draft')
    editTo = id ? `/admin/lessons/${id}/edit` : '/admin/content'
    meta = item.topic && !code ? item.topic : null
    badges = <StatusPill status={status} />
  } else {
    // pastpapers
    const status = item.status || PAPER_STATUSES.DRAFT
    const ms = splitAssetsByRole(item.assets).markScheme.length > 0 || item.markSchemePath
    editTo = id ? `/admin/papers/${id}/edit` : '/admin/content'
    preview = id ? { href: `/papers/${id}`, label: 'Preview' } : null
    badges = (
      <>
        {item.year && <Pill color="bg-blue-100 text-blue-700">{item.year}</Pill>}
        {item.paperNumber && <Pill color="bg-gray-100 text-gray-600">Paper {item.paperNumber}</Pill>}
        <StatusPill status={status} />
        {!hasReadablePaperSource(item) && (
          <Pill color="bg-red-100 text-red-700" title="This paper has no file a learner could open. It cannot be published until one is uploaded.">
            No file
          </Pill>
        )}
        <Pill color={ms ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-400'}>
          {ms ? '✓ Mark scheme' : 'No scheme'}
        </Pill>
      </>
    )
  }

  const title = item.title || (tab === 'pastpapers' ? `${paperSubjectLabel(item)} ${item.year || ''}`.trim() : 'Untitled')
  const grade = item.grade ? `Grade ${item.grade}` : null
  const subject = tab === 'pastpapers' ? paperSubjectLabel(item) : item.subject
  const updated = relativeTime(item)

  // small visible action buttons — Preview, Edit, More (everything else lives
  // in the More menu so the card stays uncluttered)
  const btnBase = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-bold transition'

  return (
    <div
      className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
        selected
          ? 'bg-[#FFF4EA] ring-2 ring-[#D97757]/60'
          : 'bg-white ring-1 ring-[#0F1B2D]/[0.06] hover:ring-[#0F1B2D]/15'
      }`}
    >
      <span className={selected ? 'opacity-100' : 'opacity-40 group-hover:opacity-100 transition-opacity'}>
        <Box checked={selected} onClick={e => onSelect(id, e.shiftKey)} label={`Select ${title}`} />
      </span>

      <div className="flex-1 min-w-0">
        {/* line 1 — code + title + status badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          {code && (
            <span className="font-mono text-[10.5px] font-bold text-gray-500 bg-[#F4F0E7] border border-[#0F1B2D]/10 rounded-md px-1.5 py-px flex-shrink-0">
              {code}
            </span>
          )}
          <span className="font-extrabold text-[#0F1B2D] text-[13.5px] leading-tight truncate max-w-full sm:max-w-[300px]" title={title}>
            {title}
          </span>
          {badges}
        </div>
        {/* line 2 — subject · grade · questions · updated */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {subject && <Pill color={SUBJECT_COLORS[subject] ?? 'bg-gray-100 text-gray-700'}>{subject}</Pill>}
          {grade && <Pill color="bg-indigo-100 text-indigo-700">{grade}</Pill>}
          {meta && <span className="text-[11px] font-semibold text-gray-400">{meta}</span>}
          {updated && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-400">
              <Icon as={Clock} size="xs" /> {updated}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        {preview && (
          <a
            href={preview.href}
            // The Android app has no tabs: there the page opens in place.
            onClick={isNativePlatform() ? (e) => { e.preventDefault(); navigate(preview.href) } : undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`${btnBase} border border-[#0F1B2D]/12 bg-white text-[#4A5A6E] hover:bg-[#FBF7EF]`}
            title={preview.label}
          >
            <Icon as={Eye} size="sm" /><span className="hidden sm:inline">{preview.label}</span>
          </a>
        )}
        <Link
          to={editTo}
          aria-disabled={!id}
          className={`${btnBase} bg-[#F8EADF] text-[#A3422E] hover:brightness-95`}
        >
          <Icon as={PencilLine} size="sm" /><span className="hidden sm:inline">Edit</span>
        </Link>
        <div className="relative">
          <button
            type="button"
            onClick={() => onMenu(menuOpen ? null : id)}
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="grid h-8 w-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 transition"
          >
            <DotsIcon />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 top-[calc(100%+4px)] z-50 min-w-[200px] rounded-xl border border-[#0F1B2D]/10 bg-white p-1.5 shadow-[0_12px_34px_rgba(15,27,45,0.16)]">
              {tab === 'quizzes' && (
                <>
                  {!item.isPublished && (
                    <MenuItem icon={CheckCircle} onClick={() => { onMenu(null); actions.publish(item) }}>Publish</MenuItem>
                  )}
                  {item.isPublished && (
                    <MenuItem icon={EyeOff} onClick={() => { onMenu(null); actions.unassign(item) }}>Take down</MenuItem>
                  )}
                  {/* A past paper's quiz is the paper's quiz, not Practice or Exam-only. */}
                  {!isPastPaperQuiz(item) && (
                    <MenuItem icon={Layers} onClick={() => { onMenu(null); actions.classify(item) }}>Practice or exam-only</MenuItem>
                  )}
                  <div className="my-1 h-px bg-gray-100" />
                  <MenuItem icon={Trash2} danger onClick={() => { onMenu(null); actions.remove(item) }}>Delete</MenuItem>
                </>
              )}
              {tab === 'lessons' && (
                <>
                  <MenuItem icon={item.isPublished ? EyeOff : CheckCircle} onClick={() => { onMenu(null); actions.togglePublish(item) }}>
                    {item.isPublished ? 'Unpublish' : 'Publish'}
                  </MenuItem>
                  <div className="my-1 h-px bg-gray-100" />
                  <MenuItem icon={Trash2} danger onClick={() => { onMenu(null); actions.remove(item) }}>Delete</MenuItem>
                </>
              )}
              {tab === 'pastpapers' && (
                <>
                  {item.pdfPath && (
                    <MenuItem icon={Sparkles} onClick={() => { onMenu(null); actions.convert(item) }}>
                      {busy === item.id ? 'Converting…' : 'Convert to quiz'}
                    </MenuItem>
                  )}
                  <MenuItem icon={item.status === 'published' ? EyeOff : CheckCircle} onClick={() => { onMenu(null); actions.togglePublish(item) }}>
                    {item.status === 'published' ? 'Unpublish' : 'Publish'}
                  </MenuItem>
                  <div className="my-1 h-px bg-gray-100" />
                  <MenuItem icon={Trash2} danger onClick={() => { onMenu(null); actions.remove(item) }}>Delete</MenuItem>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────
export default function ManageContent() {
  const {
    getAllLessons, updateLesson, deleteLesson,
    getAllQuizzes, updateQuiz, deleteQuiz,
    createQuiz, saveQuestions, getQuestions,
  } = useFirestore()
  const toast = useToast()
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  // The tab, search, filters and sort live in the address, so coming back from
  // the editor finds the list as it was left.
  const [params, setParams] = useSearchParams()
  const setParam = useCallback((changes) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key)
      return next
    }, { replace: true })
  }, [setParams])
  const [lastTab] = useState(() => { try { return localStorage.getItem(LS.tab) } catch { return null } })
  const [lastSort] = useState(() => { try { return localStorage.getItem(LS.sort) } catch { return null } })
  const tab = [params.get('tab'), lastTab].find(id => TABS.some(t => t.id === id)) || 'quizzes'
  const sortBy = [params.get('sort'), lastSort].find(id => SORTS.some(x => x.id === id)) || 'code'
  const gradeF = params.get('grade') || ''
  const subjectF = params.get('subject') || ''
  const quizTypeF = QUIZ_TYPES.some(([id]) => id === params.get('type')) ? params.get('type') : ''
  const paperStatusF = params.get('status') || ''
  const needsReviewOnly = params.get('review') === '1'
  const setTab = id => setParam({ tab: id, type: '', status: '', review: '' })
  const [search, setSearch] = useState(() => params.get('q') || '')
  const debouncedSearch = useDebouncedValue(search, 200)
  const savedSearch = params.get('q') || ''
  useEffect(() => {
    const typed = debouncedSearch.trim()
    if (typed !== savedSearch) setParam({ q: typed })
  }, [debouncedSearch, savedSearch, setParam])

  const [lessons, setLessons] = useState([])
  const [quizzes, setQuizzes] = useState([])
  const [papers,  setPapers]  = useState([])
  const [failed, setFailed]   = useState({})      // which lists could not be read
  const [loading, setLoading] = useState(true)
  const [filtersOpen, setFiltersOpen] = useState(false) // phones only

  // UI state
  const [collapsed, setCollapsed] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(LS.collapsed) || '[]')) } catch { return new Set() }
  })
  const [selected, setSelected] = useState(() => new Set())
  const [openMenu, setOpenMenu] = useState(null)
  // Escape, and so the phone's Back button, closes the row menu.
  useEffect(() => {
    if (!openMenu) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openMenu])
  const [classifyMode, setClassifyMode] = useState(false)
  const lastIndexRef = useRef(null)

  // Action state
  const [deleting, setDeleting]   = useState(null)
  const [migrating, setMigrating] = useState(false)
  const [converting, setConverting] = useState(null)
  const [bulkBusy, setBulkBusy]   = useState(false)
  const online = useNetworkStatus()
  const [pendingDelete, setPendingDelete] = useState(null)   // { kind, item }
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false)
  // { quiz, link } — set when Unassign would break a past paper's quiz.
  const [pendingUnassign, setPendingUnassign] = useState(null)
  // Quizzes the last Publish left as they were, with the reason for each.
  const [notPublished, setNotPublished] = useState([])

  const tryAgain = 'Check your connection and try again.'

  // persistence
  useEffect(() => { try { localStorage.setItem(LS.tab, tab) } catch {} }, [tab])
  useEffect(() => { try { localStorage.setItem(LS.sort, sortBy) } catch {} }, [sortBy])
  useEffect(() => { try { localStorage.setItem(LS.collapsed, JSON.stringify([...collapsed])) } catch {} }, [collapsed])

  // reset transient state on tab change
  useEffect(() => { setSelected(new Set()); setClassifyMode(false); setNotPublished([]); lastIndexRef.current = null }, [tab])

  const load = useCallback(async () => {
    setLoading(true)
    const strict = { throwOnError: true }
    const reads = await Promise.allSettled([
      getAllLessons(undefined, strict),
      getAllQuizzes(undefined, strict),
      listAllPapersForAdmin({ limit: 500 }),
    ])
    const [l, q, p] = reads
    // A paper's quiz can carry the subject's code ("english"); it belongs under "English".
    const named = rows => rows.map(row => ({ ...row, subject: normalizeSubject(row.subject) }))
    if (l.status === 'fulfilled') setLessons(named(l.value))
    if (q.status === 'fulfilled') setQuizzes(named(q.value))
    if (p.status === 'fulfilled') setPapers(p.value)
    else console.warn('[ManageContent] papers list failed', p.reason)
    setFailed({
      lessons: l.status === 'rejected',
      quizzes: q.status === 'rejected',
      // An empty answer beside two failed reads is a missing connection, not an empty archive.
      pastpapers: p.status === 'rejected' || (p.value.length === 0 && q.status === 'rejected'),
    })
    setLoading(false)
  }, [getAllLessons, getAllQuizzes])
  useEffect(() => { load() }, [load])

  // ── Legacy migration (the "needs classification" banner) ────────────────
  // A past paper's quiz is already classified (as the paper's quiz) and is left out.
  const legacyQuizzes = quizzes.filter(needsClassification)

  async function migrateLegacyQuizzes() {
    if (!legacyQuizzes.length) return
    setMigrating(true)
    try {
      await Promise.all(
        legacyQuizzes.map(q => updateQuiz(q.id, legacyClassificationPatch(q)))
      )
      setQuizzes(qs => qs.map(q => (needsClassification(q) ? { ...q, ...legacyClassificationPatch(q) } : q)))
      toast.success(`${legacyQuizzes.length} quiz${legacyQuizzes.length === 1 ? '' : 'zes'} given a type.`)
    } catch {
      toast.error(`Some quizzes were not changed. ${tryAgain}`)
    } finally {
      setMigrating(false)
    }
  }

  // ── Quiz actions ────────────────────────────────────────────────────────
  // Publishing classifies automatically, by the one rule the Quiz Editor uses
  // too (utils/quizClassification.js): short quizzes join the practice
  // library, long ones (≥ 50 Q) become exam-only, and a past paper's quiz
  // stays the paper's quiz.

  // Nothing goes live from here unchecked: the questions are read and put
  // through the editor's own checks first (lib/quizPublishCheck.js).
  async function checkThenPublish(targets) {
    const { ready, blocked } = await checkQuizzes(targets, id => getQuestions(id, { strict: true }))
    const writes = await Promise.allSettled(ready.map(q => updateQuiz(q.id, contentPublishPatch(q))))
    const done = new Set(ready.filter((_, i) => writes[i].status === 'fulfilled').map(q => q.id))
    ready.filter(q => !done.has(q.id)).forEach(quiz => blocked.push({ quiz, reason: `It could not be saved. ${tryAgain}` }))
    setQuizzes(qs => qs.map(q => done.has(q.id) ? { ...q, ...contentPublishPatch(q) } : q))
    setNotPublished(blocked)
    return { published: done.size, blocked }
  }

  async function publishQuiz(quiz) {
    if (bulkBusy) return
    setBulkBusy(true)
    try {
      const { blocked } = await checkThenPublish([quiz])
      if (blocked.length) toast.error(`“${quiz.title || 'Untitled'}” was not published. ${blocked[0].reason}`)
      else toast.success(publishToast(contentPublishPatch(quiz)))
    } finally { setBulkBusy(false) }
  }

  // Unassigning writes `isPublished: false`, and BOTH read clauses on
  // `quizzes/{id}` require it — so a quiz a past paper links to stops being
  // readable by every learner, paid included, while the paper goes on
  // advertising it. Ask first in that case; an ordinary practice quiz is
  // unaffected and still unassigns in one click.
  function requestUnassign(quiz) {
    const link = describeQuizPaperLink(quiz, papers)
    if (link.linked) { setPendingUnassign({ quiz, link }); return }
    unassignQuiz(quiz)
  }

  async function unassignQuiz(quiz) {
    setPendingUnassign(null)
    // A past paper's quiz keeps its type, so publishing it again brings it back
    // as the paper's quiz (shared rule, utils/quizClassification.js).
    const patch = contentUnpublishPatch(quiz)
    try {
      // unpublishedAt: the notes import must not replace a quiz taken off by hand.
      await updateQuiz(quiz.id, { ...patch, unpublishedAt: new Date() })
      setQuizzes(qs => qs.map(q => q.id === quiz.id ? { ...q, ...patch } : q))
      toast.success('The quiz is taken down. Learners can no longer open it.')
    } catch {
      toast.error(`The quiz could not be taken down. ${tryAgain}`)
    }
  }

  // ── Lesson actions ──────────────────────────────────────────────────────
  async function toggleLessonPublish(lesson) {
    const next = !lesson.isPublished
    try {
      // unpublishedAt: the notes import must not publish a note taken off by hand.
      await updateLesson(lesson.id, { isPublished: next, status: next ? 'published' : 'draft', ...(next ? {} : { unpublishedAt: new Date() }) })
      setLessons(ls => ls.map(l => l.id === lesson.id ? { ...l, isPublished: next, status: next ? 'published' : 'draft' } : l))
      toast.success(next ? 'The lesson is published.' : 'The lesson is taken down.')
    } catch {
      toast.error(`The lesson could not be ${next ? 'published' : 'taken down'}. ${tryAgain}`)
    }
  }

  // ── Past paper actions ──────────────────────────────────────────────────
  //
  // NOTE — publishing is NOT gated on the paper having a source. #2193 added
  // such a guard, because at the time an unlabelled paper was invisible to
  // learners and "publish" was therefore a silent no-op. That visibility gate
  // has since been reverted (it emptied the archive), so an unlabelled paper
  // publishes and shows normally, carrying an "Unlabelled" badge. Keeping the
  // guard would now block publishing for a reason that no longer exists.
  //
  // It IS gated on the paper having a file a learner can open, as bulk publish
  // and the Studio's publish() are.
  async function togglePaperPublish(paper) {
    const next = paper.status === 'published' ? PAPER_STATUSES.DRAFT : PAPER_STATUSES.PUBLISHED
    if (next === PAPER_STATUSES.PUBLISHED && !hasReadablePaperSource(paper)) {
      toast.error('This paper has no file to open. Upload one before publishing.')
      return
    }
    try {
      await updatePaper(paper.id, { status: next })
      setPapers(ps => ps.map(p => p.id === paper.id ? { ...p, status: next } : p))
      toast.success(next === PAPER_STATUSES.PUBLISHED ? 'The paper is published.' : 'The paper is taken down.')
    } catch {
      toast.error(`The paper could not be ${next === PAPER_STATUSES.PUBLISHED ? 'published' : 'taken down'}. ${tryAgain}`)
    }
  }

  async function convertPaper(paper) {
    if (converting) return
    setConverting({ id: paper.id, title: paper.title, step: 'Reading the paper…' })
    try {
      // Fetched only when used: it brings the whole document importer with it.
      const { convertPaperToQuizDraft } = await import('../../../utils/paperToQuizConverter')
      const result = await convertPaperToQuizDraft({
        paper, uid: currentUser?.uid, createQuiz, saveQuestions,
        onProgress: ({ step }) => setConverting({ id: paper.id, title: paper.title, step }),
      })
      toast.success(`Made a draft quiz with ${result.questionCount} question${result.questionCount === 1 ? '' : 's'}. Opening it…`)
      setTimeout(() => navigate(`/admin/quizzes/${result.quizId}/edit`), 800)
    } catch (err) {
      console.warn('[ManageContent] convert failed', err)
      toast.error(`No quiz was made from this paper. ${tryAgain}`)
    } finally {
      setConverting(null)
    }
  }

  // ── Delete (single) ─────────────────────────────────────────────────────
  function requestDelete(kind, item) {
    if (deleting) return
    setPendingDelete({ kind, item })
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const { kind, item } = pendingDelete
    setDeleting(item.id)
    try {
      if (kind === 'quiz')   { await deleteQuiz(item.id);   setQuizzes(qs => qs.filter(q => q.id !== item.id)) }
      if (kind === 'lesson') { await deleteLesson(item.id); setLessons(ls => ls.filter(l => l.id !== item.id)) }
      if (kind === 'paper')  { await deletePaper(item.id, paperStoragePaths(item)); setPapers(ps => ps.filter(p => p.id !== item.id)) }
      toast.success(`“${item.title || 'Untitled'}” is deleted.`)
    } catch {
      toast.error(`“${item.title || 'Untitled'}” could not be deleted. ${tryAgain}`)
    } finally {
      setDeleting(null)
      setPendingDelete(null)
    }
  }

  // ── Bulk actions ────────────────────────────────────────────────────────
  function clearSelection() { setSelected(new Set()); setClassifyMode(false); lastIndexRef.current = null }

  // Per-item "Classify": select just this quiz and open the classify chooser
  // in the bulk bar so the admin can tag it Practice or Exam-only.
  function classifyItem(item) {
    setSelected(new Set([item.id]))
    setClassifyMode(true)
  }

  // A past paper's quiz in the selection is skipped, never turned into
  // Practice or Exam-only, and the toast says how many were kept.
  async function bulkClassify(type) {
    if (!active.length) return
    const { targets, skipped } = splitForClassify(quizzes, new Set(activeIds))
    const patch = classifyPatch(type)
    const done = new Set(targets.map(q => q.id))
    setBulkBusy(true)
    try {
      await Promise.all(targets.map(q => updateQuiz(q.id, patch)))
      setQuizzes(qs => qs.map(q => done.has(q.id) ? { ...q, ...patch } : q))
      toast[targets.length ? 'success' : 'info'](classifyToast({ classified: targets.length, skipped: skipped.length, type }))
      clearSelection()
    } catch {
      toast.error(`Some quizzes were not changed. ${tryAgain}`)
    } finally { setBulkBusy(false) }
  }

  // Bulk actions touch only the ticked rows the list is showing. Rows ticked
  // before a search hid them are left alone.
  async function bulkPublish() {
    setBulkBusy(true)
    try {
      let published = 0
      let left = 0
      if (tab === 'quizzes') {
        const result = await checkThenPublish(active.filter(q => !q.isPublished))
        published = result.published
        left = result.blocked.length
      } else {
        const waiting = active.filter(x => (tab === 'lessons' ? !x.isPublished : x.status !== 'published'))
        // Same rule as the Studio's publish(): a paper with nothing to open must
        // not go live (it would list in the archive and be blank to learners).
        const targets = tab === 'lessons' ? waiting : waiting.filter(hasReadablePaperSource)
        const writes = await Promise.allSettled(targets.map(x => (tab === 'lessons'
          ? updateLesson(x.id, { isPublished: true, status: 'published' })
          : updatePaper(x.id, { status: PAPER_STATUSES.PUBLISHED }))))
        const done = new Set(targets.filter((_, i) => writes[i].status === 'fulfilled').map(x => x.id))
        const mark = patch => list => list.map(x => done.has(x.id) ? { ...x, ...patch } : x)
        if (tab === 'lessons') setLessons(mark({ isPublished: true, status: 'published' }))
        else setPapers(mark({ status: PAPER_STATUSES.PUBLISHED }))
        published = done.size
        left = waiting.length - done.size
        setNotPublished(waiting.filter(x => !done.has(x.id)).map(quiz => ({
          quiz, reason: targets.includes(quiz) ? `It could not be saved. ${tryAgain}` : 'It has no file to open.',
        })))
      }
      if (published) toast.success(`${published} published.${left ? ` ${left} not published, see the list.` : ''}`)
      else if (left) toast.error(`Nothing was published. See why in the list.`)
      else toast.info('They were all published already.')
      clearSelection()
    } finally { setBulkBusy(false) }
  }

  async function confirmBulkDelete() {
    const targets = active
    setBulkBusy(true)
    try {
      const writes = await Promise.allSettled(targets.map(x => (
        tab === 'quizzes' ? deleteQuiz(x.id)
          : tab === 'lessons' ? deleteLesson(x.id)
            : deletePaper(x.id, paperStoragePaths(x)))))
      const gone = new Set(targets.filter((_, i) => writes[i].status === 'fulfilled').map(x => x.id))
      const drop = list => list.filter(x => !gone.has(x.id))
      if (tab === 'quizzes') setQuizzes(drop)
      else if (tab === 'lessons') setLessons(drop)
      else setPapers(drop)
      const left = targets.length - gone.size
      if (left) toast.error(`${gone.size} deleted. ${left} could not be deleted. ${tryAgain}`)
      else toast.success(`${gone.size} deleted.`)
      clearSelection()
    } finally { setBulkBusy(false); setPendingBulkDelete(false) }
  }

  // ── Filtering ───────────────────────────────────────────────────────────
  const needle = debouncedSearch.toLowerCase().trim()

  const filteredQuizzes = useMemo(() => quizzes.filter(q => {
    const matchesType = matchesQuizTypeFilter(q, quizTypeF)
    const matchesNeedsReview = !needsReviewOnly || summarizeImportReview(q).needsReview
    return (
      (!gradeF   || q.grade === gradeF) &&
      (!subjectF || q.subject === subjectF) &&
      matchesType && matchesNeedsReview &&
      (!needle   || q.title?.toLowerCase().includes(needle) || q.subject?.toLowerCase().includes(needle) || q.topic?.toLowerCase().includes(needle))
    )
  }), [quizzes, quizTypeF, needsReviewOnly, gradeF, subjectF, needle])

  const filteredLessons = useMemo(() => lessons.filter(l => (
    (!gradeF   || l.grade === gradeF) &&
    (!subjectF || l.subject === subjectF) &&
    (!needle   || l.title?.toLowerCase().includes(needle) || l.subject?.toLowerCase().includes(needle) || l.topic?.toLowerCase().includes(needle))
  )), [lessons, gradeF, subjectF, needle])

  const filteredPapers = useMemo(() => papers.filter(p => {
    const label = paperSubjectLabel(p)
    return (
      (!gradeF   || String(p.grade) === gradeF) &&
      (!subjectF || label === subjectF) &&
      (!paperStatusF || (p.status || PAPER_STATUSES.DRAFT) === paperStatusF) &&
      (!needle   || p.title?.toLowerCase().includes(needle) || label.toLowerCase().includes(needle) || String(p.year || '').includes(needle))
    )
  }), [papers, gradeF, subjectF, paperStatusF, needle])

  const filtered = tab === 'quizzes' ? filteredQuizzes : tab === 'lessons' ? filteredLessons : filteredPapers

  // group by subject (sorted within group)
  const groups = useMemo(() => {
    const subjectOf = (it) => tab === 'pastpapers' ? paperSubjectLabel(it) : (it.subject || 'Other')
    const map = new Map()
    for (const it of filtered) {
      const s = subjectOf(it) || 'Other'
      if (!map.has(s)) map.set(s, [])
      map.get(s).push(it)
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([s, arr]) => [s, sortItems(arr, sortBy, tab)])
  }, [filtered, sortBy, tab])

  // flat display order for shift-range selection + select-all
  const orderedIds = useMemo(() => groups.flatMap(([, arr]) => arr.map(i => i.id)), [groups])
  const idIndex = useMemo(() => new Map(orderedIds.map((id, i) => [id, i])), [orderedIds])

  // The ticked rows a bulk action will touch, in the order they are listed.
  const active = useMemo(() => groups.flatMap(([, arr]) => arr).filter(i => selected.has(i.id)), [groups, selected])
  const activeIds = active.map(i => i.id)
  const hiddenTicked = selected.size - active.length

  // Rows drawn so far, counted across the open subjects.
  const openRows = useMemo(
    () => groups.flatMap(([subject, arr]) => (collapsed.has(subject) ? [] : arr)),
    [groups, collapsed],
  )
  const { shown, more } = useShowMore(openRows, ROWS_AT_ONCE, [tab, needle, gradeF, subjectF, quizTypeF, paperStatusF, needsReviewOnly, sortBy].join('|'))
  const shownIds = useMemo(() => new Set(shown.map(i => i.id)), [shown])

  // ── Selection ───────────────────────────────────────────────────────────
  const onSelect = useCallback((id, shiftKey) => {
    setSelected(prev => {
      const next = new Set(prev)
      const idx = idIndex.get(id)
      if (shiftKey && lastIndexRef.current != null && idx != null) {
        const [lo, hi] = lastIndexRef.current < idx ? [lastIndexRef.current, idx] : [idx, lastIndexRef.current]
        for (let i = lo; i <= hi; i++) next.add(orderedIds[i])
      } else {
        next.has(id) ? next.delete(id) : next.add(id)
      }
      lastIndexRef.current = idx
      return next
    })
  }, [idIndex, orderedIds])

  const allSelected = orderedIds.length > 0 && orderedIds.every(id => selected.has(id))
  function toggleSelectAll() {
    setSelected(prev => {
      if (allSelected) return new Set([...prev].filter(id => !idIndex.has(id)))
      return new Set([...prev, ...orderedIds])
    })
  }
  function toggleGroup(items) {
    setSelected(prev => {
      const next = new Set(prev)
      const all = items.every(i => next.has(i.id))
      items.forEach(i => all ? next.delete(i.id) : next.add(i.id))
      return next
    })
  }
  function toggleCollapse(subject) {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(subject) ? next.delete(subject) : next.add(subject)
      return next
    })
  }

  // ── Stats ───────────────────────────────────────────────────────────────
  const totalNeedsReview = useMemo(
    () => quizzes.filter(q => summarizeImportReview(q).needsReview).length,
    [quizzes],
  )

  const stats = useMemo(() => {
    if (tab === 'quizzes') return [
      { label: 'Total',       value: quizzes.length, icon: Layers,        tone: 'slate' },
      { label: 'Practice',    value: quizzes.filter(q => q.quizType === 'practice' && !isExamOnly(q)).length, icon: PencilLine, tone: 'green' },
      { label: 'Exam-only',   value: quizzes.filter(isListedExamOnly).length, icon: Trophy, tone: 'amber' },
      { label: 'Needs review', value: totalNeedsReview, icon: AlertTriangle, tone: 'warning' },
    ]
    if (tab === 'lessons') return [
      { label: 'Total',       value: lessons.length, icon: Layers, tone: 'slate' },
      { label: 'Published',   value: lessons.filter(l => l.isPublished).length, icon: CheckCircle, tone: 'green' },
      { label: 'Not published', value: lessons.filter(l => !l.isPublished).length, icon: EyeOff, tone: 'pink' },
    ]
    return [
      { label: 'Total',     value: papers.length, icon: Layers, tone: 'slate' },
      { label: 'Published', value: papers.filter(p => p.status === 'published').length, icon: CheckCircle, tone: 'green' },
      { label: 'Drafts',    value: papers.filter(p => (p.status || 'draft') !== 'published').length, icon: PencilLine, tone: 'amber' },
    ]
  }, [tab, quizzes, lessons, papers, totalNeedsReview])

  const needsReviewCount = useMemo(() => quizzes.reduce((count, q) => {
    if (!summarizeImportReview(q).needsReview) return count
    if (gradeF && q.grade !== gradeF) return count
    if (subjectF && q.subject !== subjectF) return count
    if (needle && !(q.title?.toLowerCase().includes(needle) || q.subject?.toLowerCase().includes(needle))) return count
    return count + 1
  }, 0), [quizzes, gradeF, subjectF, needle])

  // Both are declared filters on the canonical ladder, with their product
  // reasons recorded in FEATURE_GRADE_RESTRICTIONS.
  const gradeOptions = (tab === 'pastpapers'
    ? gradesForFeature('past-papers')
    : gradesForFeature('learner-catalogue')
  ).map((g) => gradeNumberOf(g.code))
  const filterCount = [gradeF, subjectF, quizTypeF, paperStatusF, needsReviewOnly].filter(Boolean).length
  const hasFilters = search || filterCount > 0
  const counts = { quizzes: quizzes.length, lessons: lessons.length, pastpapers: papers.length }

  // Resolved even when the dialog is closed — `unassignWarning` is total, and
  // reading the copy from one place keeps the three props in step.
  const unassignCopy = unassignWarning(pendingUnassign?.link)

  const itemWord = n => (tab === 'pastpapers' ? 'past paper' : tab === 'lessons' ? 'lesson' : 'quiz') + (n === 1 ? '' : tab === 'quizzes' ? 'zes' : 's')

  const rowActions = {
    publish: publishQuiz,
    unassign: requestUnassign,
    classify: classifyItem,
    togglePublish: tab === 'lessons' ? toggleLessonPublish : togglePaperPublish,
    convert: convertPaper,
    remove: item => requestDelete(tab === 'quizzes' ? 'quiz' : tab === 'lessons' ? 'lesson' : 'paper', item),
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Content Library" noIndex />

      {/* Single-delete confirm */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete?.kind === 'quiz' ? 'Delete this quiz?'
            : pendingDelete?.kind === 'lesson' ? 'Delete this lesson?'
              : 'Delete this past paper?'
        }
        message={
          pendingDelete?.kind === 'quiz'
            ? <>You're about to delete <strong className="theme-text">"{pendingDelete?.item?.title}"</strong> and all its questions. {deletePaperWarning(pendingDelete?.item, papers)} This cannot be undone.</>
            : <>You're about to delete <strong className="theme-text">"{pendingDelete?.item?.title}"</strong>. This cannot be undone.</>
        }
        confirmLabel="Delete"
        variant="danger"
        loading={Boolean(deleting) && pendingDelete?.item?.id === deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      {/* Unassign-a-paper's-quiz confirm. Not `danger` — the write is
          reversible by publishing again; what it needs is to be READ, because
          the damage it does is invisible from this screen. */}
      <ConfirmDialog
        open={Boolean(pendingUnassign)}
        title={unassignCopy.title}
        message={unassignCopy.message}
        confirmLabel={unassignCopy.confirmLabel}
        variant="primary"
        onConfirm={() => pendingUnassign && unassignQuiz(pendingUnassign.quiz)}
        onCancel={() => setPendingUnassign(null)}
      />

      {/* Bulk-delete confirm */}
      <ConfirmDialog
        open={pendingBulkDelete}
        title={`Delete ${active.length} ${itemWord(active.length)}?`}
        message={(
          <>
            {active.slice(0, 3).map(i => `“${i.title || 'Untitled'}”`).join(', ')}
            {active.length > 3 ? ` and ${active.length - 3} more` : ''}.{' '}
            {tab === 'quizzes' && bulkDeletePaperWarning(active, papers)} This cannot be undone.
          </>
        )}
        confirmLabel={`Delete ${active.length}`}
        variant="danger"
        loading={bulkBusy}
        onConfirm={confirmBulkDelete}
        onCancel={() => setPendingBulkDelete(false)}
      />

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <span className="admin-game-eyebrow">Library</span>
          <h1 className="admin-game-display text-[#0F1B2D] mt-1 flex items-center gap-2.5" style={{ fontSize: 30 }}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#F8EADF] text-[#A3422E]">
              <Icon as={FolderOpen} size="md" />
            </span>
            Content Library
          </h1>
          <p className="text-sm text-[#4A5A6E] mt-1.5 font-semibold">Manage quizzes, lessons, past papers, and published learning content.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
          <Button as={Link} to="/admin/quizzes/new?mode=ai" variant="primary" size="md" className="w-full sm:w-auto" leadingIcon={<Icon as={Sparkles} size="sm" />}>AI Quiz</Button>
          <Button as={Link} to="/admin/quizzes/new?mode=import" variant="secondary" size="md" className="w-full sm:w-auto" leadingIcon={<Icon as={Download} size="sm" />}>Import Word/PDF</Button>
          <Button as={Link} to="/admin/quizzes/new" variant="secondary" size="md" className="w-full sm:w-auto" leadingIcon={<Icon as={Plus} size="sm" />}>Manual Quiz</Button>
          <Button as={Link} to="/admin/lessons/new" variant="secondary" size="md" className="w-full sm:w-auto" leadingIcon={<Icon as={BookOpen} size="sm" />}>Lesson</Button>
          <Button as={Link} to="/admin/papers/new" variant="secondary" size="md" className="w-full sm:w-auto" leadingIcon={<Icon as={FileText} size="sm" />}>Past Paper</Button>
        </div>
      </div>

      {/* Tabs — segmented control. Active = white pill on a soft track, not a
          bright fill, so it reads professional. */}
      <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-[#0F1B2D]/[0.05] p-1">
        {TABS.map(t => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition-all ${
                active
                  ? 'bg-white text-[#0F1B2D] shadow-[0_1px_3px_rgba(15,27,45,0.12)]'
                  : 'text-[#4A5A6E] hover:text-[#0F1B2D]'
              }`}
            >
              <Icon as={t.icon} size="sm" className={active ? 'text-[#D97757]' : ''} /> {t.label}
              <span className={`ml-0.5 rounded-full px-1.5 text-[11px] font-black ${active ? 'bg-[#F8EADF] text-[#A3422E]' : 'bg-[#0F1B2D]/8 text-[#4A5A6E]'}`}>
                {failed[t.id] ? '?' : loading ? '…' : counts[t.id]}
              </span>
            </button>
          )
        })}
      </div>

      {/* Status banners (quizzes only) */}
      {tab === 'quizzes' && !loading && legacyQuizzes.length > 0 && (
        <StatusBanner
          tone="warning"
          icon={AlertTriangle}
          title={classificationTitle(legacyQuizzes.length)}
          desc="Learners cannot find them until each is marked Practice or Exam-only. Long quizzes become Exam-only."
          action={
            <button
              onClick={migrateLegacyQuizzes}
              disabled={migrating}
              className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-black text-white hover:bg-amber-600 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {migrating ? 'Marking…' : 'Mark them all'}
            </button>
          }
        />
      )}

      {/* Stats — compact dashboard cards */}
      {!loading && !failed[tab] && (
        <div className={`${filtersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-2 gap-3 ${stats.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          {stats.map(s => {
            const tone = STAT_TONES[s.tone] ?? STAT_TONES.slate
            return (
              <div key={s.label} className={`flex items-center gap-3 rounded-2xl border p-3 ${tone.card || 'border-[#0F1B2D]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,27,45,0.05)]'}`}>
                <span className={`grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl ${tone.chip}`}>
                  <Icon as={s.icon} size="sm" />
                </span>
                <div className="min-w-0">
                  <p className="text-xl font-extrabold leading-none text-[#0F1B2D]">{s.value}</p>
                  <p className="mt-1 text-[10.5px] font-bold uppercase tracking-wide text-[#4A5A6E] truncate">{s.label}</p>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Filters — one search bar + dropdowns; stacks on mobile */}
      <div className={`${SOFT_CARD} p-3`}>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"><Icon as={Search} size="sm" /></span>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search title, subject, topic…"
              aria-label="Search content"
              className="w-full rounded-xl border border-[#0F1B2D]/15 bg-white pl-9 pr-3 py-2 text-sm focus:border-[#D97757] focus:outline-none focus:ring-2 focus:ring-[#D97757]/20 transition"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen(v => !v)}
            aria-expanded={filtersOpen}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#0F1B2D]/15 bg-white px-3 text-sm font-bold text-[#0F1B2D] sm:hidden"
          >
            <Icon as={SlidersHorizontal} size="sm" />
            {filtersOpen ? 'Hide filters' : `Filters${filterCount ? ` (${filterCount} on)` : ''}`}
          </button>
          <div className={`${filtersOpen ? 'flex' : 'hidden'} flex-col gap-2 sm:contents`}>
          <select value={gradeF} onChange={e => setParam({ grade: e.target.value })} className={SELECT_CLS} aria-label="Filter by grade">
            <option value="">All Grades</option>
            {gradeOptions.map(g => <option key={g} value={g}>Grade {g}</option>)}
          </select>
          <select value={subjectF} onChange={e => setParam({ subject: e.target.value })} className={SELECT_CLS} aria-label="Filter by subject">
            {SUBJECTS.map(s => <option key={s} value={s}>{s || 'All Subjects'}</option>)}
          </select>
          {tab === 'quizzes' && (
            <select value={quizTypeF} onChange={e => setParam({ type: e.target.value })} className={SELECT_CLS} aria-label="Filter by type">
              <option value="">All types</option>
              {QUIZ_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          )}
          {tab === 'pastpapers' && (
            <select value={paperStatusF} onChange={e => setParam({ status: e.target.value })} className={SELECT_CLS} aria-label="Filter by status">
              <option value="">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          )}
          {tab === 'quizzes' && (
            <button
              type="button"
              onClick={() => setParam({ review: needsReviewOnly ? '' : '1' })}
              aria-pressed={needsReviewOnly}
              disabled={!needsReviewOnly && needsReviewCount === 0}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto ${
                needsReviewOnly ? 'border-amber-400 bg-amber-100 text-amber-800' : 'border-[#0F1B2D]/15 bg-white text-[#4A5A6E] hover:border-amber-300'
              }`}
              title={needsReviewOnly ? 'Click to show all imports' : needsReviewCount > 0 ? `${needsReviewCount} imported draft(s) flagged` : 'No imports need review'}
            >
              <Icon as={AlertTriangle} size="sm" /> Needs review
              {needsReviewCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-black text-white min-w-[20px]">{needsReviewCount}</span>
              )}
            </button>
          )}
          <select value={sortBy} onChange={e => setParam({ sort: e.target.value })} className={SELECT_CLS} title="Sort within each subject" aria-label="Sort">
            {SORTS.map(s => <option key={s.id} value={s.id}>Sort: {s.label}</option>)}
          </select>
          {hasFilters && (
            <Button variant="ghost" size="sm" className="w-full sm:w-auto" leadingIcon={<Icon as={X} size="sm" />}
              onClick={() => { setSearch(''); setParam({ q: '', grade: '', subject: '', type: '', status: '', review: '' }) }}>
              Clear
            </Button>
          )}
          </div>
        </div>
      </div>

      {/* Bulk bar */}
      {notPublished.length > 0 && (
        <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-black">Not published: {notPublished.length}</p>
          <ul className="mt-2 space-y-2">
            {notPublished.map(({ quiz, reason }) => (
              <li key={quiz.id}>
                <strong>{quiz.title || 'Untitled'}</strong>. {reason}{' '}
                <Link
                  to={tab === 'quizzes' ? `/admin/quizzes/${quiz.id}/edit` : tab === 'lessons' ? `/admin/lessons/${quiz.id}/edit` : `/admin/papers/${quiz.id}/edit`}
                  className="font-black underline"
                >
                  Open it to fix
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setNotPublished([])} className="mt-2 min-h-[44px] font-black underline">Close this list</button>
        </div>
      )}

      {bulkBusy && (
        <p role="status" className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-bold text-sky-900">
          Saving…{!online && ' There is no internet now. This finishes when it is back; keep this page open.'}
        </p>
      )}

      {converting && (
        <p role="status" className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-bold text-sky-900">
          Making a quiz from “{converting.title}”. {converting.step}
        </p>
      )}

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E6C5B7] bg-[#F7EBE7] px-4 py-2.5">
          <span className="font-black text-[#A3422E] text-sm">
            {active.length} selected
            {hiddenTicked > 0 && <span className="block text-xs font-bold">{hiddenTicked} more ticked {hiddenTicked === 1 ? 'is' : 'are'} hidden by your search and will not be touched.</span>}
          </span>
          <div className="flex-1" />
          {classifyMode && tab === 'quizzes' ? (
            <>
              <span className="text-xs font-bold text-[#A3422E]">Mark as:</span>
              <button onClick={() => bulkClassify('practice')} disabled={bulkBusy} className="rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-black text-green-700 disabled:opacity-50">Practice</button>
              <button onClick={() => bulkClassify('exam')} disabled={bulkBusy} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-700 disabled:opacity-50">Exam-only</button>
              <button onClick={() => setClassifyMode(false)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-gray-500">Cancel</button>
            </>
          ) : (
            <>
              {tab === 'quizzes' && (
                <button onClick={() => setClassifyMode(true)} disabled={bulkBusy} className="rounded-lg border border-[#E6C5B7] bg-white px-3 py-1.5 text-xs font-black text-[#A3422E] disabled:opacity-50">Practice or exam-only</button>
              )}
              <button onClick={bulkPublish} disabled={bulkBusy} className="rounded-lg border border-[#E6C5B7] bg-white px-3 py-1.5 text-xs font-black text-green-700 disabled:opacity-50">{bulkBusy ? 'Working…' : 'Publish'}</button>
              <button onClick={() => setPendingBulkDelete(true)} disabled={bulkBusy} className="rounded-lg border border-[#E6C5B7] bg-white px-3 py-1.5 text-xs font-black text-red-600 disabled:opacity-50">Delete</button>
              <button onClick={clearSelection} className="rounded-lg px-3 py-1.5 text-xs font-bold text-gray-500">Clear</button>
            </>
          )}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={56} className="rounded-xl" />)}
        </div>
      ) : failed[tab] ? (
        <ContentLoadError
          title={`Your ${tab === 'pastpapers' ? 'past papers' : tab} could not be loaded`}
          message="They are safe. Check your connection and try again."
          onRetry={load}
        />
      ) : groups.length === 0 ? (
        <div className={`text-center py-14 ${SOFT_CARD}`}>
          <div className="text-4xl mb-2" aria-hidden="true">📭</div>
          <p className="font-black text-gray-700 text-base">
            {filtered.length === 0 && !hasFilters ? `No ${tab === 'pastpapers' ? 'past papers' : tab} yet` : 'Nothing matches these filters'}
          </p>
          {tab === 'quizzes' && quizzes.length === 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button as={Link} to="/admin/quizzes/new?mode=ai" variant="primary" size="sm" leadingIcon={<Icon as={Sparkles} size="sm" />}>AI Quiz</Button>
              <Button as={Link} to="/admin/quizzes/new?mode=import" variant="secondary" size="sm" leadingIcon={<Icon as={Download} size="sm" />}>Import</Button>
              <Button as={Link} to="/admin/quizzes/new" variant="secondary" size="sm" leadingIcon={<Icon as={Plus} size="sm" />}>Manual</Button>
            </div>
          )}
          {tab === 'pastpapers' && papers.length === 0 && (
            <div className="mt-3 inline-flex"><Button as={Link} to="/admin/papers/new" variant="primary" size="sm" leadingIcon={<Icon as={Plus} size="sm" />}>Upload a paper</Button></div>
          )}
          {tab === 'lessons' && lessons.length === 0 && (
            <div className="mt-3 inline-flex"><Button as={Link} to="/admin/lessons/new" variant="primary" size="sm" trailingIcon={<Icon as={ChevronRight} size="sm" />}>Create a lesson</Button></div>
          )}
        </div>
      ) : (
        <>
          {/* select-all-visible */}
          <div className="flex items-center gap-2.5 px-1 text-xs font-bold text-gray-500">
            <Box checked={allSelected} onClick={toggleSelectAll} label="Select all visible" />
            <span>Select all · {filtered.length} item{filtered.length === 1 ? '' : 's'}</span>
            <span className="text-gray-300">·</span>
            <button
              className="font-bold text-gray-500 hover:text-gray-700"
              onClick={() => setCollapsed(prev => prev.size >= groups.length ? new Set() : new Set(groups.map(([s]) => s)))}
            >
              {collapsed.size >= groups.length ? 'Expand all' : 'Collapse all'}
            </button>
          </div>

          <div className="space-y-4">
            {groups.map(([subject, items]) => {
              const isCol = collapsed.has(subject)
              // Its rows come with "Show more"; a bare heading would read as an empty subject.
              if (!isCol && !items.some(i => shownIds.has(i.id))) return null
              const grpSel = items.length > 0 && items.every(i => selected.has(i.id))
              return (
                <div key={subject}>
                  {/* lightweight subject header */}
                  <div
                    className="flex items-center gap-2.5 px-1 py-1.5 cursor-pointer select-none"
                    onClick={() => toggleCollapse(subject)}
                  >
                    <span onClick={e => { e.stopPropagation(); toggleGroup(items) }}>
                      <Box checked={grpSel} onClick={() => {}} label={`Select all in ${subject}`} />
                    </span>
                    <Icon as={isCol ? ChevronRight : ChevronDown} size="sm" className="text-gray-400" />
                    <span className="font-black text-[#0F1B2D] text-sm">{subject}</span>
                    <span className="text-[11px] font-black text-[#4A5A6E] bg-[#0F1B2D]/[0.06] rounded-full px-2 py-px">{items.length}</span>
                  </div>
                  {!isCol && (
                    <div className="space-y-2">
                      {items.filter(item => shownIds.has(item.id)).map(item => (
                        <Row
                          key={item.id}
                          tab={tab}
                          item={item}
                          selected={selected.has(item.id)}
                          onSelect={onSelect}
                          menuOpen={openMenu === item.id}
                          onMenu={setOpenMenu}
                          actions={rowActions}
                          busy={converting?.id}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <ShowMore {...more} />
        </>
      )}

      {/* click-away for the row menu */}
      {openMenu && <div onClick={() => setOpenMenu(null)} className="fixed inset-0 z-40" />}
    </div>
  )
}
