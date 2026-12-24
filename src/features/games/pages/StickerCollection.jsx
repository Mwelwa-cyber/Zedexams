/**
 * StickerCollection — the prototype's view-stickers: the full-page sticker
 * grid behind the games hub's sticker shelf.
 *
 * The chrome is the mockup's; the stickers are the REAL award system —
 * the GAME_BADGES registry, earned state from badges/{uid}.gameBadges,
 * awarded at round end by evaluateAndAwardGameBadges. No new award
 * machinery and no invented criteria: the prototype's "reach #1 this
 * week" and "win a live challenge" stickers name awards this build does
 * not grant, so they do not appear — every locked sticker's "how" line
 * is the registry's own hint, something the learner can actually do.
 */
import { useEffect, useState } from 'react'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { GAME_BADGES } from '../../../data/gameBadges'
import { getMyGameBadges } from '../../../utils/gameBadgesService'
import { SectionSkeleton } from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo, useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import StickerArt, { wonFirst } from '../../../shared/components/StickerArt'

export default function StickerCollection() {
  const back = useBackTo('/games')
  const toGames = useGoUp('/games')
  const { currentUser } = useAuth()
  const [state, setState] = useState({ loading: true, failed: false, byId: {} })

  useEffect(() => {
    let cancelled = false
    getMyGameBadges()
      .then((res) => { if (!cancelled) setState({ loading: false, failed: false, byId: res?.byId || {} }) })
      .catch(() => { if (!cancelled) setState({ loading: false, failed: true, byId: {} }) })
    return () => { cancelled = true }
  }, [currentUser])

  const earnedIds = new Set(Object.keys(state.byId))
  const earnedCount = GAME_BADGES.filter((b) => earnedIds.has(b.id)).length
  const upNext = currentUser && !state.failed ? GAME_BADGES.find((b) => !earnedIds.has(b.id)) : null

  return (
    <div className="lhx-stack">
      <SeoHelmet title="Sticker Collection" path="/games/stickers" noIndex />
      <LearnerPageTop back={back} title="Sticker Collection" sub="Win stickers by playing games" />

      {state.loading ? (
        <div className="lhx-card"><SectionSkeleton lines={4} height={62} /></div>
      ) : (
        <>
          <div className="lhx-stk-note">
            {!currentUser
              ? 'Sign in to start collecting. Every game you finish can win a sticker.'
              : state.failed
                ? 'We couldn’t load the stickers you have won. They are safe. Check your internet and open this page again.'
                : `You have won ${earnedCount} of ${GAME_BADGES.length} stickers.`}
          </div>
          {upNext && (
            <section className="lhx-card lhx-stk-next" aria-label="Next to win">
              <StickerArt badge={upNext} earned={false} />
              <div className="lhx-stk-next-main">
                <span className="lhx-stk-next-lab">Next to win</span>
                <b>{upNext.name}</b>
                <span>{upNext.hint}</span>
              </div>
              <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={toGames}>Pick a game</button>
            </section>
          )}
          <ul className="lhx-stk-grid">
            {wonFirst(GAME_BADGES, earnedIds).map((badge) => {
              const earned = earnedIds.has(badge.id)
              return (
                <li key={badge.id} className={`lhx-stk ${earned ? 'is-earned' : 'is-locked'}`}>
                  <StickerArt badge={badge} earned={earned} />
                  <div className="lhx-stk-nm">{badge.name}</div>
                  {!state.failed && <span className="lhx-sr-only">{earned ? 'You have won this one.' : 'Not won yet.'}</span>}
                  <div className="lhx-stk-how">{earned ? badge.description : badge.hint}</div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
