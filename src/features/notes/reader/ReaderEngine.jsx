/**
 * ReaderEngine — the prototype-v3 note reader (learner redesign step 3).
 *
 * Renders a `noteFormat: 'study'` block list full-screen in the learner
 * design system: reading-progress bar, back row, kicker/title/meta,
 * the 📖 Learn / ⚡ Revise segment, keyword bubbles opening the
 * word-explainer sheet, and the interactive cards (ReaderBlock.jsx).
 *
 * ONE content source, TWO views. Learn and Revise are doorways into the
 * same `notes/{id}` — this component never forks the content, it renders
 * whatever `readerCore.planNoteView` places where. Nothing is authored
 * per mode, so editing the note once changes both views by construction.
 *
 * Learn mode paces the note: sections (level-2 headings) reveal one at
 * a time behind a "Continue ▾" button with progress dots — an honest
 * reveal of real content, the same idea as the teacher studios' Live
 * Generation Canvas. Revise mode shows the whole note at once, with the
 * key points hoisted to the top, the quiz and the label-diagram game
 * gone, and the exercises folded into a closed "Practice these later"
 * accordion — collapsed rather than deleted, since they are the same
 * blocks.
 *
 * The engine brings its own chrome (the prototype hides the bottom nav
 * while reading), so mount it full-screen — not inside LearnerLayout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import './reader.css'
import {
  buildGlossary,
  assignRevealSteps,
  normalizeKeyword,
  plainInline,
  planNoteView,
  readerMeta,
} from './readerCore'
import { blockTexts, containsPhrase, sectionStarts, startForSection, textNorms, upcomingPhrases } from './readAlongCore'
import ReaderBlock, { InlineText, ZED_ART } from './ReaderBlock'
import NoteSidePanel, { noteSectionId } from './NoteSidePanel'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import ReadingSettings from './ReadingSettings'
import { useReadingPrefs } from './useReadingPrefs'
import { readingClassName, readingScale } from './readingPrefsCore'
import ReadAlong, { ReadFocusContext, WordClipContext, useWordClip } from './ReadAlong'
import { clipKey } from './noteReadings'

/** Word-explainer bottom sheet (prototype .word-sheet). */
function WordSheet({ entry, clipUrl = null, onClose, onReadFrom = null, voice = '' }) {
  // A recorded clip of the word and its meaning plays while the sheet is
  // open; with none recorded, nothing plays.
  useWordClip(entry ? clipUrl : null)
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
            <img src={ZED_ART} alt="" aria-hidden="true" style={{ width: 48, height: 60, objectFit: 'contain', flexShrink: 0, borderRadius: 10 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className="lhx-ws-word">{entry.word}</span>
              <div className="lhx-ws-meaning"><InlineText text={entry.meaning} /></div>
              {entry.how && <div className="lhx-ws-how"><InlineText text={entry.how} /></div>}
              {(entry.examples || []).length > 0 && (
                <div className="lhx-ex-card" style={{ fontSize: '13.5px', marginBottom: 0 }}>
                  {entry.examples.map((ex, i) => (
                    <div key={i}><InlineText text={ex} /></div>
                  ))}
                </div>
              )}
              {onReadFrom && (
                <button type="button" className="lhx-btn lhx-btn-soft lhx-ws-read" onClick={onReadFrom} data-testid="read-from-here">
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
  footer = null,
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
  // The note's end-of-topic quiz ({ quizId, quizTitle, locked }), offered
  // on the card that closes the Learn pass. `locked` means this learner's
  // plan does not open quizzes: the card offers `onUnlockQuiz` instead of a
  // link the quiz runner would turn away.
  endQuiz = null,
  onUnlockQuiz = null,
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
  const learnDone = Math.max(shown, cap(resumeStep)) >= maxStep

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
  const openWord = (raw, el = null) => {
    const entry = glossary.get(normalizeKeyword(raw))
    if (entry) { wordElRef.current = el; setWord(entry) }
  }

  const advance = () => {
    setShown((s) => {
      const next = Math.min(s + 1, maxStep)
      onStepReached?.(next)
      return next
    })
    // Bring the next section's continue point into view once it renders.
    setTimeout(() => continueRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }), 70)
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
    advanceRef.current()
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
  const carryOn = () => {
    setAsking(false)
    setTimeout(() => continueRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }), 70)
  }
  const startOver = () => {
    setAsking(false)
    setShown(0)
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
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
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  const renderEntry = ({ block, index, sectionNumber }) => (
    <ReaderBlock
      key={block.id || index}
      block={block}
      sectionNumber={sectionNumber}
      sectionId={sectionNumber != null ? noteSectionId(sectionNumber) : undefined}
      onWord={openWord}
      revealed={mode === 'revise'}
    />
  )

  // Learn paces the body one section at a time; Revise renders it whole.
  const inPreview = (entries) => (
    previewLimit == null ? entries : entries.filter((e) => e.step <= previewLimit)
  )
  const bodyEntries = paced ? plan.main.filter((e) => e.step <= shown) : inPreview(plan.main)
  const body = bodyEntries.map(renderEntry)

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
      <div className="lhx-page" style={{ paddingBottom: 40 }}>
        <div className="lhx-note-toprow">
          <div className="lhx-back-row">
            <LearnerBackButton label={backLabel} onClick={onBack} />
          </div>
          <ReadingSettings prefs={readingPrefs} onChange={setReadingPrefs} />
        </div>

        <div>
          {note.kicker && <div className="lhx-note-kicker">{note.kicker}</div>}
          <h1 className="lhx-note-title" ref={titleRef} onClick={onNoteTap}>{note.title}</h1>
          <p className="lhx-note-meta">
            {meta.minutes} min read · {meta.sections} {meta.sections === 1 ? 'section' : 'sections'}
          </p>
          <div className="lhx-seg lhx-note-mode" role="tablist" aria-label="Reading mode">
            <button type="button" role="tab" aria-selected={mode === 'learn'} className="lhx-seg-btn" onClick={() => switchMode('learn')}>
              📖 Learn
            </button>
            <button type="button" role="tab" aria-selected={mode === 'revise'} className="lhx-seg-btn" onClick={() => switchMode('revise')}>
              ⚡ Revise
            </button>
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
          {hasKeywords && mode === 'learn' && (
            <p className="lhx-note-hint">💡 Tap any purple word to see how to use it, with extra examples.</p>
          )}
          {/* Revising a topic never taught: offer the guided pass, resumed
              at the first section still un-revealed. */}
          {mode === 'revise' && !learnDone && (
            <button type="button" className="lhx-btn lhx-btn-block lhx-learn-properly" onClick={() => switchMode('learn')}>
              ▶ Learn this properly
            </button>
          )}
        </div>

        <div className={bodyClass} style={bodyStyle} data-testid="note-body" ref={bodyRef} onClick={onNoteTap}>
          {/* Revise hoists the key points above the note body. They are
              POSITIONED here, never re-entered — the same keypoints
              block the author wrote once. */}
          {asking && mode === 'learn' && (
            <ResumePrompt
              step={cap(resumeStep)}
              maxStep={maxStep}
              recap={resumeRecap}
              onCarryOn={carryOn}
              onStartOver={startOver}
            />
          )}

          {inPreview(plan.top).map(renderEntry)}

          {!(asking && mode === 'learn') && body}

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
              {practiceOpen && <div>{inPreview(plan.practice).map(renderEntry)}</div>}
            </div>
          )}

          {paced && shown < maxStep && !asking && (
            <>
              <div className="lhx-rv-dots" aria-hidden="true">
                {Array.from({ length: maxStep + 1 }, (_, i) => (
                  <span key={i} className={`lhx-rv-dot ${i === shown ? 'is-on' : ''}`} />
                ))}
              </div>
              <button ref={continueRef} type="button" className="lhx-btn lhx-btn-block lhx-rv-continue" onClick={advance}>
                {shown === 0 ? "Let's begin ▾" : 'Continue ▾'}
              </button>
            </>
          )}

          {/* The free preview ends here: the lock replaces everything that
              would have followed — the "saved" card and the footer too,
              because both announce a finished note. In Learn it appears
              once the last free section is revealed; Revise shows the whole
              preview at once, so it appears straight away. */}
          {previewEnded && (mode === 'revise' || shown >= maxStep) && lockSlot}

          {/* End of the Learn pass: the note is already in the Notes tab
              — say so, and open the revision doorway onto the same note
              rather than leaving the learner to find it. */}
          {mode === 'learn' && shown >= maxStep && !previewEnded && endQuiz && (
            <div className="lhx-end-quiz" data-testid="end-quiz">
              <div className="lhx-end-quiz-title">🎉 You finished this note!</div>
              {endQuiz.locked ? (
                <>
                  <p className="lhx-end-quiz-sub">The quiz for this note needs an active plan.</p>
                  <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => onUnlockQuiz?.()}>
                    🔒 See plans to take the quiz
                  </button>
                </>
              ) : (
                <>
                  <p className="lhx-end-quiz-sub">Ready to test yourself? The quiz shows what stuck.</p>
                  <Link to={`/quiz/${endQuiz.quizId}`} className="lhx-btn lhx-btn-primary lhx-btn-block">
                    📝 Take the {endQuiz.quizTitle || 'topic quiz'}
                  </Link>
                </>
              )}
            </div>
          )}

          {mode === 'learn' && shown >= maxStep && !previewEnded && (
            <div className="lhx-saved-note">
              <div className="lhx-saved-note-line">📌 Saved to your Notes for revision</div>
              <button type="button" className="lhx-btn lhx-btn-block" onClick={() => switchMode('revise')}>
                ⚡ Revise this in Notes
              </button>
            </div>
          )}

          {(!paced || shown >= maxStep) && !previewEnded && footer}
        </div>
      </div>

      {/* Tablets and computers only (CSS, ≥1000px): the note's contents,
          reading progress and the end quiz, in the gutter the learner
          sidebar would use. The note is mounted outside LearnerLayout,
          so that gutter was empty before. */}
      <NoteSidePanel
        blocks={blocks}
        renderedEntries={bodyEntries}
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

// "Welcome back" — carry on from where they stopped, or start over.
function ResumePrompt({ step, maxStep, recap, onCarryOn, onStartOver }) {
  const total = Math.max(maxStep, 1)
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
          ▶ Carry on from section {Math.min(step + 1, total)}
        </button>
        <button type="button" className="lhx-btn lhx-btn-soft lhx-btn-block" onClick={onStartOver}>
          ↺ Start over
        </button>
      </div>
    </section>
  )
}
