/**
 * The spelling ladder, as a path.
 *
 * A path rather than a list, because a list of 100 stages is a wall and a path
 * is something a child can feel themselves climbing. Chapters group the stages
 * by WHAT MAKES THE WORDS HARD — double letters, silent letters, -ie/-ei,
 * suffix rules — which is how spelling is actually taught and is a real
 * difficulty ladder rather than an arbitrary ordering.
 *
 * WHAT THIS SCREEN DELIBERATELY DOES NOT HAVE, from the mock-up's own warning:
 * no lives, no energy meter, no wait-or-pay, no paid retries, nothing that can
 * stop a child practising. Every cleared stage stays open forever and replaying
 * one can only ever raise its rating.
 *
 * A LOCKED STAGE IS STILL DRAWN. Seeing what is coming is most of what makes a
 * ladder feel like one, and a locked chapter shows its name and its blurb so
 * the learner knows silent letters are next. It is not tappable, and it says
 * why rather than doing nothing when tapped.
 *
 * ONE CHAPTER IS ON SCREEN AT A TIME, as in the games mockup. The ladder is
 * ~100 stages; drawing every node of every chapter puts several hundred
 * elements on a cheap phone for a screen where only one chapter matters. The
 * chapter list (chips on a phone, a card on a computer) moves between them.
 *
 * ON A COMPUTER THE PAGE IS TWO COLUMNS: the trail on the left, and on the
 * right the chapter's progress, what is next, how to play and the chapters.
 * On a phone the same parts stack, and "Play stage N" stays in reach at the
 * bottom of the screen.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { TRICKY_STAGE } from '../lib/spellingMapCore'
import { resumeLeft } from '../lib/spellingProgressCore'
import BottomSheet from '../../../shared/components/BottomSheet'
import { showTop } from '../lib/showTop'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'

function Stars({ count, label }) {
  return (
    <span className="lhx-sp-stars" aria-label={label || `${count} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < count ? '' : 'is-off'} aria-hidden="true">★</span>
      ))}
    </span>
  )
}

/* ── the trail's geometry ────────────────────────────────────────────
 *
 * Every stop is one row of a fixed height, with its circle on the left or the
 * right track in turn, so the path between them can be drawn as one curve
 * through known points. x is a percentage of the list's width and y is in
 * pixels: the SVG stretches sideways only (preserveAspectRatio="none") and
 * `vector-effect: non-scaling-stroke` keeps the line the same weight.
 */
export const TRAIL_ROW = 96
export const TRAIL_X = Object.freeze({ left: 14, right: 30 })
const trackOf = (i) => (i % 2 ? 'left' : 'right')
const trailPoint = (i) => [TRAIL_X[trackOf(i)], i * TRAIL_ROW + TRAIL_ROW / 2]

/** The curve through rows `from`..`to`, or '' when there is nothing to join. */
export function trailPath(from, to) {
  if (!(to > from)) return ''
  const [x0, y0] = trailPoint(from)
  let d = `M ${x0} ${y0}`
  for (let i = from; i < to; i += 1) {
    const [xa, ya] = trailPoint(i)
    const [xb, yb] = trailPoint(i + 1)
    d += ` C ${xa} ${ya + TRAIL_ROW / 2}, ${xb} ${yb - TRAIL_ROW / 2}, ${xb} ${yb}`
  }
  return d
}

const stagesOf = (chapter) => (chapter?.nodes || []).filter((n) => n.kind !== 'tricky')

/** Stages in a chapter, how many are done, and how many are left. */
export function chapterCounts(chapter) {
  const stages = stagesOf(chapter)
  const done = stages.filter((n) => n.state === 'done').length
  return { total: stages.length, done, left: stages.length - done }
}

/** "Done", "5 of 12" or "Locked": the word beside a chapter in the list. */
export function chapterStatus(chapter) {
  const { total, done } = chapterCounts(chapter)
  if (total > 0 && done >= total) return 'Done'
  if (chapter?.locked) return 'Locked'
  return `${done} of ${total}`
}

export default function SpellingStageMap({
  map,
  grade,
  onPickStage,
  onPickTricky,
  onExit,
  synced = true,
  // Story Trail draws its trail with this map too; Spelling passes neither.
  title = 'Spelling',
  // The rest is what the games mockup adds around the trail. Each is left out
  // of the page when its prop is: a game that passes none gets the trail, the
  // chapter card, the chapter list and the key.
  subject = '',
  description = '',
  howTo = [],
  nextMeta = null,
}) {
  const { chapters, currentStage, currentChapter, totalStars } = map
  // ONE CHAPTER AT A TIME, as in the mockup. It opens on the chapter the
  // learner is in; the chapter list moves to any other, locked ones too,
  // because seeing what is coming is most of what makes a ladder feel like one.
  const [shownId, setShownId] = useState(currentChapter?.id ?? chapters[0]?.id ?? null)
  const currentRef = useRef(null)
  // On a phone the list of chapters is folded behind "All chapters" on the
  // chapter card, so the trail starts on the first screen instead of under
  // nine chips. On a computer the list is always open in the side column
  // (spelling.css), and this is not drawn.
  const [chaptersOpen, setChaptersOpen] = useState(false)
  const chapToggleRef = useRef(null)

  // Land the learner on the stage they are about to play, not at stage 1 —
  // in a long chapter that is a long scroll to reach the only tappable node.
  // The first few stages are near the top already: moving the page for them
  // only hid the name of the game and the way back from a new learner.
  useEffect(() => {
    const at = (currentChapter?.nodes || []).findIndex((n) => n.state === 'current')
    if (at < 3) return
    // Feature-detected: `scrollIntoView` is absent in jsdom and in a handful
    // of older WebViews, and an unguarded call there throws during mount and
    // takes the whole map down rather than merely not scrolling.
    const node = currentRef.current
    if (typeof node?.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'center', behavior: 'auto' })
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const chapter = useMemo(
    () => chapters.find((c) => c.id === shownId) || currentChapter || chapters[0] || null,
    [chapters, shownId, currentChapter],
  )
  const counts = chapterCounts(chapter)
  const nodes = chapter?.nodes || []
  // The trophy is the last stop on the trail, one row past the last stage.
  const rows = nodes.length + (chapter ? 1 : 0)
  const won = counts.total > 0 && counts.done >= counts.total
  // The green part of the path: up to the stop to play, or the whole trail
  // once the chapter is finished. A locked chapter has none.
  const nowAt = nodes.findIndex((n) => n.state === 'current')
  const greenTo = won ? rows - 1 : nowAt
  const hasPractice = nodes.some((n) => n.kind === 'tricky')

  const next = useMemo(() => {
    for (const c of chapters) {
      const node = c.nodes.find((n) => n.kind !== 'tricky' && n.state === 'current')
      if (node) return { node, chapter: c }
    }
    return null
  }, [chapters])
  const nextChips = next ? (typeof nextMeta === 'function' ? nextMeta(next.node, next.chapter) : nextMeta) || [] : []

  return (
    <div className="lhx-sp-map" ref={showTop}>
      <LearnerPageTop
        back={{ label: 'Back to Games', go: onExit }}
        title={title}
        action={<span className="lhx-sp-starchip" aria-label={`${totalStars} stars earned`}>⭐ {totalStars}</span>}
      />

      <div className="lhx-sp-map-about">
        <span className="lhx-sp-map-chip">Grade {grade}</span>
        {subject && <span className="lhx-sp-map-chip">{subject}</span>}
        {description && <p className="lhx-sp-map-desc">{description}</p>}
      </div>

      {!synced && (
        // Said plainly rather than implied. A learner whose record has not
        // reached the server is still playing on a real record — it is the
        // one on this device — and the honest line is which one it is.
        <p className="lhx-sp-offline" role="status">
          Playing offline. Your progress is saved on this device and will sync when you are back online.
        </p>
      )}

      {!chapters.length && (
        <p className="lhx-sp-empty">
          No spelling words are ready for Grade {grade} yet. Check back soon.
        </p>
      )}

      {chapter && (
        <div className="lhx-sp-cols">
          <section className="lhx-sp-chapcard" aria-label="This chapter">
            <span className="lhx-sp-chapcard-n" aria-hidden="true">{chapter.index}</span>
            <div className="lhx-sp-chapcard-text">
              <span className="lhx-sp-chapter-n">
                Chapter {chapter.index} of {chapter.total}
                {chapter.locked ? ' · locked' : ''}
              </span>
              <h2 className="lhx-sp-chapter-t">{chapter.title}</h2>
              {chapter.blurb && <p className="lhx-sp-chapter-d">{chapter.blurb}</p>}
            </div>
            <span className="lhx-sp-chapter-bar" aria-label={`${chapter.progressPct}% of this chapter cleared`}>
              <i style={{ width: `${chapter.progressPct}%` }} />
            </span>
            <p className="lhx-sp-chapcard-count">
              <b>{counts.done} of {counts.total} stages done</b>
              <span>{counts.left > 0 ? `${counts.left} to go` : 'All done'}</span>
            </p>
            {chapters.length > 1 && (
              <button
                type="button"
                ref={chapToggleRef}
                className="lhx-sp-chaptoggle"
                aria-expanded={chaptersOpen}
                aria-controls="lhx-sp-chapnav"
                onClick={() => setChaptersOpen((open) => !open)}
              >
                <span>All chapters</span>
                <span className="lhx-sp-chaptoggle-n">{chapters.length} chapters</span>
                <span className={`lhx-sp-chaptoggle-ic${chaptersOpen ? ' is-open' : ''}`} aria-hidden="true">›</span>
              </button>
            )}
          </section>

          {chapters.length > 1 && (
            <nav id="lhx-sp-chapnav" className={`lhx-sp-chapnav${chaptersOpen ? '' : ' is-closed'}`} aria-label="Chapters">
              <h2 className="lhx-sp-side-h">Chapters</h2>
              <ol>
                {chapters.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={`lhx-sp-chapnav-b ${c.id === chapter.id ? 'is-on' : ''} ${c.locked ? 'is-locked' : ''}`.replace(/\s+/g, ' ').trim()}
                      aria-pressed={c.id === chapter.id}
                      onClick={() => {
                        setShownId(c.id)
                        setChaptersOpen(false)
                        // On a phone the list closes under the finger, so
                        // focus goes back to the row that opened it. On a
                        // computer that row is not drawn and focus stays.
                        chapToggleRef.current?.focus({ preventScroll: true })
                      }}
                    >
                      <span className="lhx-sp-chapnav-n" aria-hidden="true">{c.index}</span>
                      <span className="lhx-sp-chapnav-t">{c.title}</span>
                      <span className="lhx-sp-chapnav-s">{chapterStatus(c)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <section className="lhx-sp-stages" aria-label="Stages in this chapter">
            <div className="lhx-sp-path" style={{ height: rows * TRAIL_ROW }}>
              <svg
                className="lhx-sp-trail"
                viewBox={`0 0 100 ${rows * TRAIL_ROW}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
              >
                <path className="lhx-sp-trail-ahead" d={trailPath(0, rows - 1)} />
                {greenTo > 0 && <path className="lhx-sp-trail-done" d={trailPath(0, greenTo)} />}
              </svg>
              <ol className="lhx-sp-nodes">
                {nodes.map((node, i) => {
                  const side = `is-${trackOf(i)}`
                  if (node.kind === 'tricky') {
                    return (
                      <li key={node.id} className={`lhx-sp-node is-practice ${side}`}>
                        <button
                          type="button"
                          className="lhx-sp-circ is-special"
                          onClick={onPickTricky}
                          aria-label={node.ariaLabel || `Your tricky words — ${node.words} words you keep missing`}
                        >
                          {node.icon || '📌'}
                        </button>
                        <span className="lhx-sp-node-info">
                          <span className="lhx-sp-node-name">{node.label || 'Tricky words'}</span>
                          <span className="lhx-sp-node-sub">
                            {node.words} {node.label ? 'to retry' : node.words === 1 ? 'word to fix' : 'words to fix'}
                          </span>
                        </span>
                      </li>
                    )
                  }
                  const locked = node.state === 'locked'
                  return (
                    <li key={node.id} className={`lhx-sp-node is-${node.state} ${side}`}>
                      <button
                        type="button"
                        ref={node.stage === currentStage ? currentRef : null}
                        className={`lhx-sp-circ is-${node.state}`}
                        disabled={locked}
                        aria-label={
                          locked
                            ? `Stage ${node.stage}, locked. Clear stage ${node.stage - 1} first.`
                            : node.state === 'current'
                              ? `Stage ${node.stage}, play now`
                              : `Stage ${node.stage}, cleared with ${node.stars} of 3 stars. Play again.`
                        }
                        onClick={() => !locked && onPickStage(node.stage, chapter)}
                      >
                        {node.stage}
                      </button>
                      <span className="lhx-sp-node-info">
                        <span className="lhx-sp-node-name">{node.title || `Stage ${node.stage}`}</span>
                        {node.state === 'current' && <span className="lhx-sp-node-chip">Start here</span>}
                        {/* One of the chapter's last stages: the board is the
                            whole alphabet, not the word's own letters. */}
                        {node.hard && <span className="lhx-sp-node-hard">Hard · all 26 letters</span>}
                        {node.state === 'done' && <Stars count={node.stars} />}
                        {locked && (
                          <span className="lhx-sp-node-sub">
                            <span aria-hidden="true">🔒 </span>Opens after stage {node.stage - 1}
                          </span>
                        )}
                      </span>
                    </li>
                  )
                })}
                <li className={`lhx-sp-node is-trophy ${won ? 'is-won' : ''} is-${trackOf(nodes.length)}`.replace(/\s+/g, ' ')}>
                  <span className="lhx-sp-circ is-trophy" aria-hidden="true">🏆</span>
                  <span className="lhx-sp-node-info">
                    <span className="lhx-sp-node-name">Chapter {chapter.index} trophy</span>
                    <span className="lhx-sp-node-sub">
                      {won ? 'You won it!' : `Finish all ${counts.total} stages`}
                    </span>
                  </span>
                </li>
              </ol>
            </div>

            <ul className="lhx-sp-key" aria-label="Key">
              <li><i className="is-done" aria-hidden="true" />Done</li>
              {hasPractice && <li><i className="is-practice" aria-hidden="true" />Practice stop</li>}
              <li><i className="is-next" aria-hidden="true" />Next</li>
              <li><i className="is-locked" aria-hidden="true" />Locked</li>
            </ul>
          </section>

          {next && (
            <section className="lhx-sp-nextup" aria-label="Next up">
              <h2 className="lhx-sp-side-h">Next up</h2>
              <p className="lhx-sp-nextup-t">
                Stage {next.node.stage}{next.node.title ? `: ${next.node.title}` : ''}
              </p>
              {nextChips.length > 0 && (
                <p className="lhx-sp-nextup-chips">
                  {nextChips.map((chip) => <span key={chip} className="lhx-sp-map-chip">{chip}</span>)}
                </p>
              )}
              <button
                type="button"
                className="lhx-btn lhx-btn-primary lhx-btn-block lhx-sp-cta lhx-sp-nextup-go"
                onClick={() => onPickStage(next.node.stage, next.chapter)}
              >
                Play stage {next.node.stage}
              </button>
            </section>
          )}

          {howTo.length > 0 && (
            // Closed until asked for: the start sheet of every stage says
            // the same three steps before the round begins.
            <section className="lhx-sp-howto" aria-label="How to play">
              <details className="lhx-more">
                <summary>How to play</summary>
                <ol>
                  {howTo.map((step) => <li key={step}>{step}</li>)}
                </ol>
              </details>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The stage-introduction sheet — what a learner sees between tapping a node
 * and starting.
 *
 * It exists to answer one question before the round begins: what am I about to
 * get? Eight words, six new, two you have seen before — and, when the learner's
 * own missed words are in the set, it SAYS SO by name. That line is the answer
 * to "the same six words again": two children on stage 24 genuinely do not get
 * the same words, and this is where they find that out.
 *
 * IT NEVER SHOWS AN ANSWER. The returning words are named because the learner
 * has already met them and knowing they are coming is the point of spaced
 * practice; the six new ones are not, and neither is any spelling on this
 * screen shown next to what it will be tested as.
 */
/** "6 or 7", "6 to 9", or just "7": the first-time scores that earn two stars. */
export function twoStarRange(size) {
  const top = size - 1
  const low = Math.min(top, Math.ceil(size * 0.75))
  if (low >= top) return String(top)
  return top - low === 1 ? `${low} or ${top}` : `${low} to ${top}`
}

/** About a third of a minute a word, never less than a minute. */
export function stageMinutes(wordCount) {
  return Math.max(1, Math.round((Number(wordCount) || 0) * 0.35))
}

export function StageIntroSheet({
  stage,
  chapter,
  words = [],
  fromPool = [],
  resume = null,
  sounds = null,
  best = 0,
  alphabet = false,
  onStart,
  onResume,
  onReplayPrevious,
  onClose,
}) {
  const returning = fromPool.length
  const fresh = Math.max(0, words.length - returning)

  return (
    <BottomSheet
      look="learner" open onClose={onClose}
      title={stage === TRICKY_STAGE ? 'Your tricky words' : `Stage ${stage}`}
    >
      <div className="lhx-sp-start">
        <p className="lhx-sp-sheet-sub">
          {chapter ? `${chapter.title} · Chapter ${chapter.index}` : 'The words you keep missing'}
        </p>
        {alphabet && (
          <p className="lhx-sp-sheet-hard">
            <b>Hard stage</b>
            You get all 26 letters, not just the letters in the word.
          </p>
        )}

        <div className="lhx-sp-sheet-stats">
          <div><b>{words.length}</b><span>words</span></div>
          <div><b>{fresh}</b><span>new</span></div>
          <div><b>{returning}</b><span>from before</span></div>
        </div>

        <p className="lhx-sp-sheet-meta">
          About {stageMinutes(words.length)} min
          {best > 0 && (
            <>
              {' · '}Best so far: {best} {best === 1 ? 'star' : 'stars'}{' '}
              <span className="lhx-sp-sheet-meta-stars" aria-hidden="true">{'★'.repeat(best)}{'☆'.repeat(3 - best)}</span>
            </>
          )}
        </p>

        {/* What the round asks for, before it starts. It says what the game
            really does: a missed word comes back later in the same stage. */}
        <div className="lhx-sp-sheet-how">
          <h3>How to play</h3>
          <ol>
            <li>Listen to the word.</li>
            <li>
              {alphabet
                ? 'Spell it from the whole alphabet. Use a letter as often as you need.'
                : 'Build it with the letter tiles.'}
            </li>
            <li>Tap Check. A missed word comes back later in the stage.</li>
          </ol>
        </div>

        {stage !== TRICKY_STAGE && words.length > 0 && (
          <ul className="lhx-sp-sheet-rules" aria-label="How the stars work">
            <li>
              <span className="lhx-sp-sheet-rule-stars" role="img" aria-label="3 stars">★★★</span>
              All {words.length} right first time
            </li>
            <li>
              <span className="lhx-sp-sheet-rule-stars" role="img" aria-label="2 stars">★★<i>★</i></span>
              {twoStarRange(words.length)} right first time
            </li>
            <li>
              <span className="lhx-sp-sheet-rule-stars" role="img" aria-label="1 star">★<i>★★</i></span>
              Finish the stage
            </li>
          </ul>
        )}

        {chapter?.blurb && (
          <div className="lhx-sp-sheet-tip">
            <img src="/images/characters/poses/zed-thinking.webp" alt="" aria-hidden="true" width="40" height="52" />
            <p><b>Tip from Z</b>{chapter.blurb}</p>
          </div>
        )}

        {sounds?.total > 0 && (
          // The stage's saved word sounds coming onto the phone. Shown only
          // when there ARE saved sounds; Start is never held back by it — a
          // word that is still downloading simply waits for its own download.
          <p className="lhx-sp-sheet-sounds" role="status" aria-live="polite">
            {sounds.done >= sounds.total
              ? '🔊 Word sounds ready'
              : `🔊 Getting word sounds ready… ${sounds.done} of ${sounds.total}`}
          </p>
        )}

        {returning > 0 && (
          <p className="lhx-sp-sheet-tricky">
            <b>📌 {returning === 1 ? 'One of your tricky words is back' : `${returning} of your tricky words are back`}</b>
            You missed {fromPool.slice(0, 3).map((w) => String(w).toLowerCase()).join(', ')}
            {fromPool.length > 3 ? ' and others' : ''} before. They are mixed in with the new ones —
            get them right in a few more sessions and they are yours.
          </p>
        )}

        <div className="lhx-sp-go">
          <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={resume ? onResume : onStart}>
            {resume
              ? `Carry on: ${resumeLeft(resume)} words left`
              : stage === TRICKY_STAGE ? 'Take them on' : `Start stage ${stage}`}
          </button>
        </div>

        {resume && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block lhx-sp-wide" onClick={onStart}>
            Start again from the beginning
          </button>
        )}

        {onReplayPrevious && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block lhx-sp-wide" onClick={onReplayPrevious}>
            Practise stage {Number(stage) - 1} again
          </button>
        )}

        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block lhx-sp-wide" onClick={onClose}>
          Back to the map
        </button>
      </div>
    </BottomSheet>
  )
}
