/**
 * DuelLive — the REAL learner-vs-learner race (PROMPT 9 slice B), on the
 * server model merged in #2465: queue by writing your own duelQueue doc,
 * learn the match from the server's stamp, race the shared question set,
 * submit raw answers to the grading callable.
 *
 * Prototype flow: searching → VS → race → result. Two honesty rules:
 * - There is NO live opponent progress bar. The match doc carries only
 *   settled scores, so the race shows YOUR progress and the result
 *   waits for the opponent's real score — a bar animating a pretend
 *   opponent is exactly what the robot duel exists to avoid faking.
 * - The score on the result screen is the SERVER's grading, read back
 *   from the match doc — never the local echo.
 *
 * Compliance: both racers appear ONLY as a race nickname ("Swift Kudu",
 * chosen by the server from the uid) and its initial — never a real name,
 * photo or school — and there is no way to message them from here (or
 * anywhere).
 *
 * Live races are open to every learner (owner decision, 2026-12-13). Before
 * their first race a learner sees a one-time agreement saying what a race
 * is; until they agree they are not queued, and the server's matchmaking
 * refuses to pair anyone who has not (duelCore.mayRaceLive).
 */
import { useEffect, useRef, useState } from 'react'
import { serverTimestamp } from 'firebase/firestore'
import { useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { useLeaveSheet } from '../components/LeaveSheet'
import { beeOpenForGrade } from '../lib/spellingBeeCore'
import { duelAllowed, liveRaceAgreed, LIVE_RACE_AGREEMENT_VERSION } from '../lib/duelAccess'
import { correctIndexFor } from '../lib/timedQuizCore'
import { joinQueue, watchMatch, submitAnswers } from '../services/duelService'
import { LONG_WAIT_MS, QUEUE_RENEW_MS, searchScreenLine } from '../lib/duelLobbyCore'
import { useDuelLobby } from '../hooks/useDuelLobby'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { MATCH_TTL_MS, handInRefusal } from '../lib/duelHandIn'
import SeoHelmet from '../../../shared/components/SeoHelmet'

export default function DuelLive() {
  const navigate = useNavigate()
  const goUp = useGoUp('/games')
  const { currentUser, userProfile, updateProfileFields } = useAuth()
  const uid = currentUser?.uid || null
  const grade = Number(userProfile?.grade) || null
  const challengesAllowed = duelAllowed(currentUser, userProfile)
  // The one-time agreement. Nobody is queued until it is given — the server
  // would never pair them anyway, so queueing first would only mean a wait
  // that never ends.
  const agreed = liveRaceAgreed(userProfile)
  const [agreeing, setAgreeing] = useState(false)
  const [agreeError, setAgreeError] = useState('')
  // Counts only — read while searching so a learner can see whether anyone
  // else in the grade is around (the queue itself is never listed).
  const lobby = useDuelLobby(grade, { enabled: !!uid && challengesAllowed && agreed })

  const [screen, setScreen] = useState('search') // search | vs | race | handin | waiting | result | error
  const [match, setMatch] = useState(null)
  const [count, setCount] = useState(3)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState(null)
  const [error, setError] = useState('')
  const answersRef = useRef([])
  const cancelRef = useRef(() => {})
  const matchUnsubRef = useRef(() => {})
  // Handing in, kept apart from `error`: the answers are still here, so
  // trying again sends them instead of throwing the race away.
  const [handInFailed, setHandInFailed] = useState(false)
  const [handingIn, setHandingIn] = useState(false)
  const [myGrade, setMyGrade] = useState(null) // the server's score, from the hand-in reply
  // The match's own time limit, counted on this device from when the match
  // arrived. After it the server takes no more answers, so an opponent who
  // has not finished by then never will.
  const [timeUp, setTimeUp] = useState(false)

  // A learner who keeps waiting renews their queue entry every
  // QUEUE_RENEW_MS. The matcher ignores entries older than its 2-minute TTL,
  // so without this a learner who waited longer could never be matched, and
  // the "someone wants to race" pop-up stopped advertising them.
  const [searchRound, setSearchRound] = useState(0)
  useEffect(() => {
    if (screen !== 'search') return undefined
    const t = setInterval(() => setSearchRound((r) => r + 1), QUEUE_RENEW_MS)
    return () => clearInterval(t)
  }, [screen])

  // After a while with nobody, offer something else to play. The search goes
  // on until the learner picks.
  const [longWait, setLongWait] = useState(false)
  useEffect(() => {
    setLongWait(false)
    if (screen !== 'search' || !agreed) return undefined
    const t = setTimeout(() => setLongWait(true), LONG_WAIT_MS)
    return () => clearTimeout(t)
  }, [screen, agreed])

  // Queue on mount; the cancel function doubles as leave-queue on unmount
  // so a closed page never strands a ghost entry. Each renewal (searchRound)
  // leaves and re-joins, which also asks the matcher again.
  useEffect(() => {
    if (!challengesAllowed || !uid || !grade || !agreed) return undefined
    if (screen !== 'search') return undefined
    const cancel = joinQueue({
      grade,
      onMatched: (matchId) => {
        matchUnsubRef.current()
        matchUnsubRef.current = watchMatch(matchId, (m) => {
          if (!m) return
          setMatch(m)
          setScreen((s) => (s === 'search' ? 'vs' : s))
          // The opponent's settled score arrives through this same watch.
          if (m.state === 'done') setScreen('result')
        }, () => setError('We lost the match connection.'))
      },
      onError: () => { setError('We couldn’t join the queue.'); setScreen('error') },
    })
    cancelRef.current = cancel
    return cancel
  }, [challengesAllowed, uid, grade, agreed, screen, searchRound])

  useEffect(() => () => matchUnsubRef.current(), [])

  const matchId = match?.id || null
  useEffect(() => {
    if (!matchId) return undefined
    const t = setTimeout(() => setTimeUp(true), MATCH_TTL_MS)
    return () => clearTimeout(t)
  }, [matchId])

  // VS countdown → race.
  useEffect(() => {
    if (screen !== 'vs') return undefined
    if (count < 0) return undefined
    const t = setTimeout(() => {
      if (count === 0) { primeSounds(); setScreen('race') } else setCount((c) => c - 1)
    }, count === 0 ? 500 : 900)
    return () => clearTimeout(t)
  }, [screen, count])

  const questions = match?.questions || []
  const question = questions[index]
  const opponentUid = (match?.players || []).find((p) => p !== uid) || null
  const opponentName = (match?.names && opponentUid && match.names[opponentUid]) || 'Your opponent'
  const myRaceName = (match?.names && uid && match.names[uid]) || null

  const agree = async () => {
    if (agreeing) return
    setAgreeing(true)
    setAgreeError('')
    try {
      await updateProfileFields({
        liveRaceAgreement: { version: LIVE_RACE_AGREEMENT_VERSION, agreedAt: serverTimestamp() },
      })
    } catch {
      setAgreeError('We couldn’t save that — check your connection and try again.')
    } finally {
      setAgreeing(false)
    }
  }

  // The server grades; we only ever send raw indexes. The opponent's finish can
  // arrive (and show the result) before this reply does, so the reply never
  // moves a learner off a screen the race has already moved on from.
  const handIn = async () => {
    if (handingIn || !matchId) return
    const move = (to) => setScreen((s) => (s === 'race' || s === 'handin' ? to : s))
    setHandingIn(true)
    setHandInFailed(false)
    try {
      const res = await submitAnswers(matchId, answersRef.current)
      if (Number.isFinite(res?.score)) setMyGrade(res.score)
      if (res?.done) playWin()
      move(res?.done ? 'result' : 'waiting')
    } catch (err) {
      const refused = handInRefusal(err)
      if (refused === 'already_submitted') {
        move('waiting') // an earlier try got through; the watch brings the result
      } else if (refused === 'match_done') {
        move('result')
      } else if (refused === 'match_expired') {
        setError('Time ran out for this race, so your answers couldn’t be counted.')
        move('error')
      } else {
        setHandInFailed(true)
        move('handin')
      }
    } finally {
      setHandingIn(false)
    }
  }

  const pick = async (optionIndex) => {
    if (picked !== null || !question) return
    setPicked(optionIndex)
    const isCorrect = optionIndex === correctIndexFor(question)
    if (isCorrect) playCorrect(); else playWrong()
    answersRef.current[index] = optionIndex
    setTimeout(() => {
      if (index + 1 < questions.length) {
        setIndex((i) => i + 1)
        setPicked(null)
        return
      }
      handIn()
    }, 650)
  }

  const rematch = () => {
    matchUnsubRef.current()
    setMatch(null); setIndex(0); setPicked(null); setCount(3)
    setMyGrade(null); setTimeUp(false); setHandInFailed(false); setError('')
    answersRef.current = []
    setScreen('search')
  }

  const exit = () => { cancelRef.current(); matchUnsubRef.current(); goUp() }
  // Something else to play. It takes this page's place, so leaving that game
  // goes to Games and not back into the queue.
  const playInstead = (to) => { cancelRef.current(); matchUnsubRef.current(); navigate(to, { replace: true }) }
  // A live race always asks: another learner is on the other side of it.
  const { requestLeave, sheet: leaveSheet } = useLeaveSheet({
    ask: screen === 'race',
    onLeave: exit,
    title: 'Leave this race?',
    text: 'You can’t come back to it.',
    stayLabel: 'Keep racing',
    leaveLabel: 'Leave the race',
  })

  if (!challengesAllowed || !uid) {
    return (
      <div className="lhx lhx-bare"><div className="lhx-page"><div className="lhx-vs-wrap">
        <SeoHelmet title="Live Challenge" path="/games/duel/live" noIndex />
        <div className="lhx-vs-sub">
          {uid
            ? 'Challenges are switched off for this account. A parent or guardian controls this in the Guardian Zone.'
            : 'Sign in to race another learner.'}
        </div>
        <button type="button" className="lhx-btn lhx-btn-primary" onClick={goUp}>Back to games</button>
      </div></div></div>
    )
  }

  if (!agreed && !userProfile) {
    // Profile still loading — don't flash the agreement at someone who has
    // already given it.
    return (
      <div className="lhx lhx-bare"><div className="lhx-page"><div className="lhx-vs-wrap">
        <SeoHelmet title="Live Challenge" path="/games/duel/live" noIndex />
        <div className="lhx-skel" style={{ height: 10, borderRadius: 99, margin: '18px 0' }} />
      </div></div></div>
    )
  }

  if (!agreed) {
    return (
      <div className="lhx lhx-bare"><div className="lhx-page"><div className="lhx-vs-wrap">
        <SeoHelmet title="Live Challenge" path="/games/duel/live" noIndex />
        <div className="lhx-vs-kicker">LIVE CHALLENGE{grade ? ` · GRADE ${grade}` : ''}</div>
        <h1 className="lhx-vs-name" style={{ fontSize: 19 }}>Before your first live race</h1>
        <ul className="lhx-vs-sub" style={{ textAlign: 'left', margin: '12px auto', maxWidth: 340, paddingLeft: 20, lineHeight: 1.5 }}>
          <li>You race another learner in your grade on the same 5 questions.</li>
          <li>They see a race nickname for you, like “Swift Kudu”. Never your name, photo or school.</li>
          <li>There is no chat and no voice. You can’t message each other.</li>
          <li>A parent or guardian can switch live races off in the Guardian Zone.</li>
        </ul>
        {agreeError && <div className="lhx-vs-sub" role="alert">{agreeError}</div>}
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={agree} disabled={agreeing}>
          {agreeing ? 'Saving…' : 'I agree, let’s race'}
        </button>
        <div style={{ height: 10 }} />
        <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={goUp}>
          Not now
        </button>
      </div></div></div>
    )
  }

  const myScore = match?.scores?.[uid] ?? myGrade
  const theirScore = opponentUid != null ? match?.scores?.[opponentUid] : undefined
  const verdict = match?.state === 'done'
    ? (match.draw ? 'tie' : match.winner === uid ? 'win' : 'lose')
    : null

  return (
    <div className="lhx lhx-bare">
      <SeoHelmet title="Live Challenge" path="/games/duel/live" noIndex />
      <div className="lhx-page">
        {screen === 'search' && (
          <div className="lhx-vs-wrap">
            <div className="lhx-vs-kicker">LIVE CHALLENGE{grade ? ` · GRADE ${grade}` : ''}</div>
            <div className="lhx-vs-name" style={{ fontSize: 17 }}>Finding an opponent…</div>
            <div className="lhx-vs-sub">Matching you with another Grade {grade} learner. Same questions, fastest correct answers win.</div>
            {searchScreenLine(lobby, grade) && (
              <div className="lhx-vs-sub lhx-vs-online" role="status">
                {searchScreenLine(lobby, grade)}
              </div>
            )}
            <div className="lhx-skel" style={{ height: 10, borderRadius: 99, margin: '18px 0' }} />
            {longWait && (
              <div role="status">
                <div className="lhx-vs-sub">No one is free to race yet. We are still looking. You can wait, or play something else.</div>
                <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" style={{ marginTop: 14 }} onClick={() => playInstead('/games/duel')}>
                  Race Zed instead
                </button>
                {beeOpenForGrade(grade) && (
                  <button type="button" className="lhx-btn lhx-btn-soft lhx-btn-block" style={{ marginTop: 10 }} onClick={() => playInstead('/games/bee')}>
                    Challenge a friend to Spelling Bee
                  </button>
                )}
                <div style={{ height: 10 }} />
              </div>
            )}
            <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={exit}>
              Cancel
            </button>
          </div>
        )}

        {screen === 'vs' && match && (
          <div className="lhx-vs-wrap">
            <div className="lhx-vs-kicker">LIVE CHALLENGE{grade ? ` · GRADE ${grade}` : ''}</div>
            <div className="lhx-vs-avatars">
              <div>
                <div className="lhx-vs-big" style={{ background: 'linear-gradient(135deg,#ffb199,#ff6b3d)' }}>
                  {(myRaceName || 'You').trim().charAt(0).toUpperCase()}
                </div>
                <div className="lhx-vs-name">You</div>
                {myRaceName && <div className="lhx-vs-sub" style={{ marginTop: 2 }}>as {myRaceName}</div>}
              </div>
              <div className="lhx-vs-label" aria-hidden="true">VS</div>
              <div>
                <div className="lhx-vs-big" style={{ background: 'linear-gradient(135deg,#7c8bf5,#5b63dd)' }}>
                  {opponentName.charAt(0).toUpperCase()}
                </div>
                <div className="lhx-vs-name">{opponentName}</div>
              </div>
            </div>
            <div className="lhx-vs-sub">Same questions · the server keeps score</div>
            <div className="lhx-vs-count" aria-live="polite">{count > 0 ? count : 'GO!'}</div>
          </div>
        )}

        {screen === 'race' && question && (
          <>
            {leaveSheet}
            <div className="lhx-quiz-top">
              <button type="button" className="lhx-quiz-x" aria-label="Leave the race" onClick={requestLeave}>✕</button>
              <div className="lhx-quiz-bar" aria-hidden="true">
                <i style={{ width: `${((index + (picked !== null ? 1 : 0)) / questions.length) * 100}%` }} />
              </div>
            </div>
            <div className="lhx-quiz-kicker">QUESTION {index + 1} OF {questions.length} · VS {opponentName.toUpperCase()}</div>
            <div className="lhx-quiz-q">{question.question}</div>
            <div className="lhx-opts">
              {(question.options || []).map((option, i) => {
                const revealed = picked !== null
                const cls = revealed && i === correctIndexFor(question) ? 'is-correct' : revealed && i === picked ? 'is-wrong' : ''
                return (
                  <button key={`${index}-${i}`} type="button" className={`lhx-opt ${cls}`} disabled={revealed} onClick={() => pick(i)}>
                    <span className="lhx-opt-letter" aria-hidden="true">{'ABCDE'[i] || '•'}</span>
                    <span className="lhx-opt-text">{String(option)}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}

        {screen === 'waiting' && (
          <div className="lhx-vs-wrap">
            <div className="lhx-vs-kicker">LIVE CHALLENGE</div>
            <div className="lhx-vs-name" style={{ fontSize: 17 }}>You’re in! 🏁</div>
            {Number.isFinite(myScore) && (
              <div className="lhx-vs-sub" role="status">You scored <b>{myScore}</b>.</div>
            )}
            {timeUp ? (
              <>
                <div className="lhx-vs-sub" role="status">{opponentName} didn’t finish in time, so this race has no winner.</div>
                <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={rematch}>Race someone else</button>
                <div style={{ height: 10 }} />
              </>
            ) : (
              <>
                <div className="lhx-vs-sub">{opponentName} is still racing — the result appears the moment they finish.</div>
                <div className="lhx-skel" style={{ height: 10, borderRadius: 99, margin: '18px 0' }} />
              </>
            )}
            <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={exit}>
              Back to games
            </button>
          </div>
        )}

        {screen === 'result' && verdict && (
          <div className="lhx-win" style={{ minHeight: 'calc(100dvh - 40px)' }}>
            <div className="lhx-win-middle">
              <div className="lhx-win-stars" aria-hidden="true">{verdict === 'win' ? '⭐⭐⭐' : verdict === 'tie' ? '⭐⭐☆' : '⭐☆☆'}</div>
              <h2 className="lhx-win-title">
                {verdict === 'win' ? 'You won! 🏆' : verdict === 'tie' ? 'Dead heat! ⚡' : `${opponentName} takes it!`}
              </h2>
              <p className="lhx-win-sub">
                {verdict === 'win' ? 'Fastest correct answers in the grade.' : verdict === 'tie' ? 'Nothing between you — one more settles it.' : 'A rematch settles it.'}
              </p>
              <div className="lhx-win-cards">
                <div className="lhx-win-stat ws-xp">
                  <div className="lhx-win-stat-label">YOU</div>
                  <div className="lhx-win-stat-body">{Number.isFinite(myScore) ? myScore : '—'}</div>
                </div>
                <div className="lhx-win-stat ws-score">
                  <div className="lhx-win-stat-label">{opponentName.toUpperCase()}</div>
                  <div className="lhx-win-stat-body">{Number.isFinite(theirScore) ? theirScore : '—'}</div>
                </div>
              </div>
              <p className="lhx-win-note">Scores graded by the server — same questions for both of you.</p>
            </div>
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={rematch}>⚔️ REMATCH</button>
            <div style={{ height: 10 }} />
            <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={exit}>
              Back to games
            </button>
          </div>
        )}

        {screen === 'handin' && (
          <div className="lhx-vs-wrap">
            <div className="lhx-vs-name" style={{ fontSize: 17 }}>{handInFailed ? 'Not handed in yet' : 'Handing in…'}</div>
            {handInFailed && (
              <div className="lhx-vs-sub" role="alert">We couldn’t hand in your answers. They are still here — check your connection and try again.</div>
            )}
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={handIn} disabled={handingIn}>
              {handingIn ? 'Sending…' : 'Try again'}
            </button>
            <div style={{ height: 10 }} />
            <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={exit}>
              Back to games
            </button>
          </div>
        )}

        {screen === 'error' && (
          <div className="lhx-vs-wrap">
            <div className="lhx-vs-name" style={{ fontSize: 17 }}>Oops</div>
            <div className="lhx-vs-sub">{error || 'Something went wrong.'}</div>
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={rematch}>Try again</button>
            <div style={{ height: 10 }} />
            <button type="button" className="lhx-btn lhx-btn-block" style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }} onClick={exit}>
              Back to games
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
