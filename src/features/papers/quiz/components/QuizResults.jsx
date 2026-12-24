/**
 * The results screen — the same screen for both modes, deliberately.
 *
 * An exam's rows come from the server (§5.2) and practice's are marked in the
 * browser (§5.4), but both arrive here in the shape `attemptMarking` produces,
 * so there is one results screen rather than two that slowly diverge.
 *
 * In the order a learner actually wants them:
 *   1. the score, on the shared FinishCard
 *   2. what next — one main button, another go, back to papers. On a free run
 *      the free-set lock comes between the two (see below)
 *   3. how each part went — where the marks came from
 *   4. what to work on next — ranked by what it cost them
 *   5. go through the paper — five questions, and the rest one tap away
 *
 * ── The one thing that is free on every plan, permanently ────────────────
 *
 * All of it, up to this point. §8: "feedback on work already done is never
 * charged for." Marking, wrong answers and weak-topic advice for questions
 * the learner has ANSWERED cost nothing on any plan, so there is no
 * entitlement check anywhere ABOVE this line.
 *
 * ── The one thing that is not ─────────────────────────────────────────────
 *
 * `PaperContinueLock` — rendered FIRST in the body (2026-10: the plans and
 * what finishing costs sit directly under the score, not 30 rows down), inline,
 * only when a free-plan practice
 * run stopped short of the whole paper (§3.5/§8: nothing renders AT the
 * free-set boundary, so this is the first the learner hears of it, and it is
 * a card on a page they navigated to rather than anything that interrupted
 * them). It is never shown for an exam attempt, which by rule already
 * required the whole paper to start.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { barTone, chosenText, filterRows, reviewFilters, verdictBand } from '../lib/attemptMarking'
import { formatDuration } from '../lib/examClock'
import { correctText, explanationCoverage, resolveCoaching } from '../lib/coaching'
import { optionLabel } from '../lib/answerKey'
import { toPlainText } from '../../../../editor/richPlainText'
import { isExam } from '../lib/quizModes'
import { hasNamedParts, namedPart } from '../lib/attemptHistory'
import PaperContinueLock from '../../components/PaperContinueLock'
import FinishCard from '../../../../shared/components/FinishCard'
import LearnerBackButton, { HomeButton } from '../../../../shared/components/LearnerBackButton'
import useSoundEffects from '../../../../hooks/useSoundEffects'
import { IconBook, IconChevronDown, IconPlay } from './QuizIcons'
import { OptionPicture, QuestionFigureAndStem, QuestionInstruction, QuestionStimulus } from './QuestionCard'
import RichContent from '../../../../editor/RichContent'
import TickPageQuestion from './TickPageQuestion'
import { joinLink } from '../../../../utils/returnTo'
import { hasTickPage } from '../../../../utils/tickPageCore'

/** How many questions the review shows before "Show all". */
const FIRST_ROWS = 5

function AnswerRow({ row, question, onOpenNote, onOpenGame }) {
  const [open, setOpen] = useState(false)
  const coaching = useMemo(
    () => resolveCoaching({ question, selectedIndex: row.selectedIndex, correctIndex: row.correctIndex }),
    [question, row.selectedIndex, row.correctIndex],
  )
  const badge = row.correct ? 'is-ok' : row.blank ? 'is-skip' : 'is-no'
  // The ONE projection, not a hand-rolled tag strip. `question.text` is
  // Tiptap JSON, a STRINGIFIED Tiptap doc, legacy HTML or a plain string
  // depending on when it was authored — a regex that only removes tags leaves
  // the stringified-doc case as raw JSON on screen, which is precisely the
  // "answer options showing raw JSON" bug `richPlainText` exists to prevent.
  // (CodeQL also flagged the regex as incomplete sanitisation. It was not an
  // injection here — React escapes a text child — but the fix for the real
  // defect removes the flagged line as a side effect.)
  const stem = toPlainText(question?.textJSON ?? question?.text ?? '')

  return (
    <div className={`pq-ans-row ${open ? 'is-open' : ''}`}>
      <button type="button" className="pq-ans-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`pq-ans-badge ${badge}`}>{row.n}</span>
        <span className="pq-t">
          <b>{stem || `Question ${row.n}`}</b>
          <span>{[namedPart(row.name), row.topic].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="pq-ans-chev"><IconChevronDown size={18} /></span>
      </button>
      {open && (
        <div className="pq-ans-detail">
          {/* The question as it was asked: the run's instruction, the passage,
              the pictures, and the stem with its marks. The header above is
              plain text for scanning the list, so "the underlined word" has
              nothing underlined in it; here it does. */}
          <QuestionInstruction question={question} />
          <QuestionStimulus question={question} />
          {(question?.passage || question?.passageJSON) && (
            <div className="pq-passage">
              <RichContent value={question.passageJSON ?? question.passage ?? ''} fallback={<p>{question.passage}</p>} />
            </div>
          )}
          {question && (
            <QuestionFigureAndStem question={question} showFigure={!hasTickPage(question)}>
              {!hasTickPage(question) && stem && (
                <div className="pq-ans-stem">
                  <RichContent value={question.textJSON ?? question.text ?? ''} fallback={<p>{stem}</p>} />
                </div>
              )}
            </QuestionFigureAndStem>
          )}
          {/* A question answered on the printed page is reviewed on the page:
              their ring, and the right one, drawn over the same scan. */}
          <TickPageQuestion
            question={question}
            chosen={row.blank ? null : row.selectedIndex}
            revealed
            correctIndex={row.correctIndex}
          />
          <div className="pq-ans-line">
            <span className="pq-lab">You put</span>
            <span className={`pq-v ${row.correct ? 'is-ok' : 'is-no'}`}>
              {row.blank ? 'Nothing' : (optionLabel(question, row.selectedIndex) || chosenText(question, row))}
            </span>
          </div>
          {!row.blank && !hasTickPage(question) && <OptionPicture question={question} index={row.selectedIndex} />}
          <div className="pq-ans-line">
            <span className="pq-lab">Answer</span>
            <span className="pq-v is-ok">
              {optionLabel(question, row.correctIndex) || correctText(question, row.correctIndex) || '—'}
            </span>
          </div>
          {!row.correct && !hasTickPage(question) && <OptionPicture question={question} index={row.correctIndex} />}
          {/* Prose only where a human approved it. `resolveCoaching` returns
              empty strings otherwise, so there is no gate to forget here. */}
          {coaching.why && (
            <div className="pq-ans-why">
              <b>Why</b>
              {coaching.why}
            </div>
          )}
          {coaching.mistake && (
            <div className="pq-ans-why">
              <b>{`Why ${coaching.chosenLetter} is wrong`}</b>
              {coaching.mistake}
            </div>
          )}
          {(coaching.noteRef || coaching.gameSlug) && (
            <div className="pq-focus-actions">
              {coaching.noteRef && (
                <Link className="pq-chip" to={`/notes?topic=${encodeURIComponent(coaching.noteRef)}`} onClick={() => onOpenNote(row.topicId)}>
                  <IconBook size={14} />
                  Read the note
                </Link>
              )}
              {coaching.gameSlug && (
                <Link className="pq-chip" to={`/games/${encodeURIComponent(coaching.gameSlug)}`} onClick={() => onOpenGame(coaching.gameSlug)}>
                  <IconPlay size={14} />
                  {`Play ${coaching.gameSlug.replace(/-/g, ' ')}`}
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** What a free account adds, for somebody without one. No price: it is free. */
function FreeAccountCard() {
  const { pathname } = useLocation()
  return (
    <div className="pq-card">
      <h3>Make a free account</h3>
      <p className="pq-sub">Read the paper itself, sit the daily quiz, and save your place on any phone.</p>
      <div className="lhx-btn-stack">
        <Link to={joinLink('/register', pathname)} className="lhx-btn lhx-btn-second lhx-btn-block">Create free account</Link>
        <Link to={joinLink('/login', pathname)} className="lhx-btn lhx-btn-quiet lhx-btn-block">I have an account</Link>
      </div>
    </div>
  )
}

/**
 * The line under a part's bar. "All correct" is a claim about the MARKS, so it
 * is decided by right === total and never by whether a topic was recorded: a
 * paper whose questions name no topic (a picture paper) has no "most missed"
 * for any part, and used to read as perfect with thirty wrong.
 */
function partNote(s) {
  if (s.mostMissed) return `Most missed: ${s.mostMissed}`
  if (s.total > 0 && s.right === s.total) return 'All correct. Nothing to fix here.'
  const missed = s.total - s.right
  return `${missed} missed in this part.`
}

export default function QuizResults({
  paper,
  mode,
  marked,
  questions,
  timeUsedSec,
  flagCount,
  reason,
  unverifiedTiming,
  // 'not-first-try' when this exam earned no weekly-board points because an
  // earlier full try of the paper already exists; null otherwise.
  boardNote = null,
  // Points this exam really put on this week's board, or null.
  boardPoints = null,
  // This run was only the questions they got wrong, not the paper.
  fixup = false,
  // Set when this is a finished paper opened again: { whenMs, changed }.
  review = null,
  // topicId -> { note, practise } links for "What to work on next".
  topicLinks = {},
  freeSet,
  unlocked = false,
  // Nobody is signed in.
  visitor = false,
  onFixup,
  onRetry,
  onDone,
  // The shared back button's words and action (useBackTo).
  back,
  onOpenNote,
  onOpenGame,
}) {
  const [filter, setFilter] = useState(() => (marked.rows.some((r) => !r.correct && !r.blank) ? 'wrong' : 'all'))
  const [showAll, setShowAll] = useState(false)
  // The finish cheer, once, as the results open, and never for an old result
  // opened again (`review`). Muted by the runner's speaker button.
  // A full score leads the cheer with Level up.
  const { playFinish } = useSoundEffects()
  const finishPercent = marked.percent
  const cheer = !review
  useEffect(() => { if (cheer) playFinish(finishPercent) }, [playFinish]) // eslint-disable-line react-hooks/exhaustive-deps -- once, as the results open
  const exam = isExam(mode)
  // A practice run that stopped where the free questions stop.
  const freeRun = !exam && !unlocked && Number(freeSet?.remaining) > 0
  // Not on a fix-up run: they came to practise their mistakes.
  const showContinueLock = freeRun && !fixup
  const band = verdictBand(marked.percent)
  const questionById = useMemo(() => {
    const m = new Map()
    questions.forEach((q) => m.set(String(q.id), q))
    return m
  }, [questions])

  const finished = fixup ? 'Mistakes practised' : freeRun ? 'Free questions finished' : 'Paper finished'
  const headline = review
    ? 'Your answers'
    : reason === 'timeup'
      ? 'Time is up!'
      : band === 'strong' ? 'Great work!' : finished
  const when = review?.whenMs ? new Date(review.whenMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

  const filters = reviewFilters(marked.rows)
  const visible = filterRows(marked.rows, filter)
  const missedRows = marked.rows.filter((r) => !r.correct)
  const wrongCount = missedRows.length
  const missedQuestions = missedRows.map((r) => questionById.get(String(r.questionId))).filter(Boolean)
  const missedExplained = missedQuestions.length > 0 && explanationCoverage(missedQuestions).coverage === 1
  const showParts = hasNamedParts(marked.bySection)
  const shown = showAll ? visible : visible.slice(0, FIRST_ROWS)

  // One order on every result: the score, one main step, the other choices.
  const again = {
    label: fixup ? 'Back to the start of this quiz' : freeRun ? 'Try this free section again' : 'Try the whole paper again',
    onClick: onRetry,
  }
  const papers = { label: 'Back to past papers', onClick: onDone }
  const fix = wrongCount > 0
    ? { label: wrongCount === 1 ? 'Fix this question' : `Fix these ${wrongCount} questions`, onClick: onFixup }
    : null
  const choices = fix ? [fix, again, papers] : [papers, again]
  const facts = [
    timeUsedSec != null && `Time used ${formatDuration(timeUsedSec)}`,
    marked.blanks > 0 && `${marked.blanks} left blank`,
    exam && flagCount > 0 && `${flagCount} flagged`,
  ]

  return (
    <div className="pq">
      <div className="pq-results">
        <div className="pq-res-body">
          <div className="pq-res-top">
            <LearnerBackButton label={back.label} onClick={back.go} />
            <HomeButton to="/" />
          </div>
          <p className="pq-res-what">
            {[paper?.title || 'Past paper', exam ? 'Exam' : 'Practice', when].filter(Boolean).join(' · ')}
          </p>

          <FinishCard
            headingLevel={1}
            title={headline}
            percent={marked.percent}
            result={`${marked.right} of ${marked.total} right`}
            line={freeRun && !fixup && !review && band === 'strong' ? `${finished}.` : undefined}
            facts={facts}
            seed={marked.right}
            calm={Boolean(review)}
            focusTitle={!review}
            next={showContinueLock ? undefined : choices[0]}
            more={showContinueLock ? [] : choices.slice(1)}
            home={null}
          >
            {!exam && (
              <p className="pq-fineprint">Practice is not added to your exam record.</p>
            )}
            {/* §5.5 — an attempt that ran offline counts for the child's own
                history but never for any leaderboard. Said plainly rather than
                hidden, because a learner comparing two of their own scores
                deserves to know one was not timed against a server. */}
            {unverifiedTiming && (
              <p className="pq-fineprint">
                You sat this one offline, so the timing could not be checked. It still counts as yours.
              </p>
            )}
            {review?.changed && (
              <p className="pq-fineprint">
                This paper has changed since you did it, so the answers below may not add up to your score.
              </p>
            )}
            {exam && boardPoints > 0 && (
              <p className="pq-fineprint">
                <b>{`+${boardPoints} points.`}</b>
                {' '}
                <Link to="/papers/leaderboard" className="pq-link">See your place this week</Link>
              </p>
            )}
            {exam && boardNote === 'not-first-try' && (
              <p className="pq-fineprint">
                Leaderboard points count only on your first full try of a paper. This try still counts for your best score.
              </p>
            )}
          </FinishCard>

          {showContinueLock && (
            <>
              <PaperContinueLock
                paperId={paper?.id}
                remaining={freeSet.remaining}
                lockedTopics={freeSet.lockedSectionTitles}
                freeCount={freeSet.toQuestion}
                paperYear={paper?.year ? String(paper.year) : ''}
              />
              <div className="lhx-btn-stack pq-res-go">
                {choices.map((c) => (
                  <button key={c.label} type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={c.onClick}>
                    {c.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {visitor && !fixup && <FreeAccountCard />}

          {showParts && <div className="pq-card">
            <h3>How each part went</h3>
            {marked.bySection.map((s) => (
              <div className="pq-bar-row" key={s.key}>
                <div className="pq-bar-head">
                  <span className="pq-name">{s.name}</span>
                  <span className="pq-val">{`${s.right}/${s.total}`}</span>
                </div>
                <div className="pq-bar-track">
                  <div className={`pq-bar-fill is-${barTone(s.percent)}`} style={{ width: `${s.percent}%` }} />
                </div>
                <div className="pq-bar-note">
                  {partNote(s)}
                </div>
              </div>
            ))}
          </div>}

          {wrongCount > 0 ? (
            <div className="pq-card">
              <h3>{marked.weakTopics.length > 0 ? 'What to work on next' : 'Questions to fix'}</h3>
              {/* The numbers 1, 2, 3 already say the order; only the case with
                  no topics needs a sentence. */}
              {marked.weakTopics.length === 0 && (
                <p className="pq-sub">
                  {`You missed ${wrongCount} question${wrongCount === 1 ? '' : 's'}. This paper does not name a topic for ${wrongCount === 1 ? 'it' : 'them'}, so go through ${wrongCount === 1 ? 'it' : 'them'} one by one.`}
                </p>
              )}
              {marked.weakTopics.slice(0, 3).map((t, i) => (
                <div className="pq-focus" key={t.topicId}>
                  <div className="pq-focus-rank">{i + 1}</div>
                  <div className="pq-t">
                    <b>{t.topic || t.topicId}</b>
                    <span>
                      {`${namedPart(t.section) ? `${namedPart(t.section)} · ` : ''}lost ${t.missed} mark${t.missed > 1 ? 's' : ''}`}
                      {` (question${t.questions.length > 1 ? 's' : ''} ${t.questions.join(', ')})`}
                    </span>
                    {(topicLinks[t.topicId]?.note || topicLinks[t.topicId]?.practise) && (
                      <span className="pq-focus-actions">
                        {topicLinks[t.topicId].note && (
                          <Link className="pq-chip" to={topicLinks[t.topicId].note} onClick={() => onOpenNote(t.topicId)} aria-label={`Read the note on ${t.topic || t.topicId}`}>
                            <IconBook size={14} />
                            Read the note
                          </Link>
                        )}
                        {topicLinks[t.topicId].practise && (
                          <Link className="pq-chip" to={topicLinks[t.topicId].practise} aria-label={`Practise ${t.topic || t.topicId}`}>
                            <IconPlay size={14} />
                            Practise
                          </Link>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <p className="pq-fineprint">
                {`"${fix.label}" is practice on the ones you missed. ${missedExplained
                  ? 'Each one is explained one by one.'
                  : 'You see the right answer to each one.'}`}
              </p>
            </div>
          ) : (
            <div className="pq-card">
              <h3>Nothing to fix</h3>
              <p className="pq-sub">{`You got every ${freeRun && !fixup ? 'free question' : 'question'} right.${fixup || freeRun ? '' : ' Try the next paper.'}`}</p>
            </div>
          )}

          <div className="pq-card">
            <h3>Go through the paper</h3>
            <div className="pq-filters">
              {filters.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  className="pq-fchip"
                  aria-pressed={filter === f.id}
                  onClick={() => { setFilter(f.id); setShowAll(false) }}
                >
                  {`${f.label} ${f.count}`}
                </button>
              ))}
            </div>
            {visible.length === 0
              ? <p className="pq-sub" style={{ margin: 0 }}>Nothing here.</p>
              : shown.map((row) => (
                <AnswerRow
                  key={row.questionId}
                  row={row}
                  question={questionById.get(String(row.questionId))}
                  onOpenNote={onOpenNote}
                  onOpenGame={onOpenGame}
                />
              ))}
            {visible.length > shown.length && (
              <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => setShowAll(true)}>
                {`Show all ${visible.length}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
