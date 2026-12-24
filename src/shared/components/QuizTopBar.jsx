/**
 * QuizTopBar: the top of a running quiz. The way out at the top left, which
 * question this is, small tools on the right, and how far along under them.
 *
 *   <QuizTopBar current={3} total={10} onLeave={askToLeave}>
 *     <SoundToggle … />
 *   </QuizTopBar>
 *
 * `onLeave` is the page's own: it asks first when something would be lost.
 * `track` replaces the plain bar (the daily quiz shows right and wrong there).
 * `label` replaces "Question 3 of 10" where a page holds several questions.
 * The count is the page's heading and takes the focus on each new question, so
 * a screen reader starts at the question and not at the top of the page.
 */
import { useEffect, useRef } from 'react'
import '../styles/quizTopBar.css'

export function LeaveButton({ onClick, label = 'Leave this quiz', className = '' }) {
  return (
    <button type="button" className={`lhx-qbar-leave ${className}`.trim()} aria-label={label} title={label} onClick={onClick}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  )
}

export default function QuizTopBar({ current, total, label, onLeave, track, children }) {
  const countRef = useRef(null)
  useEffect(() => { countRef.current?.focus?.({ preventScroll: true }) }, [current])
  const done = total > 0 ? Math.round(((current - 1) / total) * 100) : 0
  return (
    <header className="lhx-qbar">
      <div className="lhx-qbar-row">
        <LeaveButton onClick={onLeave} />
        <h1 ref={countRef} tabIndex={-1} className="lhx-qbar-count">{label || `Question ${current} of ${total}`}</h1>
        <div className="lhx-qbar-tools">{children}</div>
      </div>
      {track || <div className="lhx-qbar-track" aria-hidden="true"><i style={{ width: `${done}%` }} /></div>}
    </header>
  )
}
