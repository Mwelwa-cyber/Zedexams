/**
 * ReaderEngine — the prototype-v3 note reader (learner redesign step 3).
 *
 * Renders a `noteFormat: 'study'` block list full-screen in the learner
 * design system: a bar that stays at the top (NoteBar), kicker/title/meta,
 * the Learn / Revise segment, keyword bubbles opening the
 * word-explainer sheet, and the interactive cards (ReaderBlock.jsx).
 *
 * ONE content source, TWO views. Learn and Revise are doorways into the
 * same `notes/{id}` — this component never forks the content, it renders
 * whatever `readerCore.planNoteView` places where. Nothing is authored
 * per mode, so editing the note once changes both views by construction.
 *
 * Learn mode paces the note: sections (level-2 headings) reveal one at
 * a time behind a "Continue ▾" button (the line along the top of the screen
 * shows how far through the note the learner is) — an honest
 * reveal of real content, the same idea as the teacher studios' Live
 * Generation Canvas. Revise mode shows the whole note at once, with the
 * key points hoisted to the top, the quiz block and the label-diagram game
 * gone (the note's quiz is offered on the card at the end, NoteEnd), and the exercises folded into a closed "Practice these later"
 * accordion — collapsed rather than deleted, since they are the same
 * blocks.
 *
 * The engine brings its own chrome (the prototype hides the bottom nav
 * while reading), so mount it full-screen — not inside LearnerLayout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import './reader.css'
import {
  buildGlossary,
  assignRevealSteps,
  firstTryScore,
  groupPuffBoxes,
  normalizeKeyword,
  plainInline,
  planNoteView,
  readerMeta,
} from './readerCore'
import { blockTexts, containsPhrase, sectionStarts, startForSection, textNorms, upcomingPhrases } from './readAlongCore'
import ReaderBlock, { InlineText } from './ReaderBlock'
import PuffBoxes from './PuffBoxes'
import PuffFriend from '../../../shared/characters/PuffFriend'
import NoteSidePanel, { noteSectionId, noteSections } from './NoteSidePanel'
import NoteBar from './NoteBar'
import NoteEnd from './NoteEnd'
import { goToHeading, scrollBehavior } from './noteScroll'
import { useCurrentSection } from '../hooks/useCurrentSection'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import ReadingSettings from './ReadingSettings'
import { useReadingPrefs } from './useReadingPrefs'
import { readingClassName, readingScale } from './readingPrefsCore'
import ReadAlong, { ReadFocusContext, WordClipContext, useWordClip } from './ReadAlong'
import { clipKey } from './noteReadings'
import { textPx } from '../../../shared/utils/learnerTextSize.js'

// The "tap an underlined word" line is an instruction, so it goes once the
// learner has opened a word on this device. Storage that cannot be read
// counts as not seen: the line then shows, as it always did.
const WORD_HINT_KEY = 'zs:note:word-hint-seen'
function wordHintWasSeen() {
  try { return window.localStorage.getItem(WORD_HINT_KEY) === '1' } catch { return false }
}
function rememberWordHint() {
  try { window.localStorage.setItem(WORD_HINT_KEY, '1') } catch { /* private mode: say it again next time */ }
}

/** Word-explainer bottom sheet (prototype .word-sheet). */
function WordSheet({ entry, clipUrl = null, onClose, onReadFrom = null, voice = '' }) {
  // A recorded clip of the word and its meaning plays while the sheet is
  // open; with none recorded, nothing plays.
  useWordClip(entry ? clipUrl : null)
  // Escape and Back close the sheet; the note behind it stays where it was.
  useBackHandler(Boolean(entry), onClose, { overlay: true, web: true })
  useEffect(() => {
    if (!entry) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  return (
    <div
      className={`lhx-word-sheet ${entry ? 'is-open' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label={entry ? `Meaning of ${entry.word}` : 'Word meaning'}
      aria-hidden={!entry}
    >
      {entry && (
        <>
          <button type="button" className="lhx-word-sheet-x" aria-label="Close word meaning" onClick={onClose}>✕</button>
          <div style={{ display: 'flex', gap: 13, alignItems: 'flex-start' }}>
            <PuffFriend act="example" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className="lhx-ws-word">{entry.word}</span>
              <div className="lhx-ws-meaning"><InlineText text={entry.meaning} /></div>
              {entry.how && <div className="lhx-ws-how"><InlineText text={entry.how} /></div>}
              {(entry.examples || []).length > 0 && (
                <div className="lhx-ex-card" style={{ fontSize: textPx(13.5), marginBottom: 0 }}>
                  {entry.examples.map((ex, i) => (
                    <div key={i}><InlineText text={ex} /></div>
                  ))}
                </div>
              )}
              {onReadFrom && (
                <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm lhx-ws-read" onClick={onReadFrom} data-testid="read-from-here">
                  🔊 Read from here{voice ? ` (${voice})` : ''}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default function ReaderEngine({
  note = {},
  blocks = [],
  initialMode = 'learn',
  onBack,
  backLabel = 'Back to Notes',
  // Extra lines under the buttons of the card that ends the note.
  footer = null,
  // The learner's first name, for that card.
  name = '',
  // The note that follows: null when there is none, `{ finding: true }` while
  // the page looks, else `{ title, open }`. `onEnd(true)` tells the page the
  // end of the note is on screen, so it looks only then.
  nextNote = null,
  onEnd = null,
  // Furthest Learn-mode section the learner has reached on this device
  // (lib/learnStep.js). Revise's "Learn this properly" resumes here.
  resumeStep = 0,
  onStepReached = null,
  // "Welcome back" — when the learner stopped part-way through on an
  // earlier visit (this device or another), open by asking whether to
  // carry on from there or start over, with a short recap of the last
  // section read ({ section, heading, text } from readingResume). Opt-in:
  // without it the engine resumes silently, as it always has.
  askResume = false,
  resumeRecap = null,
  // The note's end-of-topic quiz ({ quizId, locked }), offered on the card
  // that ends the note. `locked` means this learner's
  // plan does not open quizzes: the card offers `onUnlockQuiz` instead of a
  // link the quiz runner would turn away. `best` ({ score, totalMarks }) is
  // the learner's best result on it, when they have one.
  endQuiz = null,
  onUnlockQuiz = null,
  // The learner's account has this note as finished. The Learn pass still
  // starts from the top (a re-read), so the step alone cannot say it.
  completed = false,
  // Called whenever the learner flips doorway, so the page can keep the
  // URL honest and stop writing reading progress in Revise.
  onModeChange = null,
  // Free-preview limit: the highest section step a non-paying learner may
  // see (lib/notePreview.js). null = the whole note. `lockSlot` is what
  // renders where the preview ends (the page owns the paywall, not this
  // engine). Past the limit nothing is rendered at all — hiding is not
  // enough, the lock must be the end of the page.
  previewLimit = null,
  lockSlot = null,
  // The note's recorded "Listen" reading (noteReadings.readingForNote),
  // and the lookup for its tap-to-hear word clips. Both optional.
  reading = null,
  // Listen is part of the paid note: with `listenLocked` the button stays
  // on the page and a press calls `onListenLocked` (the plan sheet) instead
  // of loading the recording.
  listenLocked = false,
  onListenLocked = null,
  wordClip = null,
}) {
  const [mode, setMode] = useState(initialMode === 'revise' ? 'revise' : 'learn')
  const cap = (n) => (previewLimit == null ? n : Math.min(n, previewLimit))
  const [shown, setShown] = useState(initialMode === 'revise' ? 0 : cap(resumeStep))
  const [word, setWord] = useState(null) // glossary entry in the sheet
  const [practiceOpen, setPracticeOpen] = useState(false)
  const continueRef = useRef(null)
  const titleRef = useRef(null)
  const bodyRef = useRef(null)
  const readRoots = useCallback(() => [titleRef.current, bodyRef.current], [])
  const [asking, setAsking] = useState(
    Boolean(askResume) && initialMode !== 'revise' && cap(resumeStep) > 0,
  )

  const glossary = useMemo(() => buildGlossary(blocks), [blocks])
  const meta = useMemo(() => readerMeta(blocks), [blocks])
  const plan = useMemo(() => planNoteView(blocks, mode), [blocks, mode])
  const { maxStep: fullMaxStep } = plan
  // A locked note is paced only as far as its free sections.
  const maxStep = cap(fullMaxStep)
  const previewEnded = previewLimit != null && fullMaxStep > previewLimit
  const paced = mode === 'learn' && maxStep > 0
  // The Learn pass is finished once its last section has been revealed —
  // on this visit or on an earlier one (resumeStep).
  const learnDone = completed || Math.max(shown, cap(resumeStep)) >= maxStep

  // The learner's first answer to each question in this reading, by block.
  const [answers, setAnswers] = useState({})
  const { steps: blockSteps } = useMemo(() => assignRevealSteps(blocks), [blocks])
  const recordAnswer = (index, ok) => {
    setAnswers((a) => (a[index] ? a : { ...a, [index]: { ok, step: blockSteps[index] ?? 0 } }))
  }
  const score = firstTryScore(answers)

  // Reading-progress bar driven by window scroll (the app scrolls the body).
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setProgress(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  const wordElRef = useRef(null) // the purple word that was tapped
  const [wordHintSeen, setWordHintSeen] = useState(wordHintWasSeen)
  const openWord = (raw, el = null) => {
    const entry = glossary.get(normalizeKeyword(raw))
    if (entry) {
      wordElRef.current = el
      setWord(entry)
      if (!wordHintSeen) { setWordHintSeen(true); rememberWordHint() }
    }
  }

  const hasWord = (raw) => glossary.has(normalizeKeyword(raw))

  // Bring the section just opened to the top of the screen, once it renders:
  // the learner starts at its heading, not at the button under it.
  const showTimerRef = useRef(null)
  useEffect(() => () => clearTimeout(showTimerRef.current), [])
  const showSection = (step) => {
    clearTimeout(showTimerRef.current)
    showTimerRef.current = setTimeout(() => {
      if (!goToHeading(noteSectionId(step))) {
        continueRef.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'center' })
      }
    }, 70)
  }

  // Listen opens sections too, with `scroll: false`: the read-along brings
  // the word it is reading into view itself.
  const advance = ({ scroll = true } = {}) => {
    setShown((s) => {
      const next = Math.min(s + 1, maxStep)
      onStepReached?.(next)
      return next
    })
    if (scroll) showSection(Math.min(shown + 1, maxStep))
  }

  // Listen: when the voice reaches words that are not on screen yet, open
  // the part of the note that holds them — the picture card it is reading
  // (tap-to-explore), or, in Learn, the next section. Only words that are
  // really in the note count, so the reading never opens a section it
  // does not cover.
  const [readFocus, setReadFocus] = useState(null)
  const shownRef = useRef(shown)
  const advanceRef = useRef(advance)
  useEffect(() => {
    shownRef.current = shown
    advanceRef.current = advance
  })
  // A section asked for but not rendered yet counts as open, so the
  // reading never opens two sections for one phrase.
  const askedRef = useRef({ from: -1, to: -1 })
  const openTo = useCallback(() => {
    const a = askedRef.current
    return a.from === shownRef.current ? a.to : shownRef.current
  }, [])
  const openNext = useCallback(() => {
    const now = openTo()
    askedRef.current = { from: shownRef.current, to: now + 1 }
    advanceRef.current({ scroll: false })
  }, [openTo])
  // Every block with its AUTHORED section: a key-points line that Learn
  // leaves out still belongs to its section.
  const readTexts = useMemo(() => {
    const { steps } = assignRevealSteps(blocks)
    return (blocks || []).map((block, index) => (block && block.type !== 'glossary' ? {
      step: steps[index] ?? 0,
      words: block.type === 'tapexplore' ? [] : textNorms(blockTexts(block, plainInline).join(' ')),
      cards: block.type === 'tapexplore'
        ? (block.items || []).map((it) => ({ key: it.key || it.name, words: textNorms(blockTexts(it, plainInline).join(' ')) }))
        : [],
    } : null)).filter(Boolean)
  }, [blocks])
  const readCards = useMemo(() => readTexts.flatMap((e) => e.cards), [readTexts])
  // How far through the picture cards the reading has gone; listening
  // again from the start (or going back) starts the count again.
  const cardsRead = useRef({ i: -1, n: -1 })
  const onReadMissing = useCallback((spokenNorms, i) => {
    if (i < cardsRead.current.i) cardsRead.current.n = -1
    cardsRead.current.i = i
    const phrases = upcomingPhrases(spokenNorms, i)
    // A short phrase ("food tube") as the voice starts a new part.
    const pairs = upcomingPhrases(spokenNorms, i, 2, 2).filter((p) => p.every((w) => w.length >= 4))
    const open = openTo()
    // Only this section and the next one count: the reading never jumps
    // ahead into parts it doesn't cover.
    const near = readTexts.filter((e) => !paced || e.step <= open + 1)
    // A part already open covers its words, shown on the page or not
    // (Learn leaves the key-points line out).
    const covered = (e) => !paced || e.step <= open
    for (const list of [phrases, pairs]) {
      if (list.length === 0) continue
      const has = (words) => list.some((p) => containsPhrase(words, p))
      for (const e of near) {
        // The voice only moves forward: a few words that also sit on a
        // card it has already read ("food mixes with ...", "gall bladder"
        // in a later part) never send it back to that card.
        const card = e.cards.find((c) => readCards.indexOf(c) > cardsRead.current.n && has(c.words))
        if (card) {
          cardsRead.current.n = readCards.indexOf(card)
          if (paced && e.step > open) openNext()
          setReadFocus({ key: card.key, n: Date.now() })
          return
        }
      }
      // Words in a part already open (said a little differently, or not
      // shown in this mode): nothing to open.
      if (near.some((e) => covered(e) && has(e.words))) return
      if (paced && near.some((e) => e.step === open + 1 && has(e.words))) {
        setReadFocus({ key: null, n: Date.now() }) // a card the reading opened closes
        openNext()
        return
      }
    }
  }, [readTexts, readCards, paced, openTo, openNext])
  const onReadLeaveCard = useCallback(() => {
    setReadFocus((f) => (f && f.key == null ? f : { key: null, n: Date.now() }))
  }, [])

  // Listen carries on where the learner is: in Learn, at the start of the
  // last section they opened (on this visit or an earlier one), with a
  // button beside it to start from the beginning instead.
  const readAlongRef = useRef(null)
  const sectionWords = useMemo(() => readTexts.map((e) => ({
    step: e.step,
    words: e.cards.length ? e.cards.flatMap((c) => c.words) : e.words,
  })), [readTexts])
  const listenFrom = reading && paced && shown > 0 ? shown : 0
  const listenFromHeading = useMemo(() => {
    if (!listenFrom) return null
    const { steps } = assignRevealSteps(blocks)
    const i = (blocks || []).findIndex((b, n) => b?.type === 'heading' && (b.level ?? 2) === 2 && steps[n] === listenFrom)
    return i >= 0 ? plainInline(blocks[i].text || '').replace(/\s*\p{Extended_Pictographic}+\s*$/u, '').trim() || `Section ${listenFrom}` : `Section ${listenFrom}`
  }, [blocks, listenFrom])
  const listenStart = useCallback(
    (spokenNorms) => startForSection(sectionStarts(spokenNorms, sectionWords), listenFrom),
    [sectionWords, listenFrom],
  )
  // A tap on any word of a recorded note reads from that word. Buttons,
  // links, pictures and open cards keep their own taps.
  const onNoteTap = (e) => {
    if (!reading || e.defaultPrevented || e.button > 0) return
    const t = e.target
    if (!t || typeof t.closest !== 'function') return
    if (t.closest('button, a, input, textarea, select, label, summary, img, svg, [role="button"], [role="tab"], [role="dialog"], .lhx-resume')) return
    const sel = typeof window.getSelection === 'function' ? window.getSelection() : null
    if (sel && !sel.isCollapsed) return
    readAlongRef.current?.readFromPoint(e.clientX, e.clientY)
  }
  const readFromWord = () => {
    const el = wordElRef.current
    setWord(null)
    if (el && el.isConnected) readAlongRef.current?.readFromElement(el)
  }

  // Flipping doorway never re-enters content — it re-places the SAME
  // blocks (readerCore.planNoteView). Learn resumes at the furthest
  // section already reached rather than restarting the note.
  // "Carry on from section 3" opens section 3 and goes to it.
  const carryOn = () => {
    setAsking(false)
    advance()
  }
  const startOver = () => {
    setAsking(false)
    setShown(0)
    window.scrollTo?.({ top: 0, behavior: scrollBehavior() })
  }

  const switchMode = (m) => {
    setAsking(false)
    setMode(m)
    setWord(null)
    setPracticeOpen(false)
    // Sections opened on this visit stay open: `resumeStep` is only where
    // the learner was when the note loaded.
    if (m === 'learn') setShown((s) => Math.max(s, cap(resumeStep)))
    onModeChange?.(m)
    window.scrollTo?.({ top: 0, behavior: scrollBehavior() })
  }

  const renderEntry = ({ block, index, sectionNumber }) => (
    <ReaderBlock
      key={block.id || index}
      block={block}
      sectionNumber={sectionNumber}
      sectionId={sectionNumber != null ? noteSectionId(sectionNumber) : undefined}
      onWord={openWord}
      hasWord={hasWord}
      onAnswer={(ok) => recordAnswer(index, ok)}
      revealed={mode === 'revise'}
    />
  )
  // Boxes of Puff's that stand together are drawn together: they share one Puff.
  const renderEntries = (entries) => groupPuffBoxes(entries, (e) => e.block).map((group) => (
    group.length === 1 ? renderEntry(group[0])
      : <PuffBoxes key={group[0].block.id || group[0].index} blocks={group.map((e) => e.block)} onWord={openWord} />
  ))

  // Learn paces the body one section at a time; Revise renders it whole.
  const inPreview = (entries) => (
    previewLimit == null ? entries : entries.filter((e) => e.step <= previewLimit)
  )
  const bodyEntries = paced ? plan.main.filter((e) => e.step <= shown) : inPreview(plan.main)
  // The card that ends the note offers its quiz, so the same button is not
  // drawn just above it as well.
  const onEndCard = ({ block, step }) => !previewEnded && step === fullMaxStep
    && block.type === 'quiz' && endQuiz && !endQuiz.locked && block.quizId === endQuiz.quizId
  const body = renderEntries(bodyEntries.filter((e) => !onEndCard(e)))

  const waiting = asking && mode === 'learn'
  const atEnd = !previewEnded && !waiting && (!paced || shown >= maxStep)
  useEffect(() => { onEnd?.(atEnd) }, [onEnd, atEnd])

  // Where the learner is, for the bar at the top and the list on a computer.
  const sections = useMemo(() => noteSections(blocks), [blocks])
  const openKey = bodyEntries.map((e) => e.sectionNumber).filter((n) => n != null).join(',')
  const openSections = useMemo(() => new Set(openKey ? openKey.split(',').map(Number) : []), [openKey])
  const onPage = useMemo(
    () => (waiting ? [] : sections.filter((s) => openSections.has(s.number))),
    [waiting, sections, openSections],
  )
  const current = useCurrentSection(onPage)
  const goToSection = (n) => {
    setAsking(false)
    setWord(null)
    showSection(n)
  }
  // What a grey section is waiting for.
  const free = previewLimit == null ? sections.length : previewLimit
  const grey = sections.filter((s) => !openSections.has(s.number))
  const greyLine = grey.length === 0 ? ''
    : grey.every((s) => s.number > free) ? 'The grey sections need a plan.'
      : mode === 'revise' ? 'The grey sections are in Learn.'
        : `The grey sections open as you read on.${previewEnded ? ' The last ones need a plan.' : ''}`

  const hasKeywords = glossary.size > 0

  // Reading settings (text size, font, page style) — remembered on this
  // device and applied to the note body only, so the back row, the mode
  // switch and the side panel keep their size whatever the learner picks.
  const [readingPrefs, setReadingPrefs] = useReadingPrefs()
  const bodyClass = ['lhx-note-body', readingClassName(readingPrefs)].filter(Boolean).join(' ')
  const bodyStyle = { '--rp-scale': readingScale(readingPrefs.size) }

  return (
    <WordClipContext.Provider value={wordClip}>
    <ReadFocusContext.Provider value={readFocus}>
    <div className="lhx">
      <div className="lhx-note-prog" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
      <NoteBar
        backLabel={backLabel}
        onBack={onBack}
        sections={sections}
        open={openSections}
        current={current}
        onPick={goToSection}
        greyLine={greyLine}
      >
        <ReadingSettings prefs={readingPrefs} onChange={setReadingPrefs} />
      </NoteBar>
      <div className="lhx-page" style={{ paddingBottom: 40 }}>

        <div>
          {note.kicker && <div className="lhx-note-kicker">{note.kicker}</div>}
          <h1 className="lhx-note-title" ref={titleRef} onClick={onNoteTap}>{note.title}</h1>
          {/* One row: how long it is, and the two doorways. The number of
              sections is on the bar above (and in the list on a computer). */}
          <div className="lhx-note-headrow">
            <p className="lhx-note-meta">
              {meta.minutes} min read
              {completed && <span className="lhx-note-done"> · ✓ Finished</span>}
            </p>
            <div className="lhx-seg lhx-note-mode" role="tablist" aria-label="Reading mode">
              <button type="button" role="tab" aria-selected={mode === 'learn'} className="lhx-seg-btn" onClick={() => switchMode('learn')}>
                Learn
              </button>
              <button type="button" role="tab" aria-selected={mode === 'revise'} className="lhx-seg-btn" onClick={() => switchMode('revise')}>
                Revise
              </button>
            </div>
          </div>
          <ReadAlong
            ref={readAlongRef}
            reading={reading}
            locked={listenLocked}
            onLocked={onListenLocked}
            getRoots={readRoots}
            onMissing={onReadMissing}
            onLeaveCard={onReadLeaveCard}
            startAt={listenFrom ? listenStart : null}
            resumeLabel={listenFromHeading}
            onStart={() => setAsking(false)}
          />
          {/* Said until the learner has opened one word on this device. */}
          {hasKeywords && mode === 'learn' && !wordHintSeen && (
            <p className="lhx-note-hint">Tap an underlined word to see what it means and how to use it.</p>
          )}
          {/* Revising a topic never taught: offer the guided pass, resumed
              at the first section still un-revealed. */}
          {mode === 'revise' && !learnDone && (
            <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block lhx-learn-properly" onClick={() => switchMode('learn')}>
              ▶ Learn this properly
            </button>
          )}
        </div>

        <div className={bodyClass} style={bodyStyle} data-testid="note-body" ref={bodyRef} onClick={onNoteTap}>
          {/* Revise hoists the key points above the note body. They are
              POSITIONED here, never re-entered — the same keypoints
              block the author wrote once. */}
          {waiting && (
            <ResumePrompt
              step={cap(resumeStep)}
              maxStep={maxStep}
              total={fullMaxStep}
              recap={resumeRecap}
              onCarryOn={carryOn}
              onStartOver={startOver}
            />
          )}

          {renderEntries(inPreview(plan.top))}

          {!waiting && body}

          {/* Practice these later — the exercises Revise collapses.
              Children stay unmounted until the accordion is opened, so a
              closed panel cannot answer a question the learner never
              saw, and revision stays a reading pass. */}
          {mode === 'revise' && inPreview(plan.practice).length > 0 && (
            <div className="lhx-revise-practice">
              <button
                type="button"
                className="lhx-revise-practice-head"
                aria-expanded={practiceOpen}
                onClick={() => setPracticeOpen((o) => !o)}
              >
                <span>✏️ Practice these later</span>
                <span className="lhx-revise-practice-count">
                  {inPreview(plan.practice).length} {inPreview(plan.practice).length === 1 ? 'exercise' : 'exercises'}
                  <i aria-hidden="true">{practiceOpen ? '▴' : '▾'}</i>
                </span>
              </button>
              {practiceOpen && <div>{renderEntries(inPreview(plan.practice))}</div>}
            </div>
          )}

          {paced && shown < maxStep && !asking && (
            <button ref={continueRef} type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-rv-continue" onClick={() => advance()}>
              {shown === 0 ? "Let's begin ▾" : 'Continue ▾'}
            </button>
          )}

          {/* The free preview ends here: the lock replaces everything that
              would have followed, the card that ends a finished note too. In Learn it appears
              once the last free section is revealed; Revise shows the whole
              preview at once, so it appears straight away. */}
          {previewEnded && (mode === 'revise' || shown >= maxStep) && lockSlot}

          {/* How the note's own questions went, first tries only. */}
          {mode === 'learn' && atEnd && score && (
            <FirstTryLine score={score} sections={sections} onPick={goToSection} />
          )}

          {/* One card ends the note, in both views: the next thing to do, the
              other choices, and the way back. */}
          {atEnd && (
            <NoteEnd
              mode={mode}
              endQuiz={endQuiz}
              nextNote={nextNote}
              name={name}
              backLabel={backLabel}
              onBack={onBack}
              onUnlockQuiz={onUnlockQuiz}
              onRevise={() => switchMode('revise')}
            >
              {footer}
            </NoteEnd>
          )}
        </div>
      </div>

      {/* Computers only (CSS, ≥1000px): the note's contents,
          reading progress and the end quiz, in the gutter the learner
          sidebar would use. The note is mounted outside LearnerLayout,
          so that gutter was empty before. */}
      <NoteSidePanel
        blocks={blocks}
        sections={sections}
        open={openSections}
        current={current}
        onPick={goToSection}
        progress={progress}
        previewLimit={previewLimit}
      />

      <WordSheet
        entry={word}
        clipUrl={word ? wordClip?.(clipKey('word', word.word)) ?? null : null}
        onClose={() => setWord(null)}
        onReadFrom={reading ? readFromWord : null}
        voice={reading?.voice || ''}
      />
    </div>
    </ReadFocusContext.Provider>
    </WordClipContext.Provider>
  )
}

// The questions in the note, first tries only, with a way back to the
// sections where one was missed.
function FirstTryLine({ score, sections, onPick }) {
  const { right, total, missed } = score
  const again = missed.map((n) => sections.find((s) => s.number === n)).filter(Boolean)
  const line = right === total
    ? `You got ${total === 1 ? 'the question' : `all ${total} questions`} right first time. Well done!`
    : right === 0
      ? `You tried ${total} ${total === 1 ? 'question' : 'questions'} in this note.`
      : `You got ${right} out of ${total} questions right first time.`
  return (
    <div className="lhx-first-try" data-testid="first-try">
      <p className="lhx-first-try-line">{line}</p>
      {again.length > 0 && (
        <>
          <p className="lhx-first-try-sub">Look again at:</p>
          {again.map((s) => (
            <button key={s.number} type="button" className="lhx-first-try-link" onClick={() => onPick(s.number)}>
              Section {s.number}: {s.label}
            </button>
          ))}
        </>
      )}
    </div>
  )
}

// "Welcome back" — carry on from where they stopped, or start over.
// `maxStep` is the last section they may open, `total` the whole note's.
function ResumePrompt({ step, maxStep, total: all, recap, onCarryOn, onStartOver }) {
  const last = Math.max(maxStep, 1)
  const total = Math.max(all || 0, last)
  return (
    <section className="lhx-resume" aria-label="Carry on where you stopped" data-testid="resume-prompt">
      <div className="lhx-resume-kicker">Welcome back!</div>
      <p className="lhx-resume-where">
        You stopped after section {step} of {total}
        {recap?.heading ? <>: <b>{recap.heading}</b></> : null}
      </p>
      {recap?.text && (
        <p className="lhx-resume-recap"><span>Quick reminder:</span> {recap.text}</p>
      )}
      <div className="lhx-resume-actions">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onCarryOn}>
          ▶ Carry on from section {Math.min(step + 1, last)}
        </button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={onStartOver}>
          ↺ Start over
        </button>
      </div>
    </section>
  )
}
