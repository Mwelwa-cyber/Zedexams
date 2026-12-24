/**
 * protoGameChrome — the pieces every rebuilt prototype-v3 game engine
 * shares (learner redesign step 4): the top bar (leave / progress bar /
 * sound / points), the end screen (the site's FinishCard with stars),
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
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { isMuted, toggleMute } from '../lib/gameSounds'
import { useGameTextSizeOnPage } from '../lib/gameTextSize'
import { boardStanding, savedScoreLine, unsavedScoreLine } from '../lib/boardStanding'
import Confetti from '../../../shared/components/Confetti'
import FinishCard from '../../../shared/components/FinishCard'
import { showTop } from '../lib/showTop'
import { useLeaveSheet } from './LeaveSheet'
import SignInButton from './SignInButton'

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
        <LeaveRoundButton onClick={requestLeave} />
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

/** The round ✕ every game and race uses: 44px, a drawn cross, the same place. */
export function LeaveRoundButton({ label = 'Leave the round', onClick }) {
  return (
    <button type="button" className="lhx-nt-x" aria-label={label} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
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
  if (!signedIn) return 'Sign in and your next scores will be kept.'
  if (saveResult && !saveResult.ok) return unsavedScoreLine(saveResult.standing, saveResult.reason)
  if (streakResult?.isDaily) return `✅ Daily challenge done. Challenge days in a row: ${streakResult.streak}`
  return null
}

/**
 * The end screen of every game: the site's own FinishCard, with the stars and
 * the points in it. In this order: the result, ONE orange button (the next
 * step), one white button, the rest behind "More" with the way out as a
 * quiet link beside it, then the answers.
 *
 * The next step is `onContinue` when the game has one (the next stage, the
 * path, another picture). A game whose round has nowhere further to go passes
 * `onExit` instead, and then Play again is the next step. It is also the next
 * step after a round with nothing right (`nothingRight`), which gets no paper
 * and no praise.
 *
 * The points line reads "+40 points". Under it, only once the score was SAVED
 * (`saved`), comes what happened to it: "Added to this week's leaderboard", or
 * why this learner is not on the board (boardStanding). `xp` is what the line
 * shows and defaults to the score; an engine passes 0 for a round it does not
 * save, so it never promises points that were not earned.
 *
 * `percent` draws the ring: only a real "so many of so many right".
 * `missed` lists `{ q, a }`, the questions that went wrong with their right
 * answers. `study` is `{ to, label }`, where to read about this topic. `more`
 * is the engine's other choices, `{ label, onClick }`. `action` is a button of
 * the engine's own; `extra` and `children` go under the buttons.
 */
export function WinScreen({
  stars,
  title,
  sub,
  score,
  xp = score,
  percent,
  saved = false,
  saveNote = null,
  continueLabel = 'Continue',
  onContinue = null,
  exitLabel = 'Back to Games',
  onExit = null,
  playAgainLabel = 'Play again',
  onPlayAgain = null,
  nothingRight = false,
  missed = [],
  study = null,
  more = [],
  action = null,
  leaderboard = true,
  extra = null,
  children = null,
}) {
  const { currentUser, userProfile } = useAuth()
  const savedLine = savedScoreLine(boardStanding(userProfile))
  const missedNow = missed.filter((m) => m?.a)

  const goOn = onContinue && { label: continueLabel, onClick: onContinue }
  const again = onPlayAgain && { label: nothingRight ? 'Play again' : playAgainLabel, onClick: onPlayAgain }
  // The notes need an account, so a signed-out visitor is not sent there.
  const read = study && userProfile ? { label: study.label, to: study.to } : null
  const exit = onExit && { label: exitLabel, onClick: onExit }
  const [next, ...others] = [
    ...(nothingRight || !goOn ? [again, goOn] : [goOn, again]), ...more, read, exit,
  ].filter(Boolean)
  const board = leaderboard ? { label: 'See the leaderboard', to: '/games/leaderboard' } : null
  // Past the orange button and one white one, the rest waits behind "More"
  // (closed until tapped), so the end of a round is not a stack of five
  // buttons. The way out is never one of the things behind "More": when it
  // is not the white button itself, it is the quiet link in sight, and the
  // leaderboard link goes behind "More" in its place.
  const rest = others.slice(1)
  const long = rest.length > 0 || Boolean(action)
  // A visitor's round cannot be saved afterwards, so this is about the next one.
  const askToSignIn = !currentUser && Boolean(saveNote)
  const exitQuiet = rest.includes(exit)
  const tuckedRest = rest.filter((c) => c !== exit)
  const wayOut = exitQuiet ? exit : board
  const tuckBoard = exitQuiet && board
  const hasTucked = tuckedRest.length > 0 || Boolean(action) || Boolean(tuckBoard)

  return (
    <div className="lhx-win" ref={showTop}>
      {!nothingRight && percent == null && stars >= 3 && <Confetti fire={1} pieces={14} />}
      <FinishCard
        percent={nothingRight ? 0 : percent}
        calm={nothingRight}
        title={nothingRight ? TRY_AGAIN.title : title}
        result={(
          <span className="lhx-win-stars" role="img" aria-label={`${stars} of 3 stars`}>
            {'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}
          </span>
        )}
        line={(
          <>
            <span className="lhx-win-sub">
              {nothingRight ? (missedNow.length ? TRY_AGAIN.withAnswers : TRY_AGAIN.sub) : sub}
            </span>
            <span className="lhx-win-points">
              <span className="lhx-win-points-n"><b>{xp < 0 ? xp : `+${xp}`}</b> points</span>
              {xp > 0 && saved && (
                <span className="lhx-win-points-lab">
                  {savedLine.text}
                  {savedLine.link && <>{' '}<Link className="lhx-win-points-link" to={savedLine.link.to}>{savedLine.link.label}</Link></>}
                </span>
              )}
              {xp !== score && (
                <span className="lhx-win-points-lab">This round&apos;s score: <b>{score}</b></span>
              )}
            </span>
            {saveNote && <span className="lhx-win-note">{saveNote}</span>}
          </>
        )}
        next={next}
        more={others.slice(0, 1)}
        home={wayOut}
        tucked={long && hasTucked ? (
          <>
            {tuckedRest.map((c) => (c.to
              ? <Link key={c.label} className="lhx-btn lhx-btn-second lhx-btn-block" to={c.to}>{c.label}</Link>
              : <button key={c.label} type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={c.onClick}>{c.label}</button>
            ))}
            {action}
            {tuckBoard && <Link className="lhx-btn lhx-btn-quiet lhx-btn-block" to={board.to}>{board.label}</Link>}
          </>
        ) : undefined}
      >
        {askToSignIn && <SignInButton look="second" />}
      </FinishCard>
      {/* An engine's own lines: its star rule, what to practise next. */}
      {extra}
      {children}
      <MissedList missed={missedNow} />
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
          <div className="lhx-bpop-lab">NEW STICKER!</div>
          <div className="lhx-bpop-nm">{badge.name}</div>
          <div className="lhx-bpop-desc">{badge.description}</div>
        </>
      )}
    </div>
  )
}
