import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { LockClosedIcon, PuzzlePieceIcon, SparklesIcon } from '@heroicons/react/24/solid'
import {
  getGame,
  gradeByValue,
  listGames,
} from '../services/gamesService'
import { getFallbackGame, getFallbackGames, isDemoGame } from '../../../data/gamesSeed'
import { getTodaysChallenge } from '../../../utils/dailyChallengeService'
import { resolveLearnerGrade } from '../lib/gamesHubCore'
import { gameSubjectMeta } from '../lib/gameSubjects'
import { loadDeletedGameIds } from '../../../utils/gameTombstones'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscription } from '../../../hooks/useSubscription'
import UpgradeModal from '../../../components/subscription/UpgradeModal'
import GameStickerStyles from '../../../shared/components/GameStickerStyles'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import '../playGame.css'
import SignInButton from '../components/SignInButton'
import { RETIRED_GAME_TYPES } from '../../../data/gamesSeed'
import {
  getGameAccessMeta,
  getGameTypeTheme,
  getSubjectMascot,
} from '../components/gamesUi'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'

// Each game's code is fetched when that game is opened, not with this page: all
// of them together were 350 KB for a learner who came to play one.
const ENGINES = {
  timed_quiz: lazy(() => import('../components/TimedQuizGame')),
  memory_match: lazy(() => import('../components/MeaningMatchGame')),
  word_power: lazy(() => import('../components/WordPowerGame')),
  punctuation: lazy(() => import('../components/PunctuationProGame')),
  label_diagram: lazy(() => import('../components/LabelItGame')),
  word_builder: lazy(() => import('../components/WordBuilderGame')),
  number_target: lazy(() => import('../components/NumberTargetGame')),
  map_place: lazy(() => import('../components/KnowZambiaGame')),
  fraction_ladder: lazy(() => import('../components/FractionLadderGame')),
  story_trail: lazy(() => import('../components/StoryTrailGame')),
}

// Game types whose engine brings its own full-screen `.lhx` chrome (exit
// control, head bar, win screen) — these render bare, in the learner design
// system, without the legacy GamesShell nav or the zx-card hero. The first
// four are the prototype-v3 rebuild (learner redesign step 4); map_place and
// fraction_ladder shipped later with identical chrome but were left mounting
// INSIDE the legacy shell, which stacked two clashing headers (amber/serif
// shell over the purple `.lhx` game) on every map and fraction round.
const PROTO_ENGINES = new Set([
  'number_target',
  'word_builder',
  'memory_match',
  'word_power',
  'punctuation',
  'label_diagram',
  'map_place',
  'fraction_ladder',
  'story_trail',
])

const GETTING_READY = <LearnerLoading shape="cards" label="Getting your game ready…" />

/**
 * /games/play/:gameId — play surface.
 */
export default function PlayGame() {
  const { gameId } = useParams()
  const { currentUser, userProfile } = useAuth()
  const { canAccessFullContent } = useSubscription()
  const [game, setGame] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [showUpgrade, setShowUpgrade] = useState(false)
  // A quiz round is on the screen (TimedQuizGame says so): see the back row below.
  const [quizPlaying, setQuizPlaying] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      // The bundled seed is what makes a game playable before it is seeded
      // and during a Firestore outage — and it is also why a permanently
      // deleted game stayed launchable through an old direct link. The
      // deletion list is loaded alongside the live doc (fail-open: an
      // unreadable list leaves the fallback as it was) and consulted only
      // on the fallback path, so a live doc is never gated behind it.
      try {
        const [live, deletedIds] = await Promise.all([
          getGame(gameId),
          loadDeletedGameIds(),
        ])
        if (cancelled) return
        if (live) {
          setGame(live)
          return
        }

        const fallback = getFallbackGame(gameId, { exclude: deletedIds })
        if (fallback) setGame(fallback)
        else setNotFound(true)
      } catch (err) {
        if (cancelled) return
        console.error('PlayGame load failed', err)
        const fallback = getFallbackGame(gameId, { exclude: await loadDeletedGameIds() })
        if (fallback) setGame(fallback)
        else setNotFound(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [gameId])

  // Today's challenge is free for everyone, whatever game it is. The check is
  // made here, against the real pick for the learner's grade, so a mark in the
  // address cannot open any other game.
  const grade = resolveLearnerGrade(userProfile)
  const wouldLock = !!game && !isDemoGame(game) && !canAccessFullContent
  const [todays, setTodays] = useState({ grade: null, game: null })
  useEffect(() => {
    if (!wouldLock) return undefined
    let cancelled = false
    getTodaysChallenge({ grade })
      .then((c) => { if (!cancelled) setTodays({ grade, game: c?.game || null }); return null })
      .catch(() => { if (!cancelled) setTodays({ grade, game: null }) })
    return () => { cancelled = true }
  }, [wouldLock, grade])
  const checkingToday = wouldLock && todays.grade !== grade

  if (notFound) return <Navigate to="/games" replace state={{ gameGone: true }} />
  if (loading || !game || checkingToday) {
    return (
      <PlayPage title="Games">
        {GETTING_READY}
      </PlayPage>
    )
  }

  const gradeMeta = gradeByValue(game.grade)
  const subjectMeta = gameSubjectMeta(game.subject)
  const locked = wouldLock && todays.game?.id !== game.id

  // The rebuilt prototype-v3 engines bring their own full-screen `.lhx`
  // chrome (path head, ✕ control, win screen) — mount them bare, without
  // the legacy GamesShell/GameHeader wrapper. The Premium lock and the
  // retired-game note use the same `.lhx` page (PlayPage below).
  if (!locked && PROTO_ENGINES.has(game.type)) {
    return (
      <>
        <SeoHelmet
          title={game.title}
          description={game.description || `Play ${game.title} on ZedExams. CBC-aligned learning game for ${gradeMeta?.label || 'Zambian learners'}.`}
          path={`/games/play/${game.id || gameId}`}
        />
        <GameEngine game={game} />
      </>
    )
  }

  // timed_quiz (the daily-quiz engine) keeps its component untouched —
  // it carries the Phase 3 assessment-engine flag wiring and two pinned
  // specs — but plays inside the learner shell: a `.lhx` page with the
  // prototype back row, GameStickerStyles for its animations, and the
  // `.lhx-tq` bridge in gamesProto.css restyling its zx vocabulary to
  // the prototype palette (colours only, structure identical).
  if (!locked && game.type === 'timed_quiz') {
    return (
      <div className="lhx lhx-bare">
        <SeoHelmet
          title={game.title}
          description={game.description || `Play ${game.title} on ZedExams. CBC-aligned learning game for ${gradeMeta?.label || 'Zambian learners'}.`}
          path={`/games/play/${game.id || gameId}`}
        />
        <div className="lhx-page">
          {/* While a round is on the screen its own top bar has the way out
              and the game's name, so this row steps aside. The page keeps a
              heading for a screen reader. */}
          {quizPlaying && <h1 className="lhx-sr-only">{game.title}</h1>}
          {!quizPlaying && (
            <PlayTop title={game.title} sub={[subjectMeta?.label, gradeMeta?.label].filter(Boolean).join(' · ')} />
          )}
          <div className="lhx-tq">
            <GameStickerStyles />
            <GameEngine game={game} onPlayingChange={setQuizPlaying} />
          </div>
        </div>
      </div>
    )
  }

  const sub = [subjectMeta?.label, gradeMeta?.label].filter(Boolean).join(' · ')
  return (
    <PlayPage title={game.title} sub={sub}>
      <SeoHelmet
        title={game.title}
        description={game.description || `Play ${game.title} on ZedExams. CBC-aligned learning game for ${gradeMeta?.label || 'Zambian learners'}.`}
        path={`/games/play/${game.id || gameId}`}
      />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
      <GameHeader game={game} subjectMeta={subjectMeta} gradeMeta={gradeMeta} />
      {locked ? (
        <PremiumLockedState
          currentUser={currentUser}
          grade={grade}
          todaysGame={todays.game}
          onUpgrade={() => setShowUpgrade(true)}
        />
      ) : (
        <GameEngine game={game} />
      )}
    </PlayPage>
  )
}

/**
 * The learner-look page the game's own screens sit on: the same top as
 * the playable quiz games (one back control, the game's name and
 * its subject), in place of the old GamesShell header and its breadcrumb,
 * which printed "Games" twice.
 */
function PlayTop({ title, sub }) {
  const back = useBackTo('/games')
  return <LearnerPageTop back={back} title={title} sub={sub} />
}

function PlayPage({ title, sub, children }) {
  return (
    <div className="lhx lhx-bare">
      <div className="lhx-page">
        <PlayTop title={title} sub={sub} />
        <div className="lhx-gp">{children}</div>
      </div>
    </div>
  )
}

function GameHeader({ game, subjectMeta, gradeMeta }) {
  const typeTheme = getGameTypeTheme(game.type)
  const mascot = getSubjectMascot(subjectMeta?.slug || game.subject)
  const subjectKey = String(subjectMeta?.slug || game.subject || '').toLowerCase()
  const TypeIcon = typeTheme.icon
  const accessMeta = getGameAccessMeta(game)
  const AccessIcon = accessMeta.icon
  const accessTone = /premium/i.test(accessMeta.label) ? 'is-premium' : /free/i.test(accessMeta.label) ? 'is-free' : ''

  return (
    <header className="lhx-card lhx-gp-head">
      <span role="img" aria-label={mascot.name} className={`lhx-gp-mascot is-${subjectKey}`}>
        {mascot.emoji}
      </span>
      <div className="min-w-0 flex-1">
        <div className="lhx-gp-chips">
          {gradeMeta && <span className="lhx-gp-chip">{gradeMeta.label}</span>}
          {subjectMeta && <span className="lhx-gp-chip">{subjectMeta.label}</span>}
          <span className="lhx-gp-chip">
            <TypeIcon aria-hidden="true" />
            {typeTheme.label}
          </span>
          <span className={`lhx-gp-chip ${accessTone}`}>
            <AccessIcon aria-hidden="true" />
            {accessMeta.label}
          </span>
          {game.cbc_topic && (
            <span className="lhx-gp-chip">
              <SparklesIcon aria-hidden="true" />
              {game.cbc_topic}
            </span>
          )}
        </div>
        <p className="lhx-gp-with">With {mascot.name}</p>
        <h2 className="lhx-gp-title">{game.title}</h2>
        {game.description && <p className="lhx-gp-desc">{game.description}</p>}
      </div>
    </header>
  )
}

/** The games this learner can open now: today's challenge, then the free ones. */
function useFreeGames({ grade, todaysGame }) {
  const [games, setGames] = useState([])
  useEffect(() => {
    let cancelled = false
    async function load() {
      const [live, deletedIds] = await Promise.all([
        listGames({ grade }).catch(() => []),
        loadDeletedGameIds().catch(() => null),
      ])
      if (cancelled) return
      const list = live.length ? live : getFallbackGames({ grade, exclude: deletedIds })
      setGames(list.filter((g) => isDemoGame(g) && !RETIRED_GAME_TYPES.has(g.type)))
    }
    load()
    return () => { cancelled = true }
  }, [grade])
  if (!todaysGame) return games
  return [todaysGame, ...games.filter((g) => g.id !== todaysGame.id)]
}

function PremiumLockedState({ currentUser, grade, todaysGame, onUpgrade }) {
  const freeGames = useFreeGames({ grade, todaysGame })
  return (
    <section className="lhx-card lhx-gp-note">
      <div className="lhx-gp-note-icon is-lock" aria-hidden="true">
        <LockClosedIcon />
      </div>
      <h2>This game is part of Premium</h2>
      <p>{freeGames.length > 0 ? 'You need Premium to play it. The games below are free.' : 'You need Premium to play it.'}</p>
      <div className="lhx-gp-actions">
        {currentUser ? (
          <button type="button" className="lhx-btn lhx-btn-primary" onClick={onUpgrade}>Upgrade to play</button>
        ) : (
          <>
            <Link to="/pricing" className="lhx-btn lhx-btn-primary">See what Premium opens</Link>
            <SignInButton look="second" label="Already have Premium? Sign in" />
          </>
        )}
      </div>
      {freeGames.length > 0 && (
        <div className="lhx-gp-free">
          <h3>Games you can play free</h3>
          <ul>
            {freeGames.map((g) => (
              <li key={g.id}>
                <Link to={`/games/play/${g.id}`}>
                  <b>{g.title}</b>
                  <span>{g.id === todaysGame?.id ? 'Today’s challenge' : gameSubjectMeta(g.subject)?.label || 'Free'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function GameEngine({ game, onPlayingChange }) {
  const Engine = ENGINES[game.type]
  if (Engine) {
    return (
      <Suspense fallback={game.type === 'timed_quiz' ? GETTING_READY : <PlayPage title={game.title}>{GETTING_READY}</PlayPage>}>
        <Engine game={game} {...(onPlayingChange && { onPlayingChange })} />
      </Suspense>
    )
  }

  // The 2026-08 redesign retired the legacy mechanics (learner redesign
  // step 4). A live Firestore doc of a retired type can still be reached
  // by an old bookmark or a stale list — say so warmly instead of
  // rendering the "not wired" developer card.
  if (RETIRED_GAME_TYPES.has(game.type)) {
    return (
      <section className="lhx-card lhx-gp-note">
        <div className="lhx-gp-note-icon" aria-hidden="true">🏝️</div>
        <h2>This game has retired</h2>
        <p>
          {game.title} took a bow when the new games arrived. Try Number Path, Spelling, Meaning Match or Punctuation Pro — same points, stickers and leaderboard.
        </p>
        <div className="lhx-gp-actions">
          <Link to="/games" className="lhx-btn lhx-btn-primary">See the new games</Link>
        </div>
      </section>
    )
  }

  return (
    <section className="lhx-card lhx-gp-note">
      <div className="lhx-gp-note-icon" aria-hidden="true">
        <PuzzlePieceIcon />
      </div>
      <h2>This game can’t open yet</h2>
      <p>We are still getting it ready. Please pick another game.</p>
    </section>
  )
}
