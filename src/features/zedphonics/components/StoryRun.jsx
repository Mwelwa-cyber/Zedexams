import { useEffect, useState } from 'react'
import useVoice from '../hooks/useVoice'
import { storySteps, withGap } from '../lib/stories'
import { wideOf } from '../lib/slideCore'
import { underStrip } from '../lib/stripFit'
import { BackIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import LookTop from './look/LookTop'
import Robot from './look/Robot'
import StarBars from './look/StarBars'
import ReadStep from './steps/ReadStep'
import StoryPicture from './StoryPicture'
import { useStage } from './stageContext'

/** The room for the page itself: beside the robot, under the top line and over the buttons. */
function pageRoom(fit) {
  const { strip, gap, wide, midW, midH } = underStrip(fit)
  const [robot, foot] = wide ? [210, 76] : [92, 52]
  return { strip, gap, robot, foot, w: Math.min(midW - robot - gap, 1240), h: midH - foot - gap }
}

/** A sentence that has been read: its picture opens above it, and it can be heard again. */
function ReadPage({ text, pic, story, onHear }) {
  return (
    <div className={`zph-tale-page ${pic ? '' : 'is-words'}`} role="status" style={{ '--ems': wideOf(text) }}>
      {pic && <span className="zph-tale-panel"><StoryPicture name={pic} says={story.cover} /></span>}
      <div className="zph-tale-line">
        <span className="zph-reading">{text}</span>
        <button type="button" className="zph-soft" onClick={onHear}><SpeakerIcon size={22} />Listen</button>
      </div>
    </div>
  )
}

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
    <div className="zph-finish">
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
 * its picture; then the sentences come back without their last word.
 */
export default function StoryRun({ story, onLeave, onFinish }) {
  const steps = storySteps(story)
  const voice = useVoice()
  const room = pageRoom(useStage())
  const [at, setAt] = useState(0)
  const step = steps[at]
  const { id, title, lines, ends, pics } = story
  const over = step.kind === 'end'
  useEffect(() => { if (over) onFinish(id) }, [over, onFinish, id])

  const next = <NextButton onClick={() => setAt(at + 1)} />
  const frame = (page, tools, on = next) => (
    <div className="zph-tale" style={{ '--strip': `${room.strip}px`, '--w': `${room.w}px`, '--h': `${room.h}px`, '--robot': `${room.robot}px`, '--foot': `${room.foot}px`, gap: `${room.gap}px` }}>
      <LookTop leave="Back to the stories" onLeave={onLeave} say={title} onSay={() => voice.words(title)}>
        <div className="zph-tale-where"><h1 className="zph-title">{title}</h1><span className="zph-where">{step.where}</span></div>
        {step.of && <StarBars at={step.i} of={step.of} label={step.where} />}
      </LookTop>
      <div className="zph-tale-body" style={{ gap: `${room.gap}px` }}>
        <Robot pose={over ? 'waving' : 'reading'} />
        <div className="zph-tale-mid">{page}</div>
        <div className="zph-tale-foot">
          <button type="button" className="zph-round" aria-label="One page back" onClick={() => (at ? setAt(at - 1) : onLeave())}><BackIcon /></button>
          {tools}{on}
        </div>
      </div>
    </div>
  )
  switch (step.kind) {
    case 'read':
      return (
        <ReadStep key={at} text={step.text} bare room={room.w} voice={voice}>
          {({ panel, again, done }) => frame(
            done ? <ReadPage text={step.text} pic={pics[step.i]} story={story} onHear={() => voice.words(step.text)} /> : panel,
            done ? <SoftButton onClick={again}>Read it again</SoftButton> : <p className="zph-tip">Slide a finger under the words. Tap a word to hear it.</p>,
          )}
        </ReadStep>
      )
    case 'whole':
      return frame(
        <div className="zph-tale-page is-whole" style={{ '--ems': Math.max(...lines.map(wideOf)) }}>
          <StoryPicture name={`${id}-cover`} says={story.cover} />
          <div className="zph-tale-lines zph-reading">{lines.map((line) => <p key={line}>{line}</p>)}</div>
        </div>,
        <SoftButton onClick={() => voice.words(lines.join(' '))}><SpeakerIcon size={22} />Listen</SoftButton>,
      )
    case 'finish':
      return (
        <FinishStep key={at} text={step.text} words={ends[step.i]} voice={voice}>
          {({ panel, right, hear }) => frame(panel, (
            <>
              <SoftButton onClick={hear}>Hear it again</SoftButton>
              {right ? <span className="zph-tick zph-story-tick"><TickIcon /></span> : <p className="zph-tip">Tap the word that is missing.</p>}
            </>
          ))}
        </FinishStep>
      )
    default:
      return frame(
        <div className="zph-tale-page is-over" role="status">
          <StoryPicture name={`${id}-cover`} says={story.cover} />
          <h2>You read the story!</h2>
        </div>,
        <SoftButton onClick={() => setAt(0)}>Read it again</SoftButton>,
        <NextButton onClick={onLeave} icon={<TickIcon />}>Finish</NextButton>,
      )
  }
}
