// src/features/learnerHome/pages/LearnerProfilePage.jsx
//
// /profile for learners — the prototype-v6 "My Profile" view (learner
// redesign step 10), rendered inside the learner shell so the four-tab
// nav stays visible, exactly as the mockup keeps it.
//
// Everything on screen is real data:
//   - hero: display name, grade · term · school, guardian chip (rendered
//     ONLY when a guardian actually approved — an adult learner or a
//     migration-era account shows no chip rather than a false claim)
//   - level / streak / badges tiles + the XP bar: the learner ladder in
//     /learnerStats (gamificationCore levelFromXp) and the sticker
//     shelf in badges/{uid}
//   - "This week": quizzes / games / topics counted over the last 7 days
//     (useWeeklySummary)
// The old shared ProfilePage remains for teachers/admins — see
// src/app/routes/ProfileRoute.jsx.

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import { useAuth } from '../../../contexts/AuthContext'
import useLearnerStats from '../../../hooks/useLearnerStats'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import useWeeklySummary from '../hooks/useWeeklySummary'
import { getMyGameBadges } from '../../../utils/gameBadgesService'
import { GAME_BADGES } from '../../../data/gameBadges'
import { displayStreak } from '../../../utils/gamificationCore'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { resolveLearnerAccess } from '../../../utils/guardianConsent'
import { resolveLearnerCalendar, termLabelShort } from '../../../utils/learnerCalendar'
import { resolveActiveTerm, calendarTermInputs, normalizeTerm, firstNameOf } from '../lib/learnerHomeCore'
import { readJson, preferredTermKey } from '../lib/learnerLocal'
import ProfileAvatar from '../../../shared/components/ProfileAvatar'
import StickerArt, { wonFirst } from '../../../shared/components/StickerArt'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerShell from '../components/LearnerShell'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import '../learnerProfile.css'

export default function LearnerProfilePage() {
  const { currentUser, userProfile, logout } = useAuth()
  const navigate = useNavigate()
  const back = useBackTo('/dashboard')
  const uid = currentUser?.uid

  const { stats, level } = useLearnerStats(uid)
  const week = useWeeklySummary(uid)

  const [earnedBadges, setEarnedBadges] = useState(null) // null = loading
  useEffect(() => {
    let alive = true
    getMyGameBadges()
      .then((r) => { if (alive) setEarnedBadges(r?.byId || {}) })
      .catch(() => { if (alive) setEarnedBadges({}) })
    return () => { alive = false }
  }, [uid])

  const streak = displayStreak(stats, lusakaDayString(new Date())).count
  const earnedCount = earnedBadges ? Object.keys(earnedBadges).length : 0

  // The same stickers, order and look as Games and the Sticker Collection.
  const shelf = useMemo(() => wonFirst(GAME_BADGES, new Set(Object.keys(earnedBadges || {}))), [earnedBadges])

  const guardianVerified = useMemo(
    () => resolveLearnerAccess(userProfile).reason === 'guardian-approved',
    [userProfile],
  )

  // The Grade · Term line, from the same reading Home uses — including
  // `savedTerm`, which this page used to leave out, so a learner whose
  // stored preference was in play saw one term on Home and another here.
  const dayKey = useDayKey()
  const calendar = useMemo(() => resolveLearnerCalendar(dayKeyDate(dayKey)), [dayKey])
  const activeTerm = useMemo(
    () => resolveActiveTerm({
      ...calendarTermInputs(calendar.recent),
      savedTerm: normalizeTerm(readJson(preferredTermKey(uid))),
    }).term,
    [calendar, uid],
  )

  const subLine = [
    userProfile?.grade ? `Grade ${userProfile.grade}` : null,
    termLabelShort(calendar, activeTerm) || null,
    userProfile?.school || null,
  ].filter(Boolean).join(' · ')

  const firstName = firstNameOf(userProfile?.displayName)

  async function handleSignOut() {
    try { await logout() } catch { /* signed out anyway */ }
    navigate('/login')
  }

  return (
    <LearnerShell>
      <SeoHelmet title="My Profile" path="/profile" noIndex />
      <LearnerPageTop
        back={back}
        title="My Profile"
        action={(
          <Link className="lhx-iconbtn" to="/settings" aria-label="Settings">
            <span aria-hidden="true">⚙️</span>
          </Link>
        )}
      />

      {/* Two groups so a desktop can set the identity card beside the
          achievements instead of stacking six blocks down the middle of
          the screen. On a phone both are plain columns, in this order. */}
      <div className="lhx-prof-grid">
        <div className="lhx-prof-side">
          <div className="lhx-prof-hero">
            <div className="lhx-prof-ava">
              <ProfileAvatar
                profile={userProfile}
                fallback={<span aria-hidden="true">{(firstName || 'Z').charAt(0).toUpperCase()}</span>}
              />
            </div>
            <div className="lhx-prof-name">{userProfile?.displayName || 'Learner'}</div>
            {subLine && <div className="lhx-prof-sub">{subLine}</div>}
            {guardianVerified && <div className="lhx-prof-verify">✅ Guardian verified</div>}
          </div>

          <div className="lhx-prof-stats">
            <div className="lhx-prof-stat"><b>{level?.level ?? 1}</b><span>LEVEL</span></div>
            <div className="lhx-prof-stat"><b>🔥 {streak}</b><span>DAY STREAK</span></div>
            <Link to="/games/stickers" className="lhx-prof-stat is-link" aria-label={`${earnedCount} ${earnedCount === 1 ? 'sticker' : 'stickers'}: open your Sticker Collection`}>
              <b>{earnedCount}</b><span>STICKERS ›</span>
            </Link>
          </div>

          <div className="lhx-prof-xp">
            <div className="lhx-prof-xp-top">
              <span>Level {level?.level ?? 1} · {level?.title || 'Beginner'}</span>
              <span>
                {level?.nextLevel
                  ? `${level.totalXp} / ${level.nextLevel.threshold} XP`
                  : `${level?.totalXp ?? 0} XP`}
              </span>
            </div>
            <div className="lhx-prof-xp-bar" role="progressbar" aria-valuenow={level?.progress ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level">
              <i style={{ width: `${level?.progress ?? 0}%` }} />
            </div>
            {level?.nextLevel && (
              <div className="lhx-prof-xp-left">
                {level.xpRemaining} XP to Level {level.nextLevel.level} 🚀
              </div>
            )}
          </div>
        </div>
        <div className="lhx-prof-main">
          <section aria-label="My stickers">
            <div className="lhx-section-head">
              <h2 className="lhx-section-title">My stickers</h2>
            </div>
            <div className="lhx-badge-shelf">
              {shelf.map((b) => {
                const earned = Boolean(earnedBadges?.[b.id])
                return (
                  <Link
                    key={b.id}
                    to="/games/stickers"
                    className="lhx-badge-chip"
                    aria-label={`${b.name}, ${earned ? 'won' : 'not won yet'}: open your Sticker Collection`}
                  >
                    <StickerArt badge={b} earned={earned} />
                    <div className="lhx-badge-name">{b.name}</div>
                  </Link>
                )
              })}
            </div>
          </section>

          <section aria-label="This week">
            <div className="lhx-section-head">
              <h2 className="lhx-section-title">This week</h2>
            </div>
            <div className="lhx-prof-stats">
              <div className="lhx-prof-stat"><b>{week.quizzes}</b><span>QUIZZES</span></div>
              <div className="lhx-prof-stat"><b>{week.games}</b><span>GAMES</span></div>
              <div className="lhx-prof-stat"><b>{week.topics}</b><span>TOPICS</span></div>
            </div>
          </section>

          <div className="lhx-prof-links lhx-btn-stack">
            {/* My Progress is reached from Profile, as the mockup puts it. */}
            <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => navigate('/progress')}>
              📈&nbsp; My progress
            </button>
            <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => navigate('/settings')}>
              ⚙️&nbsp; Settings
            </button>
            <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={handleSignOut}>
              ↩︎&nbsp; Sign out
            </button>
          </div>
        </div>
      </div>
    </LearnerShell>
  )
}
