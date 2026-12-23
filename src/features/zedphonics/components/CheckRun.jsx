import { useEffect, useState } from 'react'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { ASKS, passes, practiseFirst, questionsFor } from '../lib/quickCheck'
import { wideOf } from '../lib/slideCore'
import { PICTURES, STAGES, wordSlot } from '../lib/zedphonicsContent'
import { CloseIcon, SpeakerIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import Robot from './look/Robot'
import Picture from './Picture'

/** A sound: the word's picture on top, said when tapped, and three to choose from. */
function SoundQuestion({ q, picked, say, onPick }) {
  return (
    <div className="zph-mid zph-check">
      <button type="button" className="zph-card zph-check-top" aria-label={`Hear ${PICTURES[q.pic].say}`} onClick={say}>
        <Picture name={q.pic} /><span className="zph-badge"><SpeakerIcon /></span>
      </button>
      <div className="zph-check-picks">
        {q.opts.map((text, i) => (
          <button key={text} type="button" className={`zph-card zph-reading ${picked === i ? 'is-picked' : ''}`} style={{ '--ems': wideOf(text) }} onClick={() => onPick(i)}>{text}</button>
        ))}
      </div>
    </div>
  )
}

/** A word to read, never said, and three pictures to choose from. */
function ReadQuestion({ q, picked, onPick }) {
  return (
    <div className="zph-mid zph-check">
      <div className="zph-card zph-check-top zph-reading" style={{ '--ems': wideOf(q.right) }}>{q.right}</div>
      <div className="zph-check-picks">
        {q.opts.map((name, i) => (
          <button key={name} type="button" className={`zph-card ${picked === i ? 'is-picked' : ''}`} aria-label={`Picture ${i + 1}: ${PICTURES[name].say}`} onClick={() => onPick(i)}><Picture name={name} /></button>
        ))}
      </div>
    </div>
  )
}

/** The end of a check: what is open now, or what to practise first. */
function CheckEnd({ stage, first, onLeave, leaveText, onStage }) {
  const after = STAGES[stage]
  const line = first ? `Let\u2019s practise ${first.name} first.` : after ? `Stage ${after.n}, ${after.name}, is open now.` : 'You know every stage.'
  return (
    <>
      <div className="zph-rail"><SoftButton onClick={onLeave}>{leaveText}</SoftButton></div>
      <div className="zph-mid">
        <div className="zph-card zph-end-card" role="status">
          <div><img src={first ? '/images/characters/zed-zara-reading.webp' : '/images/zedphonics/look/robot-waving.webp'} alt={first ? 'Zed and Zara reading a book' : 'Zed celebrating'} /></div>
          <div><h1>{first ? 'Good try!' : 'You know these!'}</h1><p>{line}</p></div>
        </div>
      </div>
      <div className="zph-rail">
        {(first || after) && <NextButton icon={null} onClick={() => (first ? onStage(first.stage, first.group) : onStage(after.n))}>{first ? `Practise ${first.name}` : `Go to ${after.name}`}</NextButton>}
      </div>
    </>
  )
}

/**
 * The quick check for one stage, question by question. A tap goes straight on;
 * the child is never told a single answer was wrong.
 */
export default function CheckRun({ stage, onPass, onLeave, leaveText = 'My sounds', onStage }) {
  const voice = useVoice()
  const { later } = useTimers()
  const questions = questionsFor(stage)
  const [{ at, missed, picked }, setState] = useState({ at: 0, missed: [], picked: -1 })
  const q = questions[at]
  const { words } = voice
  const pic = q?.pic
  useEffect(() => { if (pic) words(PICTURES[pic].say, wordSlot(pic)) }, [pic, words])

  const passed = !q && passes(questions, missed)
  useEffect(() => { if (passed) onPass(stage) }, [passed, onPass, stage])

  if (!q) return <CheckEnd stage={stage} first={passed ? null : practiseFirst(questions, missed)} onLeave={onLeave} leaveText={leaveText} onStage={onStage} />

  const answer = (i) => {
    if (picked >= 0) return
    const next = { at: at + 1, missed: q.opts[i] === q.right ? missed : [...missed, at], picked: -1 }
    if (i < 0) { setState(next); return }
    setState({ at, missed, picked: i })
    later(450, () => setState(next))
  }
  const title = ASKS[q.kind]
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Leave the quick check" onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label={`Hear: ${title}`} onClick={() => words(title)}><SpeakerIcon /></button>
          <h1 className="zph-title">{title}</h1>
        </div>
        <div className="zph-bars" role="img" aria-label={`Question ${at + 1} of ${questions.length}`}>
          {questions.map((_, i) => <span key={i} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} />)}
        </div>
        <Robot />
      </div>
      {q.kind === 'read'
        ? <ReadQuestion key={at} q={q} picked={picked} onPick={answer} />
        : <SoundQuestion key={at} q={q} picked={picked} say={() => words(PICTURES[q.pic].say, wordSlot(q.pic))} onPick={answer} />}
      <div className="zph-rail">
        <SoftButton onClick={() => answer(-1)}>I don&rsquo;t know yet</SoftButton>
      </div>
    </>
  )
}
