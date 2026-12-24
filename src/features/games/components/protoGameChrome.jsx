/**
 * protoGameChrome — the pieces every rebuilt prototype-v3 game engine
 * shares (learner redesign step 4): the top bar (leave / progress bar /
 * sound / points), the stars-and-cards win screen with confetti,
 * the one-at-a-time badge celebration pop, and the save-note line that
 * reports the kept backend's outcome (signed-out, failed save, daily
 * streak). Extracted from NumberTargetGame when Word Builder became the
 * second engine to need all four.
 *
 * The top row's bar used to be a COUNTDOWN — every solo engine ran a
 * 60-ish-second clock and the round ended when it hit zero. It doesn't
 * any more (PROMPT 7b): speed is not the skill these games teach, and a
 * clock filters out the slower readers who need the practice most. The
 * bar now fills as the learner works through a fixed set, so the same
 * shape carries the same "how far in am I" reading without punishing
 * anyone for thinking. `role="timer"` went with the clock; a progress
 * bar is a `progressbar`.
 *
 * Styles live in ../gamesProto.css; each engine imports its own copy of
 * that stylesheet and renders inside its own `.lhx` root.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { isMuted, toggleMute } from '../lib/gameSounds'
import { useGameTextSizeOnPage } from '../lib/gameTextSize'
import { boardStanding, savedScoreLine, unsavedScoreLine } from '../lib/boardStanding'
import { useLeaveSheet } from './LeaveSheet'

const CONFETTI_BITS = ['🎉', '⭐', '✨', '🎊', '🧡', '💜']

/**
 * The top bar every game round shares: leave, where the learner is, the
 * round-progress bar, sound, and the points so far. Under it, the tags that
 * say which game and which stage this is.
 *
 * It is the bar from the games mock-up: a thin orange bar on the page's own
 * background, in place of the tall indigo band the engines used to open
 * with. The band took a third of a phone screen to say three things.
 *
 * `done` / `total` are ITEMS of the round's fixed set: pairs matched,
 * words spelt, sentences picked, targets hit. Never seconds. There is no
 * clock here on purpose (see the note at the top of this file); the mock-up
 * drew one, and the app's own rule keeps clocks out of the solo games.
 *
 * `label` is the line over the bar ("Question 3 of 10"). `tags` are the
 * chips under it ("Story Trail", "Stage 6"); blanks are dropped, so an
 * engine can pass a stage name that may be missing.
 *
 * The mute control lives HERE because the engines that render this row
 * mount bare, without GamesShell, and the shell's nav used to hold the
 * only mute toggle, so a full-screen game could not be silenced (or its
 * haptics stopped; the one preference governs both) mid-round.
 *
 * `askLeave` is true once leaving would lose something: then ✕ and the
 * phone's back button ask first (LeaveSheet). `leaveWords` is its wording.
 */
export function GameTopBar({ onExit, done, total, score, label = '', tags = [], askLeave = false, leaveWords = {} }) {
  const steps = Math.max(1, Math.floor(Number(total) || 0))
  const at = Math.min(steps, Math.max(0, Math.floor(Number(done) || 0)))
  const [muted, setMuted] = useState(() => isMuted())
  const chips = gameTags(tags)
  // Every round screen draws this bar, so this is where the learner's text
  // size (the Aa button, GameTools) reaches the page.
  useGameTextSizeOnPage()
  const { requestLeave, sheet } = useLeaveSheet({ ask: askLeave, onLeave: onExit, ...leaveWords })
  return (
    <>
      <div className="lhx-nt-top">
        <button type="button" className="lhx-nt-x" aria-label="Leave the round" onClick={requestLeave}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <div className="lhx-nt-mid">
          {label ? <div className="lhx-nt-label">{label}</div> : null}
          <div
            className="lhx-nt-progressbar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps}
            aria-valuenow={at}
            aria-label={`${at} of ${steps} done`}
          >
            <i style={{ width: `${(at / steps) * 100}%` }} />
          </div>
        </div>
        <button
          type="button"
          className="lhx-nt-x lhx-nt-mute"
          aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
          onClick={() => setMuted(toggleMute())}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" fillOpacity="0.2" />
            {muted
              ? <path d="M16 9.5l5 5M21 9.5l-5 5" />
              : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />}
          </svg>
        </button>
        {/* A round with no points of its own (the Spelling Bee: its points
            are for the result, not per word) passes no score, and the bar
            shows none rather than a figure that means nothing. */}
        {score != null && <div className="lhx-nt-score">⭐ {score}</div>}
      </div>
      {chips.length > 0 && (
        <div className="lhx-nt-tags">
          {chips.map((chip) => <span key={chip} className="lhx-nt-tag">{chip}</span>)}
        </div>
      )}
      {sheet}
    </>
  )
}

/** Z's poses, by what he is saying. The files ship with the site. */
export const ZED_POSES = {
  ok: '/images/characters/poses/zed-celebrate.webp',
  no: '/images/characters/poses/zed-oops.webp',
  say: '/images/characters/poses/zed-thinking.webp',
  go: '/images/characters/poses/zed-lets-go.webp',
}

/** Smooth, unless the device asks for less movement. */
const scrollStyle = () => (
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth'
)

/**
 * Back to the top of the round when `key` changes (a new question).
 *
 * The learner has just scrolled, or been scrolled, down to the Next button;
 * without this the new question starts above the screen. Does nothing when the
 * top is already showing, and nothing on the first question.
 */
export function useRoundTop(key) {
  const ref = useRef(null)
  const last = useRef(key)
  useEffect(() => {
    if (last.current === key) return
    last.current = key
    const top = ref.current?.closest?.('.lhx-page') || ref.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView?.({ block: 'start', behavior: scrollStyle() })
  }, [key])
  return ref
}

/* The mockup's question line: an orange "Q3" badge, then the question itself.
   The badge is decoration for the eye (the top bar already says "Question 3
   of 10" to a screen reader), so it is hidden from one. */
export function QLine({ n, as: Tag = 'p', className = '', children }) {
  const ref = useRoundTop(n)
  return (
    <Tag ref={ref} className={`lhx-qline ${className}`.trim()}>
      {n != null && n !== '' && <span className="lhx-qbadge" aria-hidden="true">Q{n}</span>}
      <span className="lhx-qtext">{children}</span>
    </Tag>
  )
}

/**
 * A ref for a screen that replaces a longer one: the page keeps its scroll
 * position, so without this the new screen can open with its top (the score,
 * the first question) above the glass. A stable function, so React calls it
 * once per mount. Does nothing when the top is already showing.
 */
export function showTop(node) {
  if (node?.getBoundingClientRect && node.getBoundingClientRect().top < 0) node.scrollIntoView?.({ block: 'start' })
}

/**
 * Brings its block onto the screen each time `when` changes to something
 * truthy: for feedback a game keeps outside ZSays, or whose buttons sit under
 * the bubble.
 */
export function KeepInView({ when, children, ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    if (when) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: scrollStyle() })
  }, [when])
  return <div ref={ref} {...rest}>{children}</div>
}

/**
 * Z says it: the answer feedback, as a speech bubble with Z beside it.
 *
 * Every game told the learner "right" or "not quite" in a plain coloured
 * box. The games mock-up has Z say it, the same way in every game, so a
 * learner who moves from one game to the next meets the same helper.
 *
 * It wraps the engine's own feedback block and changes nothing inside it:
 * the words, the role and the Next button stay the engine's. `tone` is
 * 'ok', 'no', or 'say' for a note that is neither.
 *
 * Z is decoration here (`alt=""`): the bubble's words carry the meaning,
 * and a screen reader should hear them once, not after "picture of Z".
 *
 * On a phone the bubble and its Next button mount below the answers, off the
 * screen, so a right or wrong bubble brings itself into view once. `still`
 * turns that off for a game that does its own scrolling.
 */
export function ZSays({ tone = 'say', still = false, children }) {
  const pose = ZED_POSES[tone] ? tone : 'say'
  const ref = useRef(null)
  useEffect(() => {
    if (still || (pose !== 'ok' && pose !== 'no')) return
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: scrollStyle() })
  }, [pose, still])
  return (
    <div ref={ref} className={`lhx-zs is-${pose}`}>
      <img className="lhx-zs-z" src={ZED_POSES[pose]} alt="" aria-hidden="true" width="46" height="60" />
      <div className="lhx-zs-bubble">{children}</div>
    </div>
  )
}

/** The tags worth showing: trimmed, blanks and repeats dropped, in order. */
export function gameTags(tags) {
  const seen = new Set()
  const out = []
  for (const raw of Array.isArray(tags) ? tags : []) {
    const text = String(raw ?? '').trim()
    if (!text || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    out.push(text)
  }
  return out
}

/**
 * What the win screen says about the round's persistence — the learner
 * either isn't signed in, the save failed, or the daily challenge is done.
 * `saveResult.standing` (useGameFinish) says why the rules refused a score.
 */
export function buildSaveNote({ signedIn, saveResult, streakResult }) {
  if (!signedIn) return 'Sign in to save your score, earn badges and climb the leaderboard.'
  if (saveResult && !saveResult.ok) return unsavedScoreLine(saveResult.standing, saveResult.reason)
  if (streakResult?.isDaily) return `✅ Daily challenge done. Challenge days in a row: ${streakResult.streak}`
  return null
}

/**
 * The end screen, as in the games mockup: confetti, Z, the stars, title/sub,
 * one points line, the engine's Continue button and a way to the leaderboard.
 *
 * The points line reads "+40 points". Under it, only once the score was SAVED
 * (`saved`), comes what happened to it: "Added to this week's leaderboard", or
 * why this learner is not on the board (boardStanding).
 *
 * `children` render UNDER the continue button, for a second action an engine
 * needs on this screen — the Fraction Ladder's "Practise this stage again",
 * which has to sit beside Continue rather than replace it, because replaying a
 * stage and moving on are both ordinary things to want.
 *
 * `xp` is what the points line shows and defaults to the score. An engine
 * passes 0 for a round it does not save (Number Path's practice replays), so
 * the line never promises points that were not earned; the round's own score
 * is then shown beside it.
 *
 * `nothingRight` is a round with no right answer: no confetti, no praise, and
 * Play again (`onPlayAgain`) becomes the main button.
 * `missed` lists `{ q, a }`, the questions that went wrong with their right
 * answers. `study` is `{ to, label }`, where to read about this topic.
 */
export function WinScreen({
  stars,
  title,
  sub,
  score,
  xp = score,
  saved = false,
  saveNote = null,
  continueLabel = 'CONTINUE ▸',
  onContinue,
  onPlayAgain = null,
  nothingRight = false,
  missed = [],
  study = null,
  leaderboard = true,
  extra = null,
  children = null,
}) {
  const { userProfile } = useAuth()
  const confetti = useMemo(
    () =>
      Array.from({ length: nothingRight ? 0 : 20 }, (_, i) => ({
        bit: CONFETTI_BITS[i % CONFETTI_BITS.length],
        left: `${(i * 17 + 5) % 95}%`,
        duration: `${2.5 + ((i * 7) % 20) / 10}s`,
        delay: `${((i * 13) % 12) / 10}s`,
      })),
    [nothingRight],
  )
  const savedLine = savedScoreLine(boardStanding(userProfile))
  const again = nothingRight && onPlayAgain
  const missedNow = missed.filter((m) => m?.a)

  return (
    <div className="lhx-win" ref={showTop}>
      {confetti.map((c, i) => (
        <span
          key={i}
          className="lhx-confetti"
          style={{ left: c.left, animationDuration: c.duration, animationDelay: c.delay }}
          aria-hidden="true"
        >
          {c.bit}
        </span>
      ))}
      <div className="lhx-win-middle">
        <img
          className="lhx-win-z"
          src={stars >= 2 && !nothingRight ? ZED_POSES.ok : ZED_POSES.go}
          alt=""
          aria-hidden="true"
          width="92"
          height="120"
        />
        <div className="lhx-win-stars" aria-label={`${stars} of 3 stars`}>
          {'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}
        </div>
        <h2 className="lhx-win-title">{nothingRight ? TRY_AGAIN.title : title}</h2>
        <p className="lhx-win-sub">
          {nothingRight ? (missedNow.length ? TRY_AGAIN.withAnswers : TRY_AGAIN.sub) : sub}
        </p>
        <div className="lhx-win-points">
          <div className="lhx-win-points-n"><b>+{xp}</b> points</div>
          {xp > 0 && saved && (
            <div className="lhx-win-points-lab">
              {savedLine.text}
              {savedLine.link && <>{' '}<Link className="lhx-win-points-link" to={savedLine.link.to}>{savedLine.link.label}</Link></>}
            </div>
          )}
          {xp !== score && (
            <div className="lhx-win-points-lab">This round&apos;s score: <b>{score}</b></div>
          )}
        </div>
        {/* An engine's own lines under the points: its star rule, what to
            practise next. */}
        {extra}
        {saveNote && <p className="lhx-win-note">{saveNote}</p>}
      </div>
      {nothingRight && <MissedList missed={missedNow} />}
      {again && (
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onPlayAgain}>
          Play again
        </button>
      )}
      <button
        type="button"
        className={`lhx-btn lhx-btn-block ${again ? 'lhx-btn-ghost lhx-win-more' : 'lhx-btn-primary'}`}
        onClick={onContinue}
      >
        {continueLabel}
      </button>
      {children}
      {onPlayAgain && !again && (
        <button type="button" className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-win-more" onClick={onPlayAgain}>
          Play again
        </button>
      )}
      {/* The notes need an account, so a signed-out visitor is not sent there. */}
      {study && userProfile && (
        <Link className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-win-more" to={study.to}>{study.label}</Link>
      )}
      {leaderboard && (
        <Link className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-win-more" to="/games/leaderboard">
          See the leaderboard
        </Link>
      )}
      {!nothingRight && <MissedList missed={missedNow} />}
    </div>
  )
}

/** What a round with nothing right says instead of its own praise. */
export const TRY_AGAIN = {
  title: 'Good try. Let’s go again',
  sub: 'This one takes practice. Have another go.',
  withAnswers: 'This one takes practice. Look at the answers below, then have another go.',
}

/** The questions that went wrong, each with its right answer. */
export function MissedList({ missed = [] }) {
  if (!missed.length) return null
  return (
    <section className="lhx-wp-review lhx-win-missed" aria-label="Look at these again">
      <h3 className="lhx-wp-review-lab">Look at these again</h3>
      <ul>
        {missed.map((m, i) => (
          <li key={`${m.q}-${i}`}>
            {m.q && <span className="lhx-win-missed-q">{m.q}</span>}
            <span className="lhx-win-missed-a"><span aria-hidden="true">✓ </span>{m.a}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One-at-a-time celebration pop for badges earned this round. */
export function BadgePop({ badges }) {
  const [index, setIndex] = useState(-1)
  useEffect(() => {
    if (!badges.length) return undefined
    setIndex(0)
    const timers = []
    for (let i = 1; i <= badges.length; i += 1) {
      timers.push(setTimeout(() => setIndex(i < badges.length ? i : -1), i * 2200))
    }
    return () => timers.forEach(clearTimeout)
  }, [badges])
  const badge = index >= 0 ? badges[index] : null
  return (
    <div className={`lhx-bpop ${badge ? 'is-show' : ''}`} role="status" aria-live="polite">
      {badge && (
        <>
          <div className="lhx-bpop-ic">{badge.icon}</div>
          <div className="lhx-bpop-lab">NEW BADGE!</div>
          <div className="lhx-bpop-nm">{badge.name}</div>
          <div className="lhx-bpop-desc">{badge.description}</div>
        </>
      )}
    </div>
  )
}
