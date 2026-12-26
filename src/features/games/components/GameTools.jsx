/**
 * The two small tools the games mockup puts above a question:
 *
 *   "Report this question"  the app's own Report a mistake sheet, filed under
 *                           the game (questionReports, surface "game"), so it
 *                           lands on /admin/question-reports with the rest.
 *   "Aa"                    text size for the reading text, kept on this
 *                           device (lib/gameTextSize).
 *
 * The report button shows only to a signed-in learner and only when the
 * engine can name the question (gameId + questionKey); the Aa button always
 * shows. This file, not protoGameChrome, reads the signed-in learner, so the
 * chrome stays free of the auth context.
 */
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { ReportMistakeButton } from '../../questionReports'
import { gameQuestionPathFor } from '../../../shared/utils/questionReportCore'
import { GAME_TEXT_SIZES, setGameTextSize, useGameTextSize } from '../lib/gameTextSize'

export default function GameTools({
  gameId,
  questionKey,
  questionText = '',
  options = [],
  questionNumber,
  chosenIndex = null,
  context = '',
}) {
  const { currentUser } = useAuth()
  const size = useGameTextSize()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const path = gameQuestionPathFor({ gameId, key: questionKey })

  // A tap anywhere else, or Escape, closes the little menu.
  useEffect(() => {
    if (!open) return undefined
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="lhx-tools">
      <ReportMistakeButton
        uid={currentUser?.uid}
        surface="game"
        path={path}
        question={{ text: questionText, options }}
        questionNumber={questionNumber}
        chosenIndex={chosenIndex}
        context={context}
        label="Report this question"
        className="lhx-tools-report"
      />
      <div className="lhx-tools-size" ref={wrapRef}>
        <button
          type="button"
          className={`lhx-tools-aa ${open || size ? 'is-on' : ''}`}
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={`Text size: ${GAME_TEXT_SIZES[size].label}`}
          onClick={() => setOpen((o) => !o)}
        >
          A<small>a</small>
        </button>
        {open && (
          <div className="lhx-tools-size-menu" role="group" aria-label="Text size">
            {GAME_TEXT_SIZES.map((s, i) => (
              <button
                key={s.label}
                type="button"
                aria-pressed={size === i}
                className={size === i ? 'is-on' : ''}
                onClick={() => { setGameTextSize(i); setOpen(false) }}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
