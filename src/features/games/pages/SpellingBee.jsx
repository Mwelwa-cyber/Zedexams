/**
 * Spelling Bee challenge — every screen but the round itself.
 *
 *   /games/bee        choose who to challenge, plus the learner's own
 *                     invitations, open challenges and results
 *   /games/bee/:id    one challenge: "Challenge sent!", the invitation,
 *                     waiting for the other player, the result, or closed
 *
 * The round is SpellingBeePlay (/games/bee/:id/play), mounted bare like the
 * other play screens.
 *
 * Built from the games mockup's 16 "Spelling Bee" boards (owner, 19 Dec
 * 2026: "You can build it the way it is"). Turn based, same 10 words for
 * both, scores hidden until both have played, closes after 2 days, race
 * names only, no messages. All of that is decided on the server
 * (functions/spellingBee/); this page shows the views it sends back and
 * never reads Firestore itself.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import '../spellingBee.css'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import { shareLink } from '../../../shared/utils/shareLink'
import { siteOrigin } from '../../../utils/runtime'
import BackToGames from '../components/BackToGames'
import SignInButton from '../components/SignInButton'
import {
  declineBeeChallenge, findBeeFriend, loadBeeChallenge, loadBeeHome, sendBeeChallenge,
} from '../services/spellingBeeService'
import {
  finishedLine, formatBeeTime, groupChallenges, initials, reasonText, resultHeadline, screenFor, tidyCode,
} from '../lib/spellingBeeCore'

const SAFETY_LINE = 'Only race names are shown, like Swift Kudu. No real names, no photos and no messages.'

function Avatar({ name, tone = 'indigo' }) {
  return <span className={`bee-av bee-av-${tone}`} aria-hidden="true">{initials(name)}</span>
}

/**
 * The learner's own code, and a button that sends it. The message holds the
 * code and where to type it, and never who is sending it.
 */
function MyCode({ code }) {
  const [note, setNote] = useState('')
  async function sendCode() {
    const how = await shareLink({
      title: 'Spelling Bee code',
      text: `Let's play Spelling Bee on ZedExams. My code is ${code}. Type it on this page:`,
      url: `${siteOrigin()}/games/bee`,
    })
    setNote(how === 'copied' ? 'Copied. Paste it in a message to your friend.' : how === 'failed' ? 'Could not open sharing. Write the code down for your friend.' : '')
  }
  return (
    <>
      <p className="bee-mycode">Your own code is <b>{code}</b>. Share it with friends at school.</p>
      <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={sendCode}>Send my code</button>
      {note && <p className="bee-mycode" role="status">{note}</p>}
    </>
  )
}

function Shell({ back, children }) {
  return (
    // Rendered INSIDE the learner shell (LearnerLayout already draws the
    // `.lhx` root and the `.lhx-page` column). A second `.lhx` here added
    // the sidebar's width as padding a second time, which pushed the page
    // off to the right on a computer.
    <div className="bee-page">
      <SeoHelmet title="Spelling Bee" path="/games/bee" noIndex />
      <LearnerPageTop back={back} title="Spelling Bee" sub="You and another learner spell the same 10 words." />
      {children}
    </div>
  )
}

function Problem({ text }) {
  return (
    <div className="bee-card bee-centre" role="alert">
      <p className="bee-sub">{text}</p>
      <BackToGames className="lhx-btn lhx-btn-second lhx-btn-block" />
    </div>
  )
}

function Steps({ items }) {
  return (
    <div className="bee-card">
      <div className="bee-label">How it works</div>
      <ol className="bee-steps">
        {items.map((text, i) => (
          <li key={i}><span className="bee-step-n" aria-hidden="true">{i + 1}</span><span>{text}</span></li>
        ))}
      </ol>
    </div>
  )
}

/* ── /games/bee ─────────────────────────────────────────────────────── */

function ChallengeRow({ view, line, action }) {
  return (
    <Link to={`/games/bee/${view.id}`} className="bee-row">
      <Avatar name={view.theirName} />
      <span className="bee-row-body">
        <b>{view.theirName}</b>
        <span>{line}</span>
      </span>
      <span className="bee-row-go">{action}</span>
    </Link>
  )
}

function BeeHub() {
  const navigate = useNavigate()
  const [home, setHome] = useState(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState('friend')
  const [code, setCode] = useState('')
  const [friend, setFriend] = useState(null) // {found, name, grade, reason}
  const [looking, setLooking] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')

  useEffect(() => {
    let live = true
    loadBeeHome()
      .then((data) => { if (live) setHome(data) })
      .catch((err) => { if (live) setError(reasonText(err.reason)) })
    return () => { live = false }
  }, [])

  // Look the friend up as soon as 5 characters are in the box.
  useEffect(() => {
    setFriend(null)
    setSendError('')
    setLooking(false) // an edited code drops the search it was waiting on
    if (code.length !== 5) return undefined
    let live = true
    setLooking(true)
    findBeeFriend(code)
      .then((res) => { if (live) setFriend(res) })
      .catch((err) => { if (live) setFriend({ found: false, reason: err.reason }) })
      .finally(() => { if (live) setLooking(false) })
    return () => { live = false }
  }, [code])

  const lists = useMemo(() => groupChallenges(home?.challenges || []), [home])

  const send = async () => {
    if (sending) return
    setSending(true)
    setSendError('')
    try {
      const res = await sendBeeChallenge(mode === 'friend' ? { mode: 'friend', code } : { mode: 'any' })
      navigate(`/games/bee/${res.challenge.id}?sent=1`)
    } catch (err) {
      setSendError(reasonText(err.reason))
      setSending(false)
    }
  }

  if (error) return <Problem text={error} />
  if (!home) return <LearnerLoading shape="cards" label="Getting Spelling Bee ready…" />
  if (!home.allowed) return <Problem text={reasonText(home.reason)} />

  const canSend = !sending && (mode === 'any' || (friend?.found && code.length === 5))

  return (
    <>
      <p className="bee-sub">Each of you plays in your own time. The one who spells more words right wins.</p>

      {lists.invites.length > 0 && (
        <section className="bee-section" aria-label="New challenges">
          <div className="bee-label">New challenges</div>
          {lists.invites.map((v) => (
            <ChallengeRow key={v.id} view={v} line={`Play by ${formatBeeTime(v.expiresAtMs)}`} action="Open" />
          ))}
        </section>
      )}
      {lists.myTurn.length > 0 && (
        <section className="bee-section" aria-label="Your turn">
          <div className="bee-label">Your turn</div>
          {lists.myTurn.map((v) => (
            <ChallengeRow key={v.id} view={v} line={`You sent this. Play by ${formatBeeTime(v.expiresAtMs)}`} action="Play" />
          ))}
        </section>
      )}
      {lists.waiting.length > 0 && (
        <section className="bee-section" aria-label="Waiting">
          <div className="bee-label">Waiting for the other player</div>
          {lists.waiting.map((v) => (
            <ChallengeRow key={v.id} view={v} line={`You spelled ${v.myCorrect} of ${v.wordCount} right`} action="See" />
          ))}
        </section>
      )}

      <section className="bee-card" aria-labelledby="bee-who">
        <h2 id="bee-who" className="bee-h2">Who do you want to challenge?</h2>
        <div className="bee-options" role="radiogroup" aria-labelledby="bee-who">
          <button type="button" role="radio" aria-checked={mode === 'friend'} className={`bee-option${mode === 'friend' ? ' is-on' : ''}`} onClick={() => setMode('friend')}>
            <b>A friend, with their code</b>
            <span>Ask your friend for the code on their Spelling Bee page.</span>
          </button>
          <button type="button" role="radio" aria-checked={mode === 'any'} className={`bee-option${mode === 'any' ? ' is-on' : ''}`} onClick={() => setMode('any')}>
            <b>Any Grade {home.grade} learner</b>
            <span>We pick a learner in your grade who wants a challenge.</span>
          </button>
        </div>

        {mode === 'friend' && (
          <div className="bee-code">
            <label htmlFor="bee-code-input" className="bee-label">Your friend’s code</label>
            <input
              id="bee-code-input"
              className="bee-code-input"
              value={code}
              onChange={(e) => setCode(tidyCode(e.target.value))}
              placeholder="5 letters and numbers"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              inputMode="text"
              maxLength={7}
            />
            {looking && <div className="bee-sub" role="status">Looking…</div>}
            {friend?.found && (
              <div className="bee-found" role="status">
                <Avatar name={friend.name} />
                <span><span className="bee-found-ok">Code found</span><b>{friend.name}</b><span>Grade {friend.grade}</span></span>
              </div>
            )}
            {friend && !friend.found && <div className="bee-error" role="alert">{reasonText(friend.reason)}</div>}
          </div>
        )}

        <p className="bee-note">{SAFETY_LINE}</p>
        {sendError && <div className="bee-error" role="alert">{sendError}</div>}
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" disabled={!canSend} onClick={send}>
          {sending ? 'Sending…' : 'Send the challenge'}
        </button>
        <MyCode code={home.myCode} />
      </section>

      {lists.finished.length > 0 && (
        <section className="bee-section" aria-label="Finished challenges">
          <div className="bee-label">Finished</div>
          {lists.finished.slice(0, 8).map((v) => (
            <ChallengeRow key={v.id} view={v} line={finishedLine(v)} action="See" />
          ))}
        </section>
      )}
      <Link to="/games/leaderboard" className="lhx-btn lhx-btn-quiet lhx-btn-block">See the games leaderboard</Link>
    </>
  )
}

/* ── /games/bee/:id ─────────────────────────────────────────────────── */

function SentOrMyTurn({ view, justSent }) {
  const navigate = useNavigate()
  return (
    <>
      <div className="bee-card bee-centre">
        <span className="bee-icon bee-icon-big" aria-hidden="true">🐝</span>
        <h2 className="bee-title">{justSent ? 'Challenge sent!' : 'Your turn'}</h2>
        {justSent && <p className="bee-sub">{view.theirName} will see it the next time they open ZedExams.</p>}
        <div className="bee-vs-one">
          <Avatar name={view.theirName} tone="coral" />
          <span><span className="bee-sub">You challenged</span><b>{view.theirName}</b><span className="bee-sub">{view.wordCount} words</span></span>
        </div>
        <p className="bee-sub">You both have until <b>{formatBeeTime(view.expiresAtMs)}</b> to play.</p>
      </div>
      <Steps items={[
        `You spell ${view.wordCount} words. Each word is said aloud.`,
        `${view.theirName} spells the same ${view.wordCount} words later.`,
        'Scores stay hidden until you have both played.',
      ]} />
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => navigate(`/games/bee/${view.id}/play`)}>
        Play my round now
      </button>
      <Link to="/games/bee" className="lhx-btn lhx-btn-second lhx-btn-block">Play later</Link>
    </>
  )
}

function Invitation({ view, onChange }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const notNow = async () => {
    if (busy) return
    setBusy(true)
    try {
      onChange((await declineBeeChallenge(view.id)).challenge)
      navigate('/games/bee')
    } catch (err) {
      setError(reasonText(err.reason))
      setBusy(false)
    }
  }
  return (
    <>
      <div className="bee-card bee-centre">
        <div className="bee-label">New challenge</div>
        <Avatar name={view.theirName} tone="coral" />
        <h2 className="bee-title">{view.theirName} has challenged you to a Spelling Bee</h2>
        <div className="bee-chips bee-chips-centre"><span>Spelling</span><span>Grade {view.grade}</span><span>{view.wordCount} words</span></div>
        <p className="bee-sub">Play by <b>{formatBeeTime(view.expiresAtMs)}</b>. After that the challenge closes.</p>
      </div>
      <Steps items={[
        `${view.theirName} spells ${view.wordCount} words.`,
        `You spell the same ${view.wordCount} words. Each word is said aloud.`,
        'Scores stay hidden until you have both played.',
      ]} />
      <p className="bee-note">{SAFETY_LINE.replace('Swift Kudu', view.theirName)}</p>
      {error && <div className="bee-error" role="alert">{error}</div>}
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => navigate(`/games/bee/${view.id}/play`)}>
        Accept and play
      </button>
      <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={notNow} disabled={busy}>Not now</button>
      <p className="bee-note bee-centre-text">Saying no is fine. A parent or guardian can switch challenges off in Settings.</p>
    </>
  )
}

function MissedWords({ view }) {
  const navigate = useNavigate()
  const missed = (view.myWords || []).filter((w) => !w.right)
  if (!missed.length) return null
  return (
    <div className="bee-card">
      <div className="bee-label">Words to practise</div>
      <div className="bee-wordchips">{missed.map((w) => <span key={w.word}>{w.word}</span>)}</div>
      <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => navigate(`/games/bee/${view.id}/play?practise=1`)}>
        Practise the {missed.length === 1 ? 'word' : `${missed.length} words`} I missed
      </button>
    </div>
  )
}

function Waiting({ view }) {
  return (
    <>
      <div className="bee-card bee-centre">
        <h2 className="bee-title">Your round is done</h2>
        <p className="bee-sub">You spelled {view.myCorrect} of {view.wordCount} words right.</p>
        <div className="bee-vs">
          <div><Avatar name={view.myName} /><span className="bee-sub">You</span><b>{view.myName}</b><span className="bee-score">{view.myCorrect}<small> / {view.wordCount}</small></span></div>
          <div><Avatar name={view.theirName} tone="coral" /><span className="bee-sub">Waiting for</span><b>{view.theirName}</b><span className="bee-sub">Not played yet</span></div>
        </div>
        <p className="bee-sub">{view.theirName} has until <b>{formatBeeTime(view.expiresAtMs)}</b>. We will tell you when the result is in.</p>
      </div>
      <MissedWords view={view} />
      <BackToGames className="lhx-btn lhx-btn-second lhx-btn-block" />
    </>
  )
}

function Result({ view }) {
  const navigate = useNavigate()
  const r = view.result
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const iWon = r.outcome === 'won'
  const theyWon = r.outcome === 'lost'
  return (
    <>
      <div className="bee-card bee-centre">
        <h2 className="bee-title">{resultHeadline(r)}</h2>
        <p className="bee-sub">{r.myCorrect} words to {r.theirCorrect}. Same {view.wordCount} words for both of you.</p>
        <div className="bee-vs">
          <div className={iWon ? 'is-win' : ''}>
            <Avatar name={view.myName} /><span className="bee-sub">You</span><b>{view.myName}</b>
            <span className="bee-score">{r.myCorrect}<small> / {view.wordCount}</small></span>
            {iWon && <span className="bee-tag">Winner</span>}
          </div>
          <div className={theyWon ? 'is-win' : ''}>
            <Avatar name={view.theirName} tone="coral" /><span className="bee-sub">{view.sentByMe ? 'Your friend' : 'Challenger'}</span><b>{view.theirName}</b>
            <span className="bee-score">{r.theirCorrect}<small> / {view.wordCount}</small></span>
            {theyWon ? <span className="bee-tag">Winner</span> : <span className="bee-sub">Well played</span>}
          </div>
        </div>
        <div className="bee-points"><b>+{r.points} points</b><span>Added to this week’s games leaderboard</span></div>
      </div>
      {/* Your own words only. The other player's marks and spellings are
          theirs, so the result shows their score and nothing word by word. */}
      <div className="bee-card">
        <div className="bee-label">Your words</div>
        <table className="bee-table">
          <thead><tr><th scope="col">Word</th><th scope="col">You</th></tr></thead>
          <tbody>
            {r.perWord.map((w, i) => (
              <tr key={w.word}>
                <td>{i + 1}. {w.word}</td>
                <td className={w.me ? 'bee-yes' : 'bee-no'}>{w.me ? '✓' : '✗'}<span className="sr-only">{w.me ? ' right' : ' missed'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <MissedWords view={view} />
      {error && <div className="bee-error" role="alert">{error}</div>}
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" disabled={sending} onClick={async () => {
        setSending(true)
        setError('')
        try {
          const res = await sendBeeChallenge({ mode: 'rematch', id: view.id })
          navigate(`/games/bee/${res.challenge.id}?sent=1`)
        } catch (err) {
          setError(reasonText(err.reason))
          setSending(false)
        }
      }}>
        {sending ? 'Sending…' : `Challenge ${view.theirName} again`}
      </button>
      <div className="bee-two">
        <Link to="/games/bee" className="lhx-btn lhx-btn-second lhx-btn-block">New challenge</Link>
        <BackToGames className="lhx-btn lhx-btn-second lhx-btn-block" />
      </div>
      <Link to="/games/leaderboard" className="lhx-btn lhx-btn-quiet lhx-btn-block">See the leaderboard</Link>
    </>
  )
}

function Closed({ view }) {
  return (
    <>
      <div className="bee-card bee-centre">
        <h2 className="bee-title">This challenge has closed</h2>
        {view.iPlayed ? (
          <>
            <p className="bee-sub">{view.theirName} did not play this one. You spelled {view.myCorrect} of {view.wordCount} words right.</p>
            <p className="bee-sub">You kept your 10 points for taking part.</p>
          </>
        ) : (
          <p className="bee-sub">Each challenge is open for 2 days.</p>
        )}
      </div>
      <MissedWords view={view} />
      <Link to="/games/bee" className="lhx-btn lhx-btn-primary lhx-btn-block">Spelling Bee</Link>
      <BackToGames className="lhx-btn lhx-btn-second lhx-btn-block" />
    </>
  )
}

function BeeChallenge({ id }) {
  const [params] = useSearchParams()
  const [view, setView] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    let live = true
    loadBeeChallenge(id)
      .then((res) => { if (live) setView(res.challenge) })
      .catch((err) => { if (live) setError(err.reason === 'not_found' ? 'We could not find this challenge.' : reasonText(err.reason)) })
    return () => { live = false }
  }, [id])
  useEffect(() => load(), [load])

  if (error) return <Problem text={error} />
  if (!view) return <LearnerLoading shape="cards" label="Getting your challenge ready…" />
  const screen = screenFor(view)
  if (screen === 'invite') return <Invitation view={view} onChange={setView} />
  if (screen === 'myTurn') return <SentOrMyTurn view={view} justSent={params.get('sent') === '1'} />
  if (screen === 'waiting') return <Waiting view={view} />
  if (screen === 'result') return <Result view={view} />
  return <Closed view={view} />
}

function BeeHubPage({ signedIn }) {
  const back = useBackTo('/games')
  return (
    <Shell back={back}>
      {signedIn ? <BeeHub /> : (
        <div className="bee-card bee-centre">
          <p className="bee-sub">Sign in to challenge another learner to 10 words.</p>
          <SignInButton />
        </div>
      )}
    </Shell>
  )
}

function BeeChallengePage({ id }) {
  const back = useBackTo('/games/bee')
  return <Shell back={back}><BeeChallenge id={id} /></Shell>
}

export default function SpellingBee() {
  const { currentUser } = useAuth()
  const { challengeId } = useParams()
  if (currentUser && challengeId) return <BeeChallengePage id={challengeId} />
  return <BeeHubPage signedIn={Boolean(currentUser)} />
}
