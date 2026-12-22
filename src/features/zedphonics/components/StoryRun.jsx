import { useEffect, useState } from 'react'
import useVoice from '../hooks/useVoice'
import { storySteps, withGap } from '../lib/stories'
import { wideOf } from '../lib/slideCore'
import { BackIcon, CloseIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import ReadStep from './steps/ReadStep'
import StoryScene from './StoryScene'

/** A sentence of the story again, with its last word missing and two to choose from. */
function FinishStep({ text, words, voice, children }) {
  const { start, end, stop } = withGap(text)
  const [picked, setPicked] = useState('')
  const right = picked === end
  // Without its last word, so that hearing it never gives the word away.
  const hear = () => voice.words(right ? text : start)
  const choose = (word) => {
    if (right) return
    setPicked(word)
    voice.words(word === end ? text : start)
  }
  const panel = (
    <div className="zph-mid zph-finish">
      <div className="zph-card zph-finish-line zph-reading" role="img" aria-label={right ? text : `${start}, then a missing word`} style={{ '--ems': wideOf(text) + 1.6 }}>
        <span>{start} {right ? <b>{end}</b> : <i />}{stop}</span>
      </div>
      <div className="zph-finish-words" style={{ '--ems': Math.max(...words.map(wideOf)) }}>
        {words.map((word) => (
          <button key={word} type="button" className={`zph-card zph-reading ${right && word === end ? 'is-right' : ''} ${picked && (right ? word !== end : word === picked) ? 'is-out' : ''}`} aria-label={`The word ${word}`} onClick={() => choose(word)}>{word}</button>
        ))}
      </div>
    </div>
  )
  return children({ panel, right, hear })
}

/**
 * One story, page by page. The child reads each sentence, and only then sees
 * the picture; then the sentences come back without their last word.
 */
export default function StoryRun({ story, onLeave, onFinish }) {
  const steps = storySteps(story)
  const voice = useVoice()
  const [at, setAt] = useState(0)
  const step = steps[at]
  const { id, title, lines, ends } = story
  const over = step.kind === 'end'
  useEffect(() => { if (over) onFinish(id) }, [over, onFinish, id])

  const next = <NextButton onClick={() => setAt(at + 1)} />
  const frame = (panel, tools, on = next) => (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Back to the stories" onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label={`Hear: ${title}`} onClick={() => voice.words(title)}><SpeakerIcon /></button>
          <h1 className="zph-title">{title}</h1>
        </div>
        <div className="zph-bars" role="img" aria-label={`Page ${at + 1} of ${steps.length}`}>
          {steps.slice(0, -1).map((_, i) => <span key={i} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} />)}
        </div>
        <span className="zph-where">{step.where}</span>
      </div>
      {panel}
      <div className="zph-rail">
        {tools}{on}
        <button type="button" className="zph-round" aria-label="One page back" onClick={() => (at ? setAt(at - 1) : onLeave())}><BackIcon /></button>
      </div>
    </>
  )
  switch (step.kind) {
    case 'read':
      return (
        <ReadStep key={at} text={step.text} bare voice={voice}>
          {({ panel, again, done }) => frame(
            <div className="zph-mid">{panel}</div>,
            done ? <SoftButton onClick={again}>Read it again</SoftButton> : <p className="zph-tip">Slide a finger under the words. Tap a word to hear it.</p>,
          )}
        </ReadStep>
      )
    case 'picture':
      return frame(
        <div className="zph-mid">
          <div className="zph-card zph-story-page">
            <StoryScene story={story} />
            <div className="zph-reading" style={{ '--ems': Math.max(...lines.map(wideOf)) }}>{lines.map((line) => <p key={line}>{line}</p>)}</div>
          </div>
        </div>,
      )
    case 'finish':
      return (
        <FinishStep key={at} text={step.text} words={ends[step.i]} voice={voice}>
          {({ panel, right, hear }) => frame(panel, (
            <>
              {right ? <span className="zph-tick zph-story-tick"><TickIcon /></span> : <p className="zph-tip">Tap the word that is missing.</p>}
              <SoftButton onClick={hear}>Hear it again</SoftButton>
            </>
          ))}
        </FinishStep>
      )
    default:
      return frame(
        <div className="zph-mid">
          <div className="zph-story-end" role="status">
            <StoryScene story={story} />
            <div><img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" /><h2>You read the story!</h2></div>
          </div>
        </div>,
        <SoftButton onClick={() => setAt(0)}>Read it again</SoftButton>,
        <NextButton onClick={onLeave} icon={<TickIcon />}>Finish</NextButton>,
      )
  }
}
