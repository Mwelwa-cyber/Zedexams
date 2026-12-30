/**
 * FinishCard: the one "you finished" block for a quiz, the daily quiz, a past
 * paper, a note or a game.
 *
 * In this order: a character and the score, a line that uses the child's name,
 * one warm line, up to three small facts on one quiet line, then ONE main
 * button (the next step), ONE other choice and a quiet way home. Anything
 * more is folded behind "More", closed until tapped, so nothing is lost.
 *
 * It draws only what it is given. It loads nothing, saves nothing and never
 * works out a score. A page with no score to show (a note, a practice set, a
 * result still being marked) leaves `percent` out and no ring is drawn.
 *
 *   <FinishCard
 *     name="Chanda" percent={80} result="8 of 10 right"
 *     facts={['+20 XP', 'Day 6']}
 *     next={{ label: 'Read the note', to: '/notes/abc' }}
 *     more={[{ label: 'Try another quiz', onClick: restart }]}
 *   />
 *
 * Props
 *   percent    0 to 100, or leave out when there is no score
 *   result     the score in words, always shown as words ("8 of 10 right")
 *   name       the child's first name, used only in the title written here
 *   title,line your own words, when the ones in finishCardCore do not fit
 *   facts      up to three short strings. Only facts the page knows are true
 *   next       { label, to } or { label, onClick }: the main button
 *   more       the same shape, up to two. The first is a white button; the
 *              second waits behind "More"
 *   tucked     anything else that belongs behind "More" and not on the first
 *              look: a share button, a footnote, a third choice
 *   home       the same shape. Left out: "Home". null: no home link
 *   face       a character of the page's own (Puff at the end of a note), or
 *              leave it out and it is Zing
 *   seed       a new number makes Zing move afresh
 *   calm       true: no falling paper, whatever the score
 *   headingLevel  1 when this is the page's own title, else 2
 *   focusTitle true when the card replaces the last question on the same page,
 *              so a screen reader and the keyboard start at the result, and
 *              the second tap of a double tap on "See my score" opens nothing
 *   children   anything extra, under the buttons
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import QuizReaction from './quizReaction/QuizReaction'
import Confetti from './Confetti'
import useTapGuard from '../hooks/useTapGuard'
import { finishCelebrates, finishLine, finishPercent, finishPose, finishTitle } from './finishCardCore'
import '../styles/learnerTheme.css'
import './finishCard.css'

const HOME = { label: 'Home', to: '/dashboard' }

function Choice({ choice, look }) {
  if (!choice?.label) return null
  const { label, to, onClick, ...rest } = choice
  const cls = `lhx-btn ${look} lhx-btn-block`
  if (to) return <Link to={to} onClick={onClick} className={cls} {...rest}>{label}</Link>
  return <button type="button" onClick={onClick} className={cls} {...rest}>{label}</button>
}

export default function FinishCard({
  percent, result, name, title, line, facts = [],
  next, more = [], home = HOME, face = null,
  seed = 0, calm = false, headingLevel = 2, focusTitle = false,
  className = '', tucked, children,
}) {
  const p = finishPercent(percent)
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  const titleRef = useRef(null)
  // If the character's picture cannot be fetched, show no hole where it was.
  const [noFace, setNoFace] = useState(false)

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus({ preventScroll: true })
  }, [focusTitle])

  // Everything on the page is new under the finger, links and the menu too, so
  // the guard is on the whole document and not only on this card's buttons.
  const ready = useTapGuard('card')
  useEffect(() => {
    if (!focusTitle) return undefined
    const dropSecondTap = (e) => {
      if (ready()) return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('click', dropSecondTap, true)
    return () => document.removeEventListener('click', dropSecondTap, true)
  }, [focusTitle, ready])

  const small = facts.filter(Boolean).slice(0, 3)
  const others = more.filter(Boolean).slice(0, 2)
  const folded = others.slice(1)
  const hasMore = folded.length > 0 || Boolean(tucked)
  return (
    <section className={`lhx-finish ${className}`.trim()}>
      {!calm && finishCelebrates(p) && <Confetti fire={1} pieces={14} />}
      <div className="lhx-finish-top">
        {!noFace && (
          <span className="lhx-finish-face" onErrorCapture={() => setNoFace(true)}>
            {face || <QuizReaction pose={finishPose(p)} act={finishCelebrates(p) ? 'six' : undefined} seed={seed} />}
          </span>
        )}
        {p !== null && (
          <span className="lhx-finish-ring">
            <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
              <circle className="lhx-finish-track" cx="50" cy="50" r="43" />
              {p > 0 && (
                <circle
                  className="lhx-finish-fill" cx="50" cy="50" r="43" pathLength="100"
                  style={{ strokeDashoffset: 100 - p }}
                />
              )}
            </svg>
            <b>{p}%</b>
          </span>
        )}
      </div>
      <Heading ref={titleRef} tabIndex={focusTitle ? -1 : undefined} className="lhx-finish-title">
        {title || finishTitle(p, name)}
      </Heading>
      {result && <p className="lhx-finish-result">{result}</p>}
      <p className="lhx-finish-line">{line || finishLine(p)}</p>
      {small.length > 0 && (
        <ul className="lhx-finish-facts">
          {small.map((fact, i) => <li key={i}>{fact}</li>)}
        </ul>
      )}
      <div className="lhx-btn-stack lhx-finish-go">
        <Choice choice={next} look="lhx-btn-primary" />
        <Choice choice={others[0]} look="lhx-btn-second" />
        {(home?.label || hasMore) && (
          <div className="lhx-finish-quiet">
            {hasMore && (
              <details className="lhx-finish-more">
                <summary className="lhx-finish-more-sum">More</summary>
                <div className="lhx-btn-stack lhx-finish-more-in">
                  {folded.map((m, i) => <Choice key={i} choice={m} look="lhx-btn-second" />)}
                  {tucked}
                </div>
              </details>
            )}
            <Choice choice={home} look="lhx-btn-quiet" />
          </div>
        )}
      </div>
      {children}
    </section>
  )
}
