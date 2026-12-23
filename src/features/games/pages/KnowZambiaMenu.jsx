/**
 * /games/know-zambia — the Know Zambia menu.
 *
 * The games hub used to list Know Zambia as six rows, one per map game
 * (provinces, capitals, journey, odd one out, neighbours, ceremonies). The
 * owner chose ONE card on 2026-12-18; that card opens this page, and this
 * page is where the six are picked from.
 *
 * ── What this page is careful not to change ────────────────────────────
 *
 * It is a list of links and nothing more. Each card opens the same
 * `/games/play/:id` the hub's row used to, so every game keeps its own id
 * and with it its own best score, its own leaderboard points and its own
 * turn in the daily rotation. No pack was merged, renamed or removed.
 *
 * ── Why it builds the whole catalogue to show six cards ────────────────
 *
 * The hub decides which games a learner has with `buildCatalogue`: the
 * learner's grade only, the live collection or else the bundled seed (never
 * both), minus the games an admin permanently deleted. This page runs the
 * same function on the same three inputs and then takes the map games out
 * of it (`mapGamesOf`). A second, simpler rule here — "the seed's map
 * packs", say — would be a second answer to which games exist, and the
 * card on the hub could then promise six games and open on five.
 *
 * Renders inside LearnerLayout like /games/stickers and
 * /games/leaderboard, on the reading column (see learnerPageWidth).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LockClosedIcon } from '@heroicons/react/24/solid'
import '../gamesProto.css'
import './knowZambiaMenu.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscription } from '../../../hooks/useSubscription'
import { getTodaysChallenge } from '../../../utils/dailyChallengeService'
import {
  buildCatalogue,
  gameLocked,
  MAP_COLLECTION_NAME,
  MAP_MENU_PATH,
  mapGamesOf,
  mapMenuItems,
  mapMenuLead,
  resolveLearnerGrade,
} from '../lib/gamesHubCore'
import {
  CATALOGUE_MECHANICS,
  PLAYABLE_GAME_TYPES,
  RETIRED_GAME_TYPES,
  getFallbackGames,
  isDemoGame,
} from '../../../data/gamesSeed'
import { loadDeletedGameIds } from '../../../utils/gameTombstones'
import { HISTORY_WINDOW, getMyHistory, listGames } from '../services/gamesService'
import { useMyBestScores } from '../hooks/useMyBestScores'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

export default function KnowZambiaMenu() {
  const goUp = useGoUp('/games')
  const { currentUser, userProfile } = useAuth()
  const { canAccessFullContent } = useSubscription()
  const grade = resolveLearnerGrade(userProfile)
  const [state, setState] = useState({ loading: true, games: [], history: [], deletedIds: null, todayId: null })

  useEffect(() => {
    let cancelled = false

    async function load() {
      setState((prev) => ({ ...prev, loading: true }))
      // allSettled, as on the hub: one failed read must not empty the page.
      // A failed games read leaves the live list empty, and the catalogue
      // then backs the map games from the bundled seed.
      const results = await Promise.allSettled([
        listGames({ grade }),
        getMyHistory(HISTORY_WINDOW),
        loadDeletedGameIds(),
        getTodaysChallenge({ grade }),
      ])
      if (cancelled) return
      const value = (i, fallback) => (results[i].status === 'fulfilled' ? results[i].value : fallback)
      setState({
        loading: false,
        games: value(0, []).filter((g) => !RETIRED_GAME_TYPES.has(g?.type)),
        history: value(1, []),
        deletedIds: value(2, null),
        todayId: value(3, null)?.game?.id || null,
      })
    }

    load()
    return () => { cancelled = true }
  }, [currentUser, grade])

  const mapGames = useMemo(() => {
    const catalogue = buildCatalogue({
      mechanics: CATALOGUE_MECHANICS,
      playableTypes: PLAYABLE_GAME_TYPES,
      games: state.games,
      seeded: getFallbackGames({ grade, exclude: state.deletedIds }),
      grade,
    })
    return mapGamesOf(catalogue)
  }, [state.games, state.deletedIds, grade])
  const bestByGame = useMyBestScores(
    currentUser?.uid || null, state.history, mapGames.map((game) => game.id),
  )
  const items = useMemo(
    () => mapMenuItems(mapGames, {
      bestByGame,
      now: Date.now(),
      isLocked: (game) => gameLocked(game, {
        canAccessFullContent,
        isDemo: isDemoGame,
        todayId: state.todayId,
        profileLoading: !!currentUser && !userProfile,
      }),
    }),
    [mapGames, bestByGame, canAccessFullContent, state.todayId, currentUser, userProfile],
  )

  return (
    <div className="lhx-kz">
      <SeoHelmet title={MAP_COLLECTION_NAME} path={MAP_MENU_PATH} noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Games" onClick={goUp} />
        <div>
          <h1 className="lhx-back-title">{MAP_COLLECTION_NAME}</h1>
          <div className="lhx-back-sub">Social Studies · Grade {grade}</div>
        </div>
      </div>

      {state.loading ? (
        <div className="lhx-kz-grid" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} height={132} className="lhx-skel" style={{ borderRadius: 18 }} />
          ))}
        </div>
      ) : items.length === 0 ? (
        // A grade with no map game. The hub shows no Know Zambia card for
        // it, so this is only reached by a typed or saved address.
        <div className="lhx-kz-empty">
          <p>{mapMenuLead(0)}.</p>
          <button type="button" className="lhx-btn lhx-btn-primary" onClick={goUp}>Back to Games</button>
        </div>
      ) : (
        <>
          <div className="lhx-kz-lead">
            <h2>{mapMenuLead(items.length)}</h2>
            <p>
              {currentUser
                ? 'Pick one. Your best score is kept for each.'
                : 'Pick one to start.'}
            </p>
          </div>
          <ul className="lhx-kz-grid">
            {items.map((item) => (
              <li key={item.key}>
                <Link to={item.to} className="lhx-kz-card">
                  <span className="lhx-kz-card-top">
                    <span className="lhx-game-icon g-map" aria-hidden="true">{item.emoji}</span>
                    <span className={`lhx-game-pill is-${item.status.kind}`}>{item.status.kind === 'locked' && <LockClosedIcon width={13} height={13} aria-hidden="true" />}{item.status.label}</span>
                  </span>
                  <b>{item.name}</b>
                  <span className="lhx-kz-card-blurb">{item.blurb}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
