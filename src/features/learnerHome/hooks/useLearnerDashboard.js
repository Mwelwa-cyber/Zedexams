/**
 * useLearnerDashboard — the single normalised view model behind the
 * learner home. One hook, one batched load; no per-card Firestore
 * listeners (spec §18).
 *
 * Reads per dashboard visit (bounded, mostly cached):
 *   1. results (last 50)                    — one query
 *   2. noteProgress for the learner         — one query
 *   3. published notes+lessons for grade    — one small doc (titles, not text)
 *   4. published practice quizzes for grade — one query (shared cache)
 *   5. learnerStats doc (streak/xp)         — one doc read
 *   6. marked past-paper exams (up to 50)   — two small queries, usually empty
 * The exam timetable arrives via useExamTimetables (one query + bundled
 * fallback). Everything else is derived in pure logic.
 *
 * (4) is the one read added since this list was written, and it is here for a
 * reason worth stating: without the quiz catalogue a result can only be
 * attributed to a topic through its `topicScores` keys, and a quiz whose
 * QUESTIONS carry no topic files every one of them under the literal string
 * 'General' — so the whole attempt reaches no topic at all. The quiz doc's own
 * `topic` is the only link, and My Subjects was inventing coverage in its
 * absence. It is byte-for-byte the query `LearnerSubjectPage` already issues
 * (`getQuizzes({ grade })`, the lightweight `quizSummaries` mirror once cut
 * over, capped at LEARNER_QUIZ_LIMIT), so home → subject is served from cache
 * and the two screens are guaranteed to be counting the same catalogue.
 *
 * (6) is here because an exam is marked by the server into
 * `paperQuizAttempts`, never into `results`: a learner who sat a whole paper
 * was told they had finished nothing. What the attempts join, and what they
 * deliberately do not, is in `../lib/paperResultsCore.js`.
 *
 * `useLearnerDashboard({ extras: true })` additionally derives the recent
 * activity feed and the weak-topic list, for the Guardian Zone. Both are
 * pure functions of `results` + `noteProgress`, which this hook already
 * loads, so the flag costs CPU and no extra reads — and Home, which shows
 * neither, does not pay even that. The one exception is a learner with no
 * results: `getUserResults` answers a FAILED read with an empty list, so one
 * more read of a single document tells the two apart
 * (`data.progress.scoresFailed`). Without it a page says "no score yet" to a
 * learner whose scores simply did not load.
 *
 * `useLearnerDashboard({ savedFirst: true })` (Home only) draws from the copy
 * already on this phone while the reads above are still out, then replaces it.
 * `saved` says so: 'updating' until the live answer lands, 'kept' when it could
 * not be fetched, else null. When the cache may be trusted, and what a failed
 * read falls back to, is in `../lib/savedHomeCore.js`.
 *
 * Today's daily exams and their locks were read here until 2026-12-23, and
 * Home waited for them, though no card shows them any more. The Daily Exams
 * pages load their own.
 *
 * Three reads left with prototype v7's Home: the published-papers index
 * and the learner_profiles doc (both only fed the Past Papers hero's
 * cross-device resume) and today's game challenge (the Daily Game
 * Challenge card). v7's Home carries none of those cards, and a read
 * nothing renders is a read nobody should pay for on every visit — the
 * papers hub and the games hub each load their own.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  collection, doc, getDoc, getDocFromCache, getDocs, getDocsFromCache, limit as fsLimit, query, where,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import useExamTimetables from '../../../hooks/useExamTimetables'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import { displayStreak } from '../../../utils/gamificationCore'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import { SUBJECTS, SUBJECT_MAP, getGradeSubjects, normalizeSubject } from '../../../config/curriculum'
import { pickedSubjectsFirst } from '../../../shared/utils/learnerSubjects'
import {
  resolveActiveTerm, subjectsTermFor, calendarTermInputs, normalizeTerm, pickLearningResume, noteHasReadableContent, isSlideLesson, pickStartHere, buildHolidayRevision,
  buildRecentActivity, extractWeakTopics, extractStrongTopics, topicScoreTotals, freePartDone,
} from '../lib/learnerHomeCore'
import { computeSubjectProgress, orderSubjectNotes } from '../lib/subjectProgressCore'
import { loadGradeMaterials } from '../lib/gradeMaterials'
import { weakTopicPractice } from '../lib/weakTopicPractice'
import { paperAttemptResults } from '../lib/paperResultsCore'
import { doneToday, otherStudyMarks, studyDaysThisWeek } from '../lib/zStudyHomeCore'
import { mergeLiveOverSaved, savedHomeKey, savedHomeMarker, savedHomeUsable } from '../lib/savedHomeCore'
import {
  preferredTermKey, readJson, writeJson, readQuizSessions,
} from '../lib/learnerLocal'

const tsToMs = (v) => {
  if (!v) return 0
  if (typeof v.toMillis === 'function') return v.toMillis()
  if (typeof v.seconds === 'number') return v.seconds * 1000
  const parsed = Date.parse(v)
  return Number.isFinite(parsed) ? parsed : Number(v) || 0
}

/** Slug a stored subject value back to a curriculum subject id. */
function subjectIdOf(value) {
  if (!value) return null
  if (SUBJECT_MAP[value]) return value
  const label = normalizeSubject(value)
  const hit = SUBJECTS.find((s) => s.label === label || s.id === value)
  return hit ? hit.id : null
}

export default function useLearnerDashboard({ extras = false, savedFirst = false } = {}) {
  // Full access: a paid plan, a trial or staff. The note reader's own check.
  const { currentUser, userProfile, canAccessFullContent } = useAuth()
  const unlocked = Boolean(canAccessFullContent)
  const { getUserResults, getQuizById, getQuizzes } = useLearnerFirestore()
  const uid = currentUser?.uid || null
  const grade = userProfile?.grade ? String(userProfile.grade) : null

  const timetables = useExamTimetables(grade ? Number(grade) : null)

  const [state, setState] = useState({ loading: true, error: null, data: null, saved: null })
  const [reloadNonce, setReloadNonce] = useState(0)
  const refresh = useCallback(() => setReloadNonce((n) => n + 1), [])

  // Changes once, at local midnight. It is an effect dependency below so a
  // session left open across a term boundary re-reads the calendar instead of
  // holding yesterday's phase on the Home chip.
  const dayKey = useDayKey()

  // Learner-chosen preferred term (advisory; calendar wins when active).
  const [savedTerm, setSavedTerm] = useState(() => normalizeTerm(readJson(preferredTermKey(uid))))
  const setPreferredTerm = useCallback((term) => {
    const t = normalizeTerm(term)
    if (!t) return
    writeJson(preferredTermKey(uid), t)
    setSavedTerm(t)
  }, [uid])

  const aliveRef = useRef(true)
  useEffect(() => () => { aliveRef.current = false }, [])

  useEffect(() => {
    if (!uid || !grade) {
      setState({ loading: false, error: null, data: null, saved: null })
      return undefined
    }
    let stale = false
    setState((s) => ({ ...s, loading: true, error: null, saved: null }))

    const safe = (p, fallback) => p.catch(() => fallback)

    const progressQuery = () => query(collection(db, 'noteProgress'), where('uid', '==', uid), fsLimit(100))
    const statsRef = () => doc(db, 'learnerStats', uid)
    const rows = (snap) => (snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : null)
    // Exams handed in, and exams the clock ended that the server then marked.
    // Two equality queries, which need no composite index. Null when neither
    // could be read: Home simply counts no papers, as it did before.
    const readAttempts = async (read) => {
      const snaps = await Promise.all(['submitted', 'expired'].map((status) => safe(
        Promise.resolve().then(() => read(query(
          collection(db, 'paperQuizAttempts'),
          where('learnerId', '==', uid), where('status', '==', status), fsLimit(status === 'submitted' ? 40 : 10),
        ))),
        null,
      )))
      return snaps.every((s) => s == null) ? null : snaps.flatMap((s) => rows(s) || [])
    }

    // Did the list of results really come back empty, or did it not load? An
    // empty answer from this phone's own cache is "did not load" too.
    const resultsUnread = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'results'), where('userId', '==', uid), fsLimit(1)))
        return snap.docs.length > 0 || Boolean(snap.metadata?.fromCache)
      } catch {
        return true
      }
    }

    const readLive = async () => {
      const [
        results,
        noteProgressSnap,
        gradeMaterials,
        gradeQuizzes,
        statsSnap,
        attempts,
      ] = await Promise.all([
        safe(getUserResults(uid, 50), []),
        safe(getDocs(progressQuery()), null),
        safe(loadGradeMaterials(grade), null),
        // `null` on failure, never []: an unreadable catalogue and an empty
        // one produce the same array and mean opposite things, and My
        // Subjects has to be able to tell them apart before it says
        // "material coming soon" about a subject full of it.
        safe(getQuizzes({ grade }), null),
        safe(getDoc(statsRef()), null),
        readAttempts(getDocs),
      ])
      return {
        results,
        resultsFailed: extras && results.length === 0 ? await resultsUnread() : false,
        attempts,
        noteProgress: rows(noteProgressSnap),
        materials: gradeMaterials ? gradeMaterials.materials : null,
        quizzes: gradeQuizzes,
        stats: statsSnap && statsSnap.exists() ? statsSnap.data() : null,
        statsRead: statsSnap != null,
        // With no network Firestore answers from the cache instead of failing.
        fromServer: gradeMaterials != null && gradeMaterials.fromServer,
      }
    }

    // The same reads from this phone only, or null when the copy is missing or
    // no longer complete.
    const readSaved = async () => {
      const marker = readJson(savedHomeKey(uid, grade))
      if (!marker) return null
      const [results, noteProgressSnap, gradeMaterials, quizzes, statsSnap, attempts] = await Promise.all([
        getUserResults(uid, 50, { fromCache: true }),
        getDocsFromCache(progressQuery()),
        loadGradeMaterials(grade, { fromCache: true }),
        getQuizzes({ grade }, { fromCache: true }),
        safe(getDocFromCache(statsRef()), null),
        readAttempts(getDocsFromCache),
      ])
      const saved = {
        results,
        attempts,
        noteProgress: rows(noteProgressSnap),
        materials: gradeMaterials.materials,
        quizzes,
        stats: statsSnap && statsSnap.exists() ? statsSnap.data() : null,
        statsRead: statsSnap != null,
        fromServer: false,
      }
      return savedHomeUsable(marker, saved) ? saved : null
    }

    const buildData = async (inputs, readQuiz) => {
      const { results, stats } = inputs
      const gradeQuizzes = inputs.quizzes
      const noteProgress = inputs.noteProgress || []
      // The learner's marked past-paper exams, and all scored work together.
      // Subject percentages below stay on `results` alone.
      const paperResults = paperAttemptResults(inputs.attempts)
      const scoredWork = [...results, ...paperResults]
      const materials = inputs.materials || []
      const notes = materials.filter((m) => m.noteFormat)
      const slideLessons = materials.filter(isSlideLesson)
      const quizzes = Array.isArray(gradeQuizzes) ? gradeQuizzes : []
      // Both catalogue reads failing is the only case where the screen knows
      // nothing about what is published. One of the two surviving is enough to
      // tell an empty subject from an unread one.
      const materialsKnown = inputs.materials != null || gradeQuizzes != null

      // ── The school calendar, read ONCE ─────────────────────────
      // Two answers come out of this one reading and they are different
      // between terms: `activeTerm` is which term's MATERIAL to show (the
      // one that just closed — that is what the learner was taught), and
      // `calendar` is what the screens SAY (that school is closed and when
      // it opens). Deriving them separately is how the header ends up
      // claiming a term the calendar disagrees with.
      const calendar = resolveLearnerCalendar(dayKeyDate(dayKey))
      const activeTerm = resolveActiveTerm({
        schoolTerm: null, // no school-level term config exists yet
        ...calendarTermInputs(calendar.recent),
        savedTerm,
      })
      // The term the My subjects cards count: the running term, or in the
      // holiday the one about to open (learnerHomeCore.subjectsTermFor).
      const subjectsTerm = subjectsTermFor(activeTerm, calendar)

      // ── Learning resume candidates ─────────────────────────────
      const candidates = []
      const quizSession = readQuizSessions(uid)[0] || null
      if (quizSession) {
        const quiz = await safe(readQuiz(quizSession.quizId), null)
        if (quiz && quiz.isPublished !== false) {
          const questionCount = Number(quiz.questionCount) || 0
          candidates.push({
            kind: 'quiz',
            id: quizSession.quizId,
            title: quiz.title || 'Practice quiz',
            subject: subjectIdOf(quiz.subject),
            subjectLabel: normalizeSubject(quiz.subject),
            grade: quiz.grade != null ? String(quiz.grade) : grade,
            term: normalizeTerm(quiz.term),
            topic: quiz.topic || null,
            percent: questionCount ? Math.min(99, Math.round((quizSession.answeredCount / questionCount) * 100)) : 10,
            openedAt: quizSession.savedAt,
            detail: questionCount
              ? `Question ${Math.min(quizSession.answeredCount + 1, questionCount)} of ${questionCount}`
              : null,
          })
        }
      }
      // noteProgress carries both notes and slide lessons (the lesson
      // player writes resourceType: 'lesson' into the same collection).
      const materialById = new Map(materials.map((m) => [m.id, m]))
      // Notes this learner has read as far as a free plan opens. Never offered
      // again as the next thing to read; a premium learner has none.
      const freeDoneNoteIds = new Set(
        unlocked ? [] : noteProgress.filter((np) => np.noteId && freePartDone(np)).map((np) => np.noteId),
      )
      for (const np of noteProgress) {
        if (!np.noteId) continue
        const material = materialById.get(np.noteId)
        const isLesson = np.resourceType === 'lesson'
        candidates.push({
          kind: isLesson ? 'lesson' : 'note',
          id: np.noteId,
          title: np.title || material?.title || (isLesson ? 'Lesson' : 'Notes'),
          subject: subjectIdOf(np.subject || material?.subject),
          subjectLabel: normalizeSubject(np.subject || material?.subject),
          grade: np.grade != null ? String(np.grade) : grade,
          term: normalizeTerm(material?.term),
          percent: Number(np.percent) || 0,
          status: np.status === 'completed' ? 'completed' : 'in-progress',
          openedAt: tsToMs(np.lastOpenedAt || np.updatedAt),
          // If the grade's materials loaded and this doc isn't among
          // them, it was unpublished/removed — never resume into it.
          unpublished: inputs.materials != null && !material,
          freePartDone: freeDoneNoteIds.has(np.noteId),
          // A note with nothing in it has nothing to continue into.
          empty: Boolean(material) && !noteHasReadableContent(material),
        })
      }
      // The term a note is taught in: its own field, else the term of the topic
      // row that opens it. Null when neither says; a card then names no term.
      const noteOrder = new Map()
      const termOfNote = (noteId) => {
        const note = materialById.get(noteId)
        if (!note) return null
        const own = normalizeTerm(note.term)
        if (own) return own
        const sid = subjectIdOf(note.subject)
        if (!sid) return null
        if (!noteOrder.has(sid)) {
          noteOrder.set(sid, orderSubjectNotes({
            subjectId: sid, grade, notes: notes.filter((n) => subjectIdOf(n.subject) === sid),
          }))
        }
        return noteOrder.get(sid).find((n) => n.id === noteId)?.term ?? null
      }
      const picked = pickLearningResume(candidates, { grade, now: Date.now() })
      const learningResume = picked?.kind === 'note' ? { ...picked, term: termOfNote(picked.id) } : picked

      // ── Subjects + progress (current-term scoped) ──────────────
      //
      // One measurement, made by `subjectProgressCore` and made the same way
      // on the subject screen. Everything here is the shaping the core needs:
      // this screen's notion of "a note for this subject" and "a result for
      // this subject", which is a storage question rather than a progress one.
      //
      // The percentage is `topics done / the term's topics` — the SAME list
      // whose length this row prints. It used to print the term's topic count
      // and divide by the whole-year catalogue, so a Grade 7 Science row read
      // "Term 1 · 3 topics" over a denominator of five.
      const subjectResults = new Map()
      for (const r of results) {
        const sid = subjectIdOf(r.subject)
        if (!sid) continue
        const list = subjectResults.get(sid) || []
        list.push(r)
        subjectResults.set(sid, list)
      }
      // The subjects this GRADE is taught — not every subject in the band.
      // SUBJECTS holds all nine, including a Zambian-language alternative
      // and an exam paper, neither of which belongs on a learner's home.
      // When the learner last did anything in each subject — read a note or
      // finished a quiz — so "Up next" follows the subject they are in.
      const lastActivityBySubject = new Map()
      const bump = (sid, ms) => {
        if (!sid || !ms) return
        if (ms > (lastActivityBySubject.get(sid) || 0)) lastActivityBySubject.set(sid, ms)
      }
      for (const np of noteProgress) bump(subjectIdOf(np.subject), tsToMs(np.lastOpenedAt || np.updatedAt))
      for (const r of results) bump(subjectIdOf(r.subject), tsToMs(r.completedAt || r.createdAt))
      const startHereInputs = []
      // The Holiday revision card is about the term that just CLOSED, so in
      // the holiday its topics are measured for that term, not the cards'.
      const closedTermInputs = []

      const subjects = getGradeSubjects(Number(grade)).map((s) => {
        const subjectNotes = notes.filter((n) => subjectIdOf(n.subject) === s.id)
        const subjectQuizzes = quizzes.filter((q) => subjectIdOf(q.subject) === s.id)
        const progressFor = (term) => computeSubjectProgress({
          subjectId: s.id,
          grade,
          term,
          subjectNotes,
          termNotes: subjectNotes.filter((n) => {
            const t = normalizeTerm(n.term)
            return t == null || t === term
          }),
          subjectQuizzes,
          results: subjectResults.get(s.id) || [],
          noteProgress,
          materialsKnown,
        })
        const { summary, topics } = progressFor(subjectsTerm)
        if (calendar.phase === 'holiday') {
          closedTermInputs.push({
            id: s.id,
            label: s.label,
            topics: activeTerm.term === subjectsTerm ? topics : progressFor(activeTerm.term).topics,
          })
        }
        startHereInputs.push({
          id: s.id, label: s.label, topics, lastActivityAt: lastActivityBySubject.get(s.id) || 0,
        })
        return {
          id: s.id,
          label: s.label,
          // The whole verdict travels, not a chosen field or two: the row
          // renders `total`, `done`, `percent` and `state` TOGETHER through
          // `subjectRowMeta`, and picking some of them here is how the words
          // and the number would come to disagree again.
          ...summary,
          // The denominator, printed. `summary.total` IS the row list the
          // subject screen renders for this term, so the count beside the
          // subject name and the percentage describe one list.
          topicCount: summary.total,
          hasMaterial: summary.withMaterial > 0
            || slideLessons.some((l) => subjectIdOf(l.subject) === s.id),
        }
      })
      // Only when there is nothing to resume: a real thread always wins.
      // It carries its term: in the holiday that is the term about to open.
      const nextTopic = learningResume ? null : pickStartHere(startHereInputs, { skipNoteIds: freeDoneNoteIds })
      const startHere = nextTopic && { ...nextTopic, term: subjectsTerm }

      // Between terms: a short revision list from the term that just closed.
      // Null in term time. Built from what is already loaded — no extra reads.
      // Each row carries where its Practise button can go (a quiz or note on
      // the topic, or the quiz it was missed in) — from the catalogues already
      // loaded above, so the Study Plan never has to fall back to the generic
      // quiz library. `gradeQuizzes` stays null when its read failed: the
      // resolver then cannot tell a live quiz from an unpublished one.
      const weakTopicRows = extractWeakTopics(scoredWork).map((w) => {
        const practice = weakTopicPractice(w, {
          quizzes: Array.isArray(gradeQuizzes) ? gradeQuizzes : null,
          notes,
        })
        return {
          ...w,
          subjectLabel: normalizeSubject(w.subject),
          practice,
          term: practice.note ? termOfNote(practice.note.id) : null,
        }
      })
      const otherMarks = otherStudyMarks(stats?.processedAttempts)
      const holidayRevision = buildHolidayRevision({
        calendar,
        term: activeTerm.term,
        subjects: closedTermInputs,
        weakTopics: weakTopicRows,
        hasHistory: scoredWork.length > 0 || noteProgress.length > 0 || otherMarks.length > 0,
        skipNoteIds: freeDoneNoteIds,
      })

      // ── Guardian Zone extras (opt-in; no extra reads) ──────────
      // ── Z-Study Home: what was studied today and this week ────
      // From what is already loaded above — no extra reads. A past paper's
      // `quizType` is the only thing that tells it apart from any other quiz.
      // The Daily Quiz, games and Focus room come from the learner's stats:
      // they are study, so the day counts, and no plan row ticks from them.
      const scoredMarks = scoredWork.map((r) => ({
        kind: r.quizType === 'past_paper' ? 'paper' : 'quiz',
        at: tsToMs(r.completedAt || r.createdAt),
      }))
      const studyMarks = [
        ...scoredMarks,
        ...otherMarks,
        ...noteProgress.map((np) => ({
          kind: 'note',
          at: tsToMs(np.completedAt || np.lastOpenedAt || np.updatedAt),
        })),
      ]
      const studyNow = new Date()
      const daysStudied = studyDaysThisWeek(studyMarks, studyNow)
      const statsKnown = Boolean(inputs.statsRead || stats)
      const planStrongTopic = extractStrongTopics(scoredWork, { limit: 1 })[0] || null

      let recentActivity = null
      let weakTopics = null
      let progressExtras = null
      if (extras) {
        const activityItems = []
        for (const r of results) {
          activityItems.push({
            type: r.quizType === 'daily_exam' ? 'daily_exam_completed' : 'quiz_completed',
            sourceId: r.quizId || r.id,
            attemptId: r.id,
            completedAt: tsToMs(r.completedAt || r.createdAt),
            title: r.quizTitle || 'Quiz',
            subjectLabel: normalizeSubject(r.subject),
            score: Number.isFinite(Number(r.percentage)) ? Math.round(Number(r.percentage)) : null,
            icon: r.quizType === 'daily_exam' ? 'daily-exam' : 'quiz',
          })
        }
        for (const r of paperResults) {
          activityItems.push({
            type: 'past_paper_completed',
            sourceId: r.paperId || r.id,
            attemptId: r.id,
            completedAt: tsToMs(r.completedAt),
            title: r.quizTitle,
            subjectLabel: r.subject ? normalizeSubject(r.subject) : '',
            score: Math.round(r.percentage),
            icon: 'quiz',
          })
        }
        for (const np of noteProgress) {
          const when = tsToMs(np.completedAt || np.lastOpenedAt || np.updatedAt)
          if (!when) continue
          const isLesson = np.resourceType === 'lesson'
          const done = np.status === 'completed'
          activityItems.push({
            type: isLesson
              ? (done ? 'lesson_completed' : 'lesson_opened')
              : (done ? 'notes_completed' : 'notes_opened'),
            sourceId: np.noteId,
            completedAt: when,
            title: np.title || (isLesson ? 'Lesson' : 'Notes'),
            subjectLabel: normalizeSubject(np.subject),
            score: null,
            icon: isLesson ? 'lessons' : 'notes',
          })
        }
        recentActivity = buildRecentActivity(activityItems, { limit: 6 })
        weakTopics = weakTopicRows
        // ── Z-Study My progress (no extra reads) ──────────────────
        // finishedMarks: what the learner finished (a quiz or paper result, a
        // note marked completed, the Daily Quiz, a game round or a Focus room
        // session). A note only opened is not finished.
        // scoreMarks: each result's score, for the weekly score chart.
        progressExtras = {
          finishedMarks: [
            ...scoredMarks,
            ...otherMarks,
            ...noteProgress
              .filter((np) => np.status === 'completed')
              .map((np) => ({ kind: 'note', at: tsToMs(np.completedAt || np.updatedAt) })),
          ],
          scoreMarks: scoredWork
            .filter((r) => Number.isFinite(Number(r.percentage)))
            .map((r) => ({
              kind: r.quizType === 'past_paper' ? 'paper' : 'quiz',
              at: tsToMs(r.completedAt || r.createdAt),
              pct: Number(r.percentage),
            })),
          // True when the quiz results could not be read, so an empty
          // topicScores means "not known" and never "no score yet".
          scoresFailed: Boolean(inputs.resultsFailed),
          // Every topic's quiz score (Take a quiz shows it beside each topic).
          topicScores: topicScoreTotals(scoredWork).map((t) => ({
            ...t,
            subjectLabel: normalizeSubject(t.subject),
          })),
          strongTopics: extractStrongTopics(scoredWork).map((t) => ({
            ...t,
            subjectLabel: normalizeSubject(t.subject),
          })),
          bestStreak: Math.max(0, Number(stats?.longestStreak) || 0),
        }
      }

      return {
        activeTerm,
        subjectsTerm,
        calendar,
        learningResume,
        startHere,
        holidayRevision,
        // Today's plan ticks and the greeting card's numbers (zStudyHomeCore).
        studyToday: doneToday(studyMarks, studyNow),
        // Null when the reads it rests on failed and nothing else counted: a
        // learner is never told 0 days because a page could not load.
        studyDaysThisWeek: daysStudied === 0 && (inputs.noteProgress == null || !statsKnown) ? null : daysStudied,
        // The weakest topic, for Today's plan's practise row. Null when the
        // learner has not answered enough questions on any topic yet.
        planWeakTopic: weakTopicRows[0]
          ? {
            topic: weakTopicRows[0].topic,
            subjectLabel: weakTopicRows[0].subjectLabel,
            subjectId: subjectIdOf(weakTopicRows[0].subject),
            displayTopic: weakTopicRows[0].practice?.displayTopic ?? null,
            untagged: Boolean(weakTopicRows[0].practice?.untagged),
            path: weakTopicRows[0].practice?.path ?? null,
            // The score the plan's "why" line quotes, from the same totals.
            percent: weakTopicRows[0].percent,
            total: weakTopicRows[0].total,
          }
          : null,
        // The strongest topic, for the past-paper row's "why" line.
        planStrongTopic: planStrongTopic
          ? {
            topic: planStrongTopic.topic,
            subjectLabel: normalizeSubject(planStrongTopic.subject),
            subjectId: subjectIdOf(planStrongTopic.subject),
            percent: planStrongTopic.percent,
          }
          : null,
        recentActivity,
        weakTopics,
        progress: progressExtras,
        subjects,
        // The streak as it stands TODAY: a stored count the learner let
        // lapse reads 0, not the number from the day they stopped.
        // Null when the learner's stats could not be read at all.
        streak: statsKnown ? displayStreak(stats, lusakaDayString(new Date())).count : null,
        // True on the one day a missed day can still be forgiven: yesterday
        // was missed, today is not counted yet. Home says so (StreakSaveNote).
        streakAtRisk: displayStreak(stats, lusakaDayString(new Date())).usingForgiveness,
        xp: Number(stats?.xp) || 0,
        notesCount: notes.length,
        lessonsCount: slideLessons.length,
      }
    }

    const run = async () => {
      let saved = null
      let liveDone = false
      if (savedFirst) {
        // Not awaited: a slow device store must not hold up the live answer.
        readSaved()
          .then(async (found) => {
            if (!found || liveDone || stale) return
            const data = await buildData(found, (id) => getQuizById(id, { fromCache: true }))
            if (liveDone || stale || !aliveRef.current) return
            saved = found
            setState({ loading: false, error: null, data, saved: 'updating' })
          })
          .catch(() => { /* no saved copy: the live answer is on its way */ })
      }
      const live = await readLive()
      liveDone = true
      if (stale || !aliveRef.current) return
      const { inputs, kept } = mergeLiveOverSaved(live, saved)
      const data = await buildData(inputs, (id) => getQuizById(id))
      if (stale || !aliveRef.current) return
      setState({ loading: false, error: null, data, saved: kept ? 'kept' : null })
      const marker = savedFirst ? savedHomeMarker(live) : null
      if (marker) writeJson(savedHomeKey(uid, grade), marker)
    }

    run().catch((err) => {
      if (stale || !aliveRef.current) return
      setState({ loading: false, error: err, data: null, saved: null })
    })
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, grade, savedTerm, reloadNonce, extras, savedFirst, dayKey, unlocked])

  // Still on the saved copy: fetch the latest when the connection returns.
  const keptSaved = state.saved === 'kept'
  useEffect(() => {
    if (!keptSaved) return undefined
    window.addEventListener('online', refresh)
    return () => window.removeEventListener('online', refresh)
  }, [keptSaved, refresh])

  // The subjects the learner picked come first, on every screen that lists
  // them. Order only: nothing is hidden and no count changes. Applied here
  // rather than in the load, so changing the pick needs no new reads.
  const picked = userProfile?.learnerSubjects
  const data = useMemo(() => {
    if (!state.data?.subjects) return state.data
    const subjects = pickedSubjectsFirst(state.data.subjects, picked)
    return subjects === state.data.subjects ? state.data : { ...state.data, subjects }
  }, [state.data, picked])

  return useMemo(() => ({
    ...state,
    data,
    grade,
    learner: userProfile,
    timetables,
    setPreferredTerm,
    refresh,
  }), [state, data, grade, userProfile, timetables, setPreferredTerm, refresh])
}
