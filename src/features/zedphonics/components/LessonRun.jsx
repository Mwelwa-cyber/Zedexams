import { useCallback, useEffect, useState } from 'react'
import useVoice from '../hooks/useVoice'
import { lessonSlot, lessonSteps, stageOf } from '../lib/zedphonicsContent'
import LessonFrame, { NextButton, SoftButton } from './LessonFrame'
import AllStep from './steps/AllStep'
import DoneStep from './steps/DoneStep'
import FindStep from './steps/FindStep'
import HearStep from './steps/HearStep'
import ListenStep from './steps/ListenStep'
import MakeStep from './steps/MakeStep'
import ReadStep from './steps/ReadStep'
import RuleStep from './steps/RuleStep'
import SayStep from './steps/SayStep'
import SlideStep from './steps/SlideStep'
import SpellingsStep from './steps/SpellingsStep'
import TraceStep from './steps/TraceStep'
import { TickIcon } from './Icons'

// What a lesson for letters that go together opens with; '' for a single letter.
const openingOf = ({ team, blend, magic, spellings, grows, front }) => {
  if (grows) return front ? 'It goes at the front' : 'It goes at the end'
  if (spellings?.length > 1) return `One sound, ${spellings.length === 2 ? 'two' : 'three'} spellings`
  if (spellings?.[0].text.length === 1) return 'A letter with another sound'
  if (spellings) return `${['Two', 'Three', 'Four'][spellings[0].text.length - 2]} letters, one sound`
  return team ? 'Two letters, one sound' : blend ? 'Say them close together' : magic ? 'Hear the long sound' : ''
}

/** "ee, ea and ie" */
const listOf = (texts) => (texts.length > 1 ? `${texts.slice(0, -1).join(', ')} and ${texts.at(-1)}` : texts[0])

const titleOf = (step, sound, lesson) => ({
  rule: lesson.magic ? 'Magic e' : lesson.grows ? 'See how the word changes' : 'Look at the next letter',
  hear: openingOf(lesson) || `Tap and say it: ${sound}, ${sound}, ${sound}`,
  say: `Your turn. Say ${sound}`,
  trace: 'Trace it with your finger',
  find: `Which ones ${lesson.ends ? 'end' : 'start'} with ${sound}?`,
  listen: lesson.grows ? 'Listen to the parts' : 'Listen to the sounds',
  slow: 'Slide slowly',
  fast: 'Slide fast and say it',
  make: 'Make the word',
  all: 'Read them all',
  read: 'Slide and read',
  done: 'All finished',
}[step.kind])

// What the speaker beside the title reads out. The device voice would read "t"
// as its name, so a title with a letter in it is said without the letter.
const spokenOf = (step, lesson) => ({
  rule: lesson.magic ? 'The last letter is quiet. It tells the other letter to say its long sound.' : lesson.grows ? 'See how the word changes' : 'Look at the letter that comes next. It changes the sound.',
  hear: openingOf(lesson) || 'Tap the letter, and say its sound',
  say: 'Your turn. Say the sound five times',
  find: `Which ones ${lesson.ends ? 'end' : 'start'} with this sound?`,
}[step.kind])

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`

/** What the last page lists: every sound known so far, or the words just read. */
function finishedWith({ family, plain, team, blend, magic, spellings, sound, shown = sound, words }, known) {
  if (family || plain || team || blend || magic || spellings) {
    const letters = spellings ? listOf(spellings.map((s) => s.text)) : shown
    return { line: !family && !plain ? `You can read words with ${letters}` : `You read ${count(words.length, 'word')}`, items: words.map((w) => w.text) }
  }
  const sounds = known.filter((s) => stageOf(s).n === 1)
  return { line: `You know ${count(sounds.length, 'sound')}`, items: sounds }
}

/**
 * One lesson, step by step: a sound, or a few words with one ending. `onFinish`
 * returns the sounds now known; `onNext` opens the next lesson, and is null
 * after the last one of the stage, where `onCheck` opens the stage's quick
 * check, or is null once that has been passed. `from` is a word to start at.
 */
export default function LessonRun({ lesson, onLeave, onNext, onCheck, onFinish, from, leaveText = 'My sounds' }) {
  const { sound, shown = sound, family, team, blend, magic, spellings } = lesson
  const steps = lessonSteps(lesson)
  const voice = useVoice()
  const [at, setAt] = useState(() => (from ? Math.max(0, steps.findIndex((s) => s.kind === 'slow' && s.word.text === from)) : 0))
  const [note, setNote] = useState('')
  const [made, setMade] = useState(false)
  const [known, setKnown] = useState([])
  const step = steps[at]
  const slot = lessonSlot(lesson)

  const go = useCallback((to) => { setNote(''); setAt(to) }, [])
  const finished = step.kind === 'done'
  useEffect(() => { if (finished) setKnown(onFinish(sound)) }, [finished, onFinish, sound])

  let next = <NextButton onClick={() => go(at + 1)} />
  if (finished) {
    next = onNext
      ? <NextButton onClick={onNext}>{family || lesson.grows ? 'Next words' : team || magic || spellings ? 'Next sound' : blend ? 'Next blend' : 'Next letter'}</NextButton>
      : <NextButton onClick={onCheck || onLeave} icon={<TickIcon />}>{onCheck ? 'Quick check' : leaveText}</NextButton>
  }
  const frame = (body, tools = null, tip = '') => (
    <LessonFrame
      title={titleOf(step, shown, lesson)} say={spokenOf(step, lesson)} voice={voice} note={note || (voice.waiting ? '' : tip)} onLeave={onLeave} tools={tools} next={next}
      where={step.of > 1 ? `${step.kind === 'read' ? 'Sentence' : 'Word'} ${step.nth} of ${step.of}` : ''}
      robot={finished ? '' : 'reading'} bars={{ count: steps.at(-1).bar + 1, now: finished ? steps.at(-1).bar + 1 : step.bar }}
    >
      {body}
    </LessonFrame>
  )

  switch (step.kind) {
    case 'rule':
      return frame(<RuleStep rule={lesson.rule} vowel={lesson.vowel} voice={voice} />, null, 'Tap each word to hear it')
    case 'hear':
      if (spellings) return frame(<SpellingsStep spellings={spellings} slot={slot} voice={voice} />, null, 'Tap a word to hear it')
      return frame(<HearStep letter={shown} slot={slot} pics={lesson.hear} voice={voice} />, null, lesson.like && `As in ${lesson.like}`)
    case 'say':
      return (
        <SayStep letter={shown} onNote={setNote}>
          {({ panel, again, said }) => frame(panel, said > 0 && <SoftButton onClick={again}>Again</SoftButton>, 'Tap a star each time you say it')}
        </SayStep>
      )
    case 'trace':
      return (
        <TraceStep letter={sound} voice={voice} onNote={setNote}>
          {({ panel, again, begun }) => frame(panel, begun && <SoftButton onClick={again}>Again</SoftButton>, 'Start at number 1 and follow the arrow')}
        </TraceStep>
      )
    case 'find':
      return frame(<FindStep find={lesson.find} voice={voice} onNote={setNote} />)
    case 'listen':
      return <ListenStep key={at} word={step.word} voice={voice}>{({ panel, button }) => frame(panel, button)}</ListenStep>
    case 'slow':
    case 'fast':
      return (
        <SlideStep key={at} word={step.word} fast={step.kind === 'fast'} voice={voice}>
          {({ panel, again }) => frame(panel, <SoftButton onClick={again}>Hear it again</SoftButton>)}
        </SlideStep>
      )
    case 'make':
      return (
        <MakeStep key={at} word={step.word} voice={voice} onNote={setNote} onDone={setMade}>
          {({ panel, again }) => frame(panel, (
            <>
              <SoftButton onClick={() => voice.words(step.word.text)}>Hear the word</SoftButton>
              {made && <SoftButton onClick={again}>Again</SoftButton>}
            </>
          ))}
        </MakeStep>
      )
    case 'all':
      return frame(<AllStep words={lesson.words} voice={voice} onNote={setNote} />)
    case 'read':
      return (
        <ReadStep key={at} text={step.text} lesson={lesson} voice={voice}>
          {({ panel, again, done }) => frame(panel, done && <SoftButton onClick={again}>Read it again</SoftButton>, done ? 'You read it!' : 'Slide a finger under the words')}
        </ReadStep>
      )
    default:
      return frame(<DoneStep {...finishedWith(lesson, known)} />, onNext && <SoftButton onClick={onLeave}>{leaveText}</SoftButton>)
  }
}
