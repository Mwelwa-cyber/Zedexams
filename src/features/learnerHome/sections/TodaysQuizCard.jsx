/**
 * TodaysQuizCard — the slim card on Home: Zing, "Today's Quiz", what it says
 * in a speech bubble, and one button. Zing waves before the quiz and cheers a
 * good score (`friend` and `say` from buildDailyCard), once each time the card
 * comes into view.
 *
 * ── This card is the reason the whole feature exists ─────────────────
 *
 * It used to read the Daily Exam — a whole 50+ question paper that a cron
 * pinned each morning — and when the picker found nothing to pin it said
 * "No quiz today — see the ones you've done" with nothing behind it. That
 * was honest about the data and useless to a child.
 *
 * Now it calls `getTodaysQuiz`, the ONE read path, which cannot return
 * nothing: the server builds the day's quiz on the spot if the cron missed,
 * and a bank too thin to fill five comes back as a labelled practice set.
 * So the card's states are Play, Practise, Review, or an honest "we couldn't
 * load it" — and every one of them goes somewhere real.
 *
 * IT IS ALWAYS RENDERED. A fixed part of the furniture that silently
 * disappears reads as a broken page, which is how this card came to be
 * missing from a real learner's home while sitting in every mockup.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getTodaysQuiz, buildDailyCard, DAILY_CARD_STATE } from '../../dailyQuiz'
import ZingFriend from '../../../shared/characters/ZingFriend'
import { capture } from '../../../utils/analytics'
import { recordLearning } from '../../../utils/learningDay'

const SLOW_AFTER_MS = 6000
const RETRY_DELAY_MS = 1500

export default function TodaysQuizCard() {
  const navigate = useNavigate()
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(true)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    // After a few seconds the card says it is still working, so a slow first
    // load of the day does not read as a frozen page.
    const slowTimer = setTimeout(() => { if (!cancelled) setSlow(true) }, SLOW_AFTER_MS)
    ;(async () => {
      try {
        let data
        try {
          data = await getTodaysQuiz()
        } catch (first) {
          // One quiet retry. The usual cause is the first call of the day
          // waiting on a server start; by the second call it is up.
          if (cancelled) return
          console.warn('today’s quiz card: first load failed, retrying', first)
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS))
          if (cancelled) return
          data = await getTodaysQuiz()
        }
        if (!cancelled) setPayload(data)
      } catch (err) {
        // Never rendered as "no quiz today" — a failed read is not evidence
        // that there is nothing to play.
        console.warn('today’s quiz card: load failed', err)
        if (!cancelled) setError(err)
      } finally {
        clearTimeout(slowTimer)
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true; clearTimeout(slowTimer) }
  }, [])

  // Today's Quiz can be finished on the home screen widget, which cannot
  // write the learner's streak. Once Home sees today's finished attempt it
  // records the day here; recordLearning pays the daily quiz once per date, so
  // a quiz finished in the app (which already recorded it) changes nothing.
  const finishedToday = Boolean(payload?.alreadyPlayed && payload?.result?.submittedAt && payload?.date)
  useEffect(() => {
    if (!finishedToday) return
    const r = payload.result
    const flag = `zx:daily-quiz-learning:${payload.date}`
    try {
      if (sessionStorage.getItem(flag)) return
      sessionStorage.setItem(flag, '1')
    } catch { /* storage blocked: record anyway, it is idempotent */ }
    recordLearning({
      kind: 'daily_quiz',
      percentage: Number(r.total) > 0 ? (Number(r.correct) / Number(r.total)) * 100 : null,
    })
  }, [finishedToday, payload])

  const card = buildDailyCard(payload, { loading, slow, error })

  const go = () => {
    if (card.state === DAILY_CARD_STATE.DONE && payload?.result?.ranked) {
      capture('daily_quiz_leaderboard_opened', { from: 'home_daily' })
      navigate('/daily/leaderboard')
      return
    }
    capture('daily_quiz_opened', { from: 'home_daily', state: card.state })
    navigate('/daily')
  }

  return (
    <button
      type="button"
      className="lhx-card lhx-daily-slim lhx-press"
      onClick={go}
      disabled={card.state === DAILY_CARD_STATE.LOADING}
    >
      <span className="lhx-ds-icon" aria-hidden="true">
        <ZingFriend act={card.friend || 'hello'} still={!card.friend} />
      </span>
      <span className="lhx-ds-body">
        <span className="lhx-ds-title">{card.title}</span>
        {card.say ? (
          <span className="lhx-ds-say">
            {card.say.lead && <><strong>{card.say.lead}</strong>{' '}</>}{card.say.rest}
          </span>
        ) : (
          <span className="lhx-ds-sub">{card.sub}</span>
        )}
      </span>
      {card.cta && (
        <span className="lhx-btn lhx-btn-sm lhx-btn-second" aria-hidden="true">{card.cta}</span>
      )}
    </button>
  )
}
