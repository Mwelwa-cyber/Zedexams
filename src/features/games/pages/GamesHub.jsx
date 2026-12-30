/**
 * /games — the learner Games hub.
 *
 * Built to `docs/learner/zedexams-games-hub-mockup.html`. Renders inside
 * LearnerLayout in the `.lhx` design system. Since the 2026-12-24 "less
 * crowded" pass the order is: a 52px bar (title and a Leaderboard link),
 * today's challenge, ONE "Races and challenges" card (live race, Race Zing,
 * Spelling Bee), the "Your games" list, and "Your rewards" (level and
 * stickers) last, so a game list reaches the first phone screen.
 *
 * ── What the 2026-08-19 pass changed, and why ───────────────────────────
 *
 * The backend is untouched — XP, levels, badges, daily-challenge scoring
 * and the leaderboard are exactly as they were and stay server-validated.
 * This is presentation, plus one real bug:
 *
 *  1. NOTHING RENDERS UNDER THE FIXED CHROME. The bottom nav is opaque and
 *     the scroll body reserves nav + safe-area at its foot (both
 *     in learnerTheme.css, both global — the bug was general to the learner
 *     surface, not local to this page). "Your games", the Leaderboard link
 *     and the first game card used to render THROUGH the nav.
 *  2. THE GRADE. The daily hero read the grade of whatever game the
 *     unscoped rotation landed on ("TODAY'S QUIZ · GRADE 3") while the
 *     challenge card beside it read the learner's ("Grade 7"). Both now
 *     come from `resolveLearnerGrade`, ONE function, rendered as a pill on
 *     both heroes so a future mismatch is visible side by side; and the
 *     quiz itself is grade-scoped in the query (`getTodaysChallenge({
 *     grade })`). A grade with no quiz today gets the empty state — never
 *     another grade's quiz.
 *  3. FIXED-HEIGHT ROWS. Every one-line string is nowrap + ellipsis and a
 *     game card carries ONE meta line (`subject · topic`) instead of two
 *     wrapping chips, which is what made Meaning Match ~40px taller than
 *     Punctuation Pro. A long game name truncates; it never reflows a card.
 *  4. NO EMPTY PROGRESS BARS. A best score is not a completion percentage
 *     — Word Builder's bar read full at "Best 120" and three of five games
 *     drew a 0%-filled track beside "Not played yet". Status is one pill:
 *     Play / Best <n> / New (`gameStatusPill`).
 *  5. NO PAGE HEADER. Games is a bottom-nav TAB, so a back chevron was the
 *     wrong affordance and "Games / Play, score, level up!" spent ~110px
 *     saying nothing. The 52px bar carries the title, the streak chip and
 *     the leaderboard button — which is also where the duplicate "🏆
 *     Leaderboard" link from the "Your games" row went.
 *  6. THE CATALOGUE IS GRADE-SCOPED TOO (2026-08-19, second pass). It had
 *     the same cross-grade fallback the daily quiz had — "the learner's
 *     grade, ELSE any pack of this mechanic" — which is how a Grade 7
 *     learner's hub came to offer "Meaning Match · Mathematics ·
 *     Fractions, Decimals & Percent", a Grade 6 pack, playable, scoring to
 *     the same leaderboard as everyone playing their own grade. Now:
 *     `listGames({ grade })`, a grade-scoped seed fallback, and
 *     `buildCatalogue`, which refuses another grade's pack outright and
 *     returns the mechanic with `game: null` so the row can say so. Read
 *     that function before widening any of it.
 *  7. THE CATALOGUE IS THE GAMES THAT EXIST (2026-08-19, third pass). The
 *     grade scope in 6 was right; the shape it was built on was not. The
 *     hub walked the four mechanics and took ONE pack each, so it rendered
 *     at most four game rows however many games there were — and `/games`
 *     is the only browse surface left, the `/games/g/:grade` routes having
 *     become redirects. An admin adding a game to a mechanic that already
 *     had one saw nothing change, and the 27 `timed_quiz` packs (every
 *     "Spell It Right", every subject quiz) were unreachable by browsing
 *     at all, while learner search happily listed them. Now every playable
 *     pack at the learner's grade gets a row, the four mechanics still
 *     leading in the mockup's order. See `buildCatalogue`.
 *
 * ── 2026-08-20: the door back to Race Zed ──────────────────────────────
 *
 * `/games/duel` had no entry point left anywhere in the app. #2496 removed
 * its hero card for a reason that still holds — two coral race heroes made
 * the live learner-vs-learner one read as the bot's variant — but it did so
 * on the strength of "/games/duel is untouched and still reachable", and
 * nothing linked to it afterwards. At the same time the one card that DID
 * carry Zed's name opened the daily challenge, so a learner who tapped
 * "Play with Zed" landed somewhere else and reported the button as broken.
 * #2525 fixed the name; this restores the destination, one rank down as a
 * row rather than a hero, so the live race keeps the only race hero. See
 * `zedRaceRow` for who sees the row and what it is careful not to claim.
 *
 * Data flow is otherwise unchanged: listGames + today's challenge + history
 * + badges + streak, all through Promise.allSettled so one Firestore
 * failure never freezes the hub, with the seed catalogue as the fallback.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import '../gamesProto.css'
import { isPendingLearnerGrade } from '../../../config/curriculum'
import { useAuth } from '../../../contexts/AuthContext'
import { useNotifications } from '../../../contexts/NotificationContext'
import { useSubscription } from '../../../hooks/useSubscription'
import { duelAllowed } from '../lib/duelAccess'
import { liveCardCopy } from '../lib/duelLobbyCore'
import { useDuelLobby } from '../hooks/useDuelLobby'
import { useMyBestScores } from '../hooks/useMyBestScores'
import {
  beeInvite,
  buildCatalogue,
  collectMapGames,
  dailyHeroCopy,
  gameIconKey,
  gameLocked,
  gameMetaLine,
  groupIconKey,
  gameStatusPill,
  GROUP_PREVIEW_ROWS,
  groupCatalogue,
  groupCountLabel,
  isRecentlyAdded,
  progressBlockMode,
  progressStarterRow,
  resolveLearnerGrade,
  unavailableRowCopy,
  zedRaceRow,
} from '../lib/gamesHubCore'
import { GAME_BADGES } from '../../../data/gameBadges'
import {
  CATALOGUE_MECHANICS,
  PLAYABLE_GAME_TYPES,
  RETIRED_GAME_TYPES,
  getFallbackGames,
  isDemoGame,
} from '../../../data/gamesSeed'
import { loadDeletedGameIds } from '../../../utils/gameTombstones'
import { getTodaysChallenge, getMyStreak, todaysDateId } from '../../../utils/dailyChallengeService'
import { getMyGameBadges } from '../../../utils/gameBadgesService'
import { HISTORY_WINDOW, getMyHistory, getMyTotalPoints, listGames } from '../services/gamesService'
import { levelInfo } from '../../../utils/gameProgress'
import { currentLevel, normalizeProgress } from '../lib/numberPathCore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { readJson } from '../../../shared/utils/safeStorage'
import { readLearnerProgress } from '../lib/learnerProgressStore'
import { beeOpenForGrade } from '../lib/spellingBeeCore'
import { joinLink } from '../../../utils/returnTo'
import { GamesHubTour } from '../../../shared/components/learnerTours'
import Skeleton from '../../../shared/components/Skeleton'
import GameIcon from '../components/GameIcon'
import { gameSubjectMeta } from '../lib/gameSubjects'

const SUBJECT_SKIN = {
  mathematics: { emoji: '🔢', cls: 'g-math' },
  english:     { emoji: '🔤', cls: 'g-word' },
  science:     { emoji: '🔬', cls: 'g-sci' },
  social:      { emoji: '🗺️', cls: 'g-map' },
}

// The rebuilt prototype mechanics carry their prototype icons; every
// other game falls back to its subject's skin.
const TYPE_SKIN = {
  number_target: { emoji: '🔢', cls: 'g-math' },
  word_builder:  { emoji: '🔤', cls: 'g-word' },
  memory_match:  { emoji: '🧠', cls: 'g-sci' },
  word_power:    { emoji: '📖', cls: 'g-sci' },
  punctuation:   { emoji: '✒️', cls: 'g-gold' },
  label_diagram: { emoji: '🏷️', cls: 'g-map' },
  story_trail:   { emoji: '📚', cls: 'g-word' },
}

/**
 * Local Number Path progress — the level it labels its meta line with. The
 * signed-in learner's own record (see learnerProgressStore); a read-only look
 * that never moves anything.
 */
function readPathProgress(gameId, uid) {
  return normalizeProgress(readLearnerProgress({ read: (key) => readJson(key, null) }, `zx:number-path:${gameId}`, uid))
}

export default function GamesHub() {
  const { currentUser, userProfile } = useAuth()
  const { canAccessFullContent } = useSubscription()
  const { notifications, markRead } = useNotifications()
  const [state, setState] = useState({
    loading: true,
    games: [],
    challenge: null,
    history: [],
    allTimePoints: null,
    badgesById: {},
    streak: { streak: 0, longestStreak: 0, signedIn: false },
    // Permanently deleted game ids; null until the first load resolves.
    deletedIds: null,
  })

  // ONE answer to "which grade is this learner in", read by both hero
  // pills AND by the daily-quiz query, so the label and the quiz cannot
  // disagree. See gamesHubCore for the bug this replaced.
  const grade = resolveLearnerGrade(userProfile)

  // Shared with the /games/duel route, so the card cannot offer a race the
  // page then refuses.
  const challengesAllowed = duelAllowed(currentUser, userProfile)
  // Who else is around to race — counts only (duelLobby/{grade}), so the
  // live card can say whether Play is likely to find a match.
  const lobby = useDuelLobby(grade, { enabled: !!currentUser && challengesAllowed })
  const liveCopy = liveCardCopy(lobby, grade)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setState((prev) => ({ ...prev, loading: true }))
      const results = await Promise.allSettled([
        // Grade-scoped in the QUERY, like the daily challenge beside it.
        // The catalogue rule below refuses another grade's pack anyway, so
        // this is not the guarantee — it is what stops the hub reading
        // every grade's games to throw all but one away.
        listGames({ grade }),
        getTodaysChallenge({ grade }),
        getMyHistory(HISTORY_WINDOW),
        getMyGameBadges(),
        getMyStreak(),
        // Games an admin permanently deleted. The seed fallback below ships
        // in the bundle, so without this list a deleted game keeps its card
        // on the hub — deleting the Firestore doc removes it from the LIVE
        // list only. Fail-open by construction (an unreadable list is an
        // empty set), because the fallback exists for exactly the outage
        // that would make this read fail.
        loadDeletedGameIds(),
        getMyTotalPoints(),
      ])
      if (cancelled) return

      const value = (i, fallback) => (results[i].status === 'fulfilled' ? results[i].value : fallback)
      // A live Firestore doc can still carry a retired mechanic — filter
      // here so the hub never advertises a game that opens on a
      // retirement card (the seed fallback already filters itself).
      const liveGames = value(0, []).filter((g) => !RETIRED_GAME_TYPES.has(g?.type))
      const deletedIds = value(5, null)
      setState((prev) => ({
        ...prev,
        loading: false,
        deletedIds,
        // The LIVE list, as it came back. The bundled fallback is not
        // folded in here any more: `buildCatalogue` takes both pools and
        // backs a type from the seed only when the live collection has no
        // pack of that type for this grade. Two fallback rules — one here
        // ("live is empty") and one there ("this mechanic is empty") — is
        // how the hub came to have two different answers to which pool a
        // row came from.
        games: liveGames,
        challenge: value(1, null),
        history: value(2, []),
        allTimePoints: value(6, null),
        badgesById: value(3, { byId: {} })?.byId || {},
        streak: value(4, { streak: 0, longestStreak: 0, signedIn: !!currentUser }),
      }))
    }

    load()
    return () => { cancelled = true }
  }, [currentUser, grade])

  // Every point ever saved, so a level is never lost. The recent rounds are the
  // floor: they are all there is when the all-time total can't be read.
  const recentPoints = state.history.reduce((sum, row) => sum + (Number(row.score) || 0), 0)
  const totalPoints = Math.max(recentPoints, Number(state.allTimePoints) || 0)
  const progress = levelInfo(totalPoints)
  const earnedIds = new Set(Object.keys(state.badgesById || {}))
  const earnedCount = GAME_BADGES.filter((b) => earnedIds.has(b.id)).length
  // The next sticker to win, in the collection's own order.
  const nextSticker = GAME_BADGES.find((b) => !earnedIds.has(b.id)) || null

  // Whether the Level strip and the Achievements shelf lead this page or
  // collapse to one line under it. See progressBlockMode.
  const progressMode = progressBlockMode({
    signedIn: !!currentUser,
    earnedCount,
    totalPoints,
  })
  const starterRow = progressStarterRow({ signedIn: !!currentUser, badgeCount: GAME_BADGES.length })

  // The catalogue: EVERY game this learner can play, at their grade and
  // no other, with the mockup's four mechanics leading — see
  // `buildCatalogue`, which owns that rule and the bug it replaced (the
  // hub used to render at most four rows however many games existed).
  //
  // `playableTypes` is what admits the `timed_quiz` packs — 27 of the 47
  // bundled games, and whatever an admin has added since. They have an
  // engine (`PlayGame` renders `TimedQuizGame`) and learner search already
  // lists them, so the hub refusing to browse them was the odd one out.
  //
  // `collectMapGames` then folds the Know Zambia packs into ONE row that
  // opens their menu page (/games/know-zambia). It runs on the finished
  // catalogue, so the grade scope, live-or-seed and the deleted list have
  // already decided which map games there are.
  const catalogue = useMemo(() => collectMapGames(buildCatalogue({
    mechanics: CATALOGUE_MECHANICS,
    playableTypes: PLAYABLE_GAME_TYPES,
    games: state.games,
    // The seeded pool backs a TYPE the live collection has no pack of for
    // this grade, so it is the second place a deleted game could come
    // back — hence `exclude`.
    seeded: getFallbackGames({ grade, exclude: state.deletedIds }),
    grade,
  })), [state.games, state.deletedIds, grade])

  const bestByGame = useMyBestScores(
    currentUser?.uid || null, state.history, catalogue.map((entry) => entry.game?.id),
  )

  // The catalogue grouped by subject. Map Quest has no engine yet, so it
  // joins Social Studies as a teaser row at the end of that group.
  // The padlock is a label only: the lock itself stays at the tap (PlayGame).
  const todayId = state.challenge?.game?.id || null
  const profileLoading = !!currentUser && !userProfile
  const isLocked = useCallback(
    (game) => gameLocked(game, { canAccessFullContent, isDemo: isDemoGame, todayId, profileLoading }),
    [canAccessFullContent, todayId, profileLoading],
  )
  const groups = useMemo(
    () => groupCatalogue(catalogue, { teasers: [MAP_QUEST_TEASER], isLocked }),
    [catalogue, isLocked],
  )
  const [openGroups, setOpenGroups] = useState(() => new Set())
  const toggleGroup = (key) => setOpenGroups((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const challengeGame = state.challenge?.game || null
  const streakDays = Number(state.streak?.streak) || 0
  // The card names the game it opens (and the destination's own word,
  // "challenge"), so tapping it lands on a screen the learner
  // recognises — see dailyHeroCopy for the two names this replaced.
  const daily = dailyHeroCopy({
    hasChallenge: !!challengeGame,
    streakDays,
    gameTitle: challengeGame?.title,
    doneToday: state.streak?.lastPlayedDate === todaysDateId(),
    waitingGrade: isPendingLearnerGrade(grade) ? grade : null,
  })
  // From the bell's own list, so the hub makes no extra call for it.
  const invite = beeInvite(notifications)
  // The practice race, one rank below the live card rather than beside it.
  // `zedRaceRow` owns why it is a row, why it is not also gated on being
  // signed in, and why it does not try to predict a fieldable race.
  const zedRace = zedRaceRow({ challengesAllowed })
  // The live race is signed-in only: the queue is written as the learner's
  // own doc. Spelling Bee is for signed-in learners in the grade the
  // spelling bank serves, behind the same guardian Challenges switch.
  const showLive = challengesAllowed && !!currentUser
  const showBee = showLive && userProfile?.role === 'learner' && beeOpenForGrade(grade)
  const gameGone = Boolean(useLocation().state?.gameGone)

  return (
    <div className="lhx-gh">
      <SeoHelmet
        title="Educational games"
        description="Play Zambian CBC-aligned learning games with daily challenges, XP levels, badges and the leaderboard."
        path="/games"
      />
      {/* A link to a game that is no longer here (PlayGame) ends on this page. */}
      {!gameGone && <GamesHubTour />}

      {/* The tab bar. No back chevron: Games IS a tab, so "back" has no
          destination a learner asked for. */}
      <div className="lhx-gh-bar">
        <h1 className="lhx-gh-title">Educational games</h1>
        {/* One quiet link. The count of challenge days is on today's
            challenge card just below and on the leaderboard, so the bar no
            longer repeats it in a chip of its own. */}
        <Link to="/games/leaderboard" className="lhx-gh-board">Leaderboard</Link>
      </div>
      {gameGone && <p className="lhx-stk-note" role="status">That game is not here any more. Try one of these.</p>}

      {/* Today’s challenge — one rotating game, NOT the /daily quiz. */}
      {state.loading ? (
        <Skeleton height={68} className="lhx-skel" style={{ borderRadius: 20 }} />
      ) : (
        <HeroCard
          as={challengeGame ? Link : 'div'}
          to={challengeGame ? '/games/daily' : undefined}
          variant="quiz"
          avatar={(
            <img
              src="/images/characters/friends/zing-start.webp"
              alt=""
              width="34"
              height="34"
              loading="lazy"
            />
          )}
          eyebrow={daily.eyebrow}
          grade={grade}
          title={daily.title}
          sub={daily.sub}
          action={daily.action}
          quietAction={daily.action === 'Play again'}
        />
      )}

      {/* Races and challenges: ONE card with a hairline between the rows,
          not three boxes. The live race keeps its own Play button and its
          grade, so the real opponent still does not read as a variant of
          the robot (#2496). */}
      {(showLive || zedRace || showBee) && (
        <section aria-labelledby="lhx-gh-others-title">
          <div className="lhx-gh-sect">
            <h2 className="lhx-gh-sect-title" id="lhx-gh-others-title">Races and challenges</h2>
          </div>
          <div className="lhx-gh-card">
            <div className="lhx-gh-rows">
              {/* The LIVE challenge — real same-grade matchmaking on the server
                  model (#2465). Signed-in only: the queue is written as the
                  learner's own doc. */}
              {showLive && (
                <HeroCard
                  as={Link}
                  to="/games/duel/live"
                  variant="race"
                  avatar={<span aria-hidden="true">⚔️</span>}
                  eyebrow="Live challenge"
                  grade={grade}
                  title="Race a learner"
                  sub={liveCopy.live ? (
                    <>
                      <span className="lhx-gh-live-dot" aria-hidden="true" />
                      {liveCopy.sub}
                    </>
                  ) : liveCopy.sub}
                  action="Play"
                />
              )}

              {/* Race Zing — the practice race, subordinate to the live card by
                  design. It is a ROW because two coral heroes made the real
                  opponent look like a variant of the bot (#2496); it is here at
                  all because that removal's own promise ("/games/duel is still
                  reachable") stopped being true the moment nothing linked to it.
                  Gated on challengesAllowed ALONE — a signed-out visitor gets no
                  live card, so this is their only race. See zedRaceRow. */}
              {zedRace && (
                <Link to="/games/duel" className="lhx-gh-practice">
                  <span className="lhx-gh-practice-ic" aria-hidden="true">
                    <img src="/images/characters/friends/zing-start.webp" alt="" width="30" height="30" loading="lazy" />
                  </span>
                  <span className="lhx-gh-practice-body">
                    <b>{zedRace.title}</b>
                    <span>{zedRace.sub}</span>
                  </span>
                  <span className="lhx-gh-practice-chev" aria-hidden="true">›</span>
                </Link>
              )}

              {/* Spelling Bee challenge — turn based, a friend's code or any
                  learner in the grade. Signed-in learners in the grade the spelling
                  bank serves (Grade 7) only — the server refuses anyone else — and
                  behind the same guardian Challenges switch. */}
              {showBee && (
                <Link
                  to={invite ? invite.to : '/games/bee'}
                  className="lhx-gh-practice"
                  onClick={() => { if (invite) markRead(invite.id) }}
                >
                  <span className="lhx-gh-practice-ic" aria-hidden="true">🐝</span>
                  <span className="lhx-gh-practice-body">
                    <b>Spelling Bee</b>
                    <span>{invite ? `${invite.who} has challenged you` : 'Challenge a friend to the same 10 words'}</span>
                  </span>
                  {invite
                    ? <span className="lhx-gh-practice-go">Play</span>
                    : <span className="lhx-gh-practice-chev" aria-hidden="true">›</span>}
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Your games — first for a learner with no progress yet, because a
          playable game is the one thing this page can offer them. */}
      <section>
        <div className="lhx-gh-sect">
          <h2 className="lhx-gh-sect-title">Your games</h2>
        </div>
        {state.loading ? (
          <div className="lhx-gh-list">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} height={68} className="lhx-skel" style={{ borderRadius: 18 }} />
            ))}
          </div>
        ) : (
          <div className="lhx-gh-groups">
            {/* One block per subject instead of one long list. Each block
                shows its first GROUP_PREVIEW_ROWS rows and keeps the rest
                in the page behind "Show all", so every game is still a
                link a learner (or a test) can reach. */}
            {groups.map((group) => (
              <GameGroup
                key={group.key}
                group={group}
                grade={grade}
                bestByGame={bestByGame}
                isLocked={isLocked}
                open={openGroups.has(group.key)}
                onToggle={() => toggleGroup(group.key)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Your rewards, BELOW the games: the games are what a learner came
          for, so they reach the first screen. One card, two rows. The ten
          stickers themselves are one tap away on the Sticker Collection,
          so the hub names the count and the next one to win instead of
          drawing nine padlocks. Only for a learner who has something here
          (progressBlockMode); everyone else gets the one line below. */}
      {progressMode === 'full' && (
        <section aria-labelledby="lhx-gh-rewards-title">
          <div className="lhx-gh-sect">
            <h2 className="lhx-gh-sect-title" id="lhx-gh-rewards-title">Your rewards</h2>
          </div>
          <div className="lhx-gh-card">
            <div className="lhx-gh-rows">
              <div className="lhx-lvl">
                <div className="lhx-lvl-top">
                  <div className="lhx-lvl-name">
                    <b>Games level {progress.level}</b>
                    <span>{progress.rank?.title || 'Learner'}</span>
                  </div>
                  <div className="lhx-lvl-xp">
                    {currentUser ? `${progress.pointsToNext} points to level ${progress.level + 1}` : 'Sign in to earn points'}
                  </div>
                </div>
                <div className="lhx-lvl-track"><i style={{ width: `${progress.progress}%` }} /></div>
              </div>
              <Link to="/games/stickers" className="lhx-gh-practice">
                <span className="lhx-gh-practice-body">
                  <b>My stickers</b>
                  <span>
                    {earnedCount} of {GAME_BADGES.length} won
                    {nextSticker ? `. Next: ${nextSticker.name}` : ''}
                  </span>
                </span>
                <span className="lhx-gh-practice-chev" aria-hidden="true">›</span>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* The compact twin of the card above: one row, below the
          games, that names the next thing to aim at rather than
          inventorying what the learner has not got. It reuses the
          practice-race row's shape, which is already the hub's "one
          tappable line" pattern. */}
      {progressMode === 'compact' && (
        <Link to={currentUser ? '/games/stickers' : joinLink('/login', '/games')} className="lhx-gh-practice">
          <span className="lhx-gh-practice-ic" aria-hidden="true">{starterRow.icon}</span>
          <span className="lhx-gh-practice-body">
            <b>{starterRow.title}</b>
            <span>{starterRow.sub}</span>
          </span>
          <span className="lhx-gh-practice-chev" aria-hidden="true">&rsaquo;</span>
        </Link>
      )}
    </div>
  )
}

/**
 * One hero card. `as` is Link or a plain div, because the empty daily state
 * is a statement rather than a destination — a card that says "no quiz
 * today" must not be tappable into a page that says it again.
 *
 * The classes are `lhx-gh-hero*`, not `lhx-hero*`: learnerTheme.css already
 * owns `.lhx-hero`, `.lhx-hero-title` and `.lhx-hero-sub` for Home's hero
 * panel. Sharing those names made this card inherit Home's centred,
 * column layout depending on which stylesheet the bundler emitted last —
 * a collision that looked like a CSS bug and was a naming one.
 */
function HeroCard({ as: Tag, to, variant, avatar, eyebrow, grade, title, sub, action, quietAction = false }) {
  const props = Tag === 'div' ? {} : { to }
  return (
    <Tag className={`lhx-gh-hero lhx-gh-hero-${variant}`} {...props}>
      <span className="lhx-gh-hero-avatar" aria-hidden="true">{avatar}</span>
      <span className="lhx-gh-hero-body">
        <span className="lhx-gh-hero-eyebrow">
          {eyebrow}
          <span className="lhx-gh-hero-grade">Grade {grade}</span>
        </span>
        <span className="lhx-gh-hero-title">{title}</span>
        <span className="lhx-gh-hero-sub">{sub}</span>
      </span>
      {action && <span className={`lhx-gh-hero-btn${quietAction ? ' is-quiet' : ''}`}>{action}</span>}
    </Tag>
  )
}

/**
 * Map Quest — no engine at all yet, as against a mechanic that has one but
 * no pack for this grade, so it states its own subject and its own reason.
 * It never shows a New pill: a row that looks openable and is not is worse
 * than one that says what it is.
 */
const MAP_QUEST_TEASER = {
  key: 'teaser:map-quest',
  type: 'map_place',
  name: 'Map Quest',
  game: null,
  teaser: true,
  group: 'social',
  iconKey: 'map',
  skin: 'g-map',
  meta: gameMetaLine('Social Studies', 'Maps'),
}

/**
 * One subject block: a header with the subject's icon, name and how many
 * games it has, then its rows.
 *
 * Rows past the first GROUP_PREVIEW_ROWS stay in the page with `hidden`
 * rather than being left out, so "Show all" only changes what is drawn.
 * `entry.key` rather than `entry.type`: a type can own more than one row.
 * `entry.name` rather than the doc's title: the catalogue decides when a
 * row speaks for its mechanic and when it must speak for its own pack.
 */
function GameGroup({ group, grade, bestByGame, isLocked, open, onToggle }) {
  const extra = group.rows.length - GROUP_PREVIEW_ROWS
  const listId = `lhx-gh-group-${group.key}`
  return (
    <section className={`lhx-gh-group ${group.cls}`} aria-labelledby={`${listId}-title`}>
      <div className="lhx-gh-group-head">
        <span className="lhx-gh-group-ic" aria-hidden="true"><GameIcon name={groupIconKey(group.key)} size={26} /></span>
        <h3 className="lhx-gh-group-title" id={`${listId}-title`}>{group.name}</h3>
        <span className="lhx-gh-group-count">{groupCountLabel(group.count)}</span>
      </div>
      <div className="lhx-gh-group-body">
      <div className="lhx-gh-list" id={listId}>
        {group.rows.map((entry, i) => {
          const hidden = !open && i >= GROUP_PREVIEW_ROWS
          if (entry.collection) {
            return <CollectionCard key={entry.key} entry={entry} group={group} hidden={hidden} />
          }
          if (entry.game) {
            return (
              <GameCard
                key={entry.key}
                name={entry.name}
                game={entry.game}
                best={bestByGame.get(entry.game.id) || 0}
                locked={isLocked(entry.game)}
                hidden={hidden}
              />
            )
          }
          if (entry.teaser) {
            return (
              <UnavailableRow
                key={entry.key}
                name={entry.name}
                icon={gameIconKey(entry)}
                skin={entry.skin}
                meta={entry.meta}
                hidden={hidden}
              />
            )
          }
          // The icon is the MECHANIC's, not the pack's — TYPE_SKIN is keyed
          // by type — so a grade with no pack still shows the game it is
          // waiting for rather than a generic tile.
          return (
            <UnavailableRow
              key={entry.key}
              name={entry.name}
              grade={grade}
              icon={gameIconKey(entry)}
              skin={TYPE_SKIN[entry.type]?.cls}
              hidden={hidden}
            />
          )
        })}
      </div>
      {extra > 0 && (
        <button
          type="button"
          className="lhx-gh-group-more"
          aria-expanded={open}
          aria-controls={listId}
          onClick={onToggle}
        >
          {/* No number: one row can be six games, so a row count here would
              disagree with the group's own "8 games". */}
          {open ? 'Show fewer' : 'Show all'}
          <ChevronDown open={open} />
        </button>
      )}
      </div>
    </section>
  )
}

/**
 * One row that stands for several games and opens their menu — Know
 * Zambia's six map games (`collectMapGames`). Built from the same parts as
 * `GameCard` so the list keeps one row height.
 *
 * The meta line says how many games are behind the card, because that is
 * the one thing this row knows that a game row does not. The pill is
 * always Play: a best score belongs to one game, and this row is not one.
 */
function CollectionCard({ entry, group, hidden = false }) {
  return (
    <Link to={entry.collection.to} className="lhx-game" hidden={hidden}>
      <span className={`lhx-game-icon ${group.cls}`} aria-hidden="true"><GameIcon name={gameIconKey(entry)} /></span>
      <span className="lhx-game-main">
        <b>{entry.name}</b>
        <span>{gameMetaLine(group.name, groupCountLabel(entry.collection.games.length))}</span>
      </span>
      <span className="lhx-game-end">
        <span className="lhx-game-pill is-play">Play<PillIcon kind="play" /></span>
        <span className="lhx-game-chev" aria-hidden="true">›</span>
      </span>
    </Link>
  )
}

/**
 * A row for something the learner cannot open yet.
 *
 * Two callers with the same shape and different reasons: a catalogue
 * mechanic with no pack for this grade (`grade` given, copy from
 * `unavailableRowCopy`), and the Map Quest teaser, which has no engine at
 * all and states its own subject (`meta` given).
 *
 * It is a row rather than an omission on purpose — see `buildCatalogue`.
 * Structurally identical to `GameCard` so the list keeps one row height;
 * `aria-disabled` and the absence of a link are what say it does not open.
 */
function UnavailableRow({ name, grade, icon, skin, meta, hidden = false }) {
  const copy = grade == null ? null : unavailableRowCopy(grade)
  return (
    <div className="lhx-game" aria-disabled="true" hidden={hidden}>
      <span className={`lhx-game-icon ${skin || 'g-math'}`} aria-hidden="true"><GameIcon name={icon} /></span>
      <span className="lhx-game-main">
        <b>{name}</b>
        <span>{meta ?? copy.meta}</span>
      </span>
      <span className="lhx-game-end">
        <span className="lhx-game-pill is-soon">{copy?.pill ?? 'Soon'}</span>
        <span className="lhx-game-chev" aria-hidden="true">›</span>
      </span>
    </div>
  )
}

/**
 * One game row: icon, name, one meta line, one status pill, chevron.
 *
 * `name` is decided by `buildCatalogue`, not here. The card used to call
 * `mechanicName(game)` itself, which was right while a mechanic could own
 * only one row and wrong the moment it can own several — four Grade 4
 * quizzes would all have printed "Game", and two Meaning Match packs would
 * both have printed "Meaning Match". Only the catalogue knows how many
 * packs a mechanic has, so only the catalogue can choose between the
 * mechanic's name and the pack's own title.
 */
function GameCard({ name, game, best, locked = false, hidden = false }) {
  const { currentUser } = useAuth()
  const subject = gameSubjectMeta(game.subject)
  const skin = TYPE_SKIN[game.type] || SUBJECT_SKIN[subject?.slug] || { emoji: '🎮', cls: 'g-math' }
  const subjectLabel = subject?.label || ''
  // Number Path has a level path, so its own progress is the honest second
  // half of the meta line; every other mechanic names its CBC topic.
  const topic = game.type === 'number_target'
    ? `Level ${currentLevel(readPathProgress(game.id, currentUser?.uid || null))}`
    : game.cbc_topic || ''
  const status = gameStatusPill({ best, isNew: isRecentlyAdded(game.createdAt, Date.now()), locked })

  return (
    <Link to={`/games/play/${game.id}`} className="lhx-game" hidden={hidden}>
      <span className={`lhx-game-icon ${skin.cls}`} aria-hidden="true"><GameIcon name={gameIconKey({ type: game.type, game, name })} /></span>
      <span className="lhx-game-main">
        <b>{name}</b>
        <span>{gameMetaLine(subjectLabel, topic)}</span>
      </span>
      <span className="lhx-game-end">
        <span className={`lhx-game-pill is-${status.kind}`}>{status.label}<PillIcon kind={status.kind} /></span>
        <span className="lhx-game-chev" aria-hidden="true">›</span>
      </span>
    </Link>
  )
}

/**
 * The small mark after a pill's word: a trophy beside a best score, a play
 * triangle beside Play, a sparkle beside New. Decoration only — the word
 * says it all — so it is aria-hidden.
 */
function PillIcon({ kind }) {
  if (kind === 'best') {
    return (
      <svg className="lhx-game-pill-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6" />
      </svg>
    )
  }
  if (kind === 'play') {
    return (
      <svg className="lhx-game-pill-ic" width="10" height="10" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 4 20 12 6 20z" fill="currentColor" />
      </svg>
    )
  }
  if (kind === 'locked') {
    return (
      <svg className="lhx-game-pill-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    )
  }
  if (kind === 'new') {
    return (
      <svg className="lhx-game-pill-ic" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" fill="currentColor" />
      </svg>
    )
  }
  return null
}

/** The arrow on a group's Show all button, turned up once it is open. */
function ChevronDown({ open }) {
  return (
    <svg className={`lhx-gh-group-more-ic${open ? ' is-open' : ''}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}
