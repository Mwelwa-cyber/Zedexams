import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { BookIcon, SpeakerIcon, StarIcon, TickIcon } from '../components/Icons'
import LookTop from '../components/look/LookTop'
import Robot from '../components/look/Robot'
import Stage from '../components/Stage'
import { useStage } from '../components/stageContext'
import StoryPicture from '../components/StoryPicture'
import StoryRun from '../components/StoryRun'
import useVoice from '../hooks/useVoice'
import { doorPath, isForClass, teacherPath } from '../lib/paths'
import { markStory, readStories } from '../lib/progressStore'
import { wideOf } from '../lib/slideCore'
import { STORIES, storyFor } from '../lib/stories'
import { underStrip } from '../lib/stripFit'

/** The books side by side, each with its cover. What happens in a story is only seen once it has been read. */
function Shelf({ read, onOpen, onLeave }) {
  const voice = useVoice()
  const { strip, gap, midW, midH } = underStrip(useStage())
  const ask = 'Tap a book to read it!'
  return (
    <div className="zph-tale" style={{ '--strip': `${strip}px`, '--w': `${midW}px`, '--h': `${midH}px`, gap: `${gap}px` }}>
      <LookTop leave="Back to my sounds" onLeave={onLeave} say="Short stories" onSay={() => voice.words('Short stories')}>
        <h1 className="zph-title">Short stories</h1><BookIcon size={34} />
      </LookTop>
      <div className="zph-books">
        <Robot />
        <div className="zph-books-mid">
          <button type="button" className="zph-soft zph-books-ask" aria-label={`Hear: ${ask}`} onClick={() => voice.words(ask)}>{ask}<SpeakerIcon /></button>
          <div className="zph-books-row">
            {STORIES.map(({ id, title, group, tint, cover }) => (
              <div key={id} className={`zph-story-book is-${tint}-book`}>
                <small><StarIcon size={18} />After letter group {group}</small>
                <StoryPicture name={`${id}-cover`} says={cover} />
                <b className="zph-reading" style={{ '--ems': wideOf(title) }}>{title}</b>
                <div>
                  <button type="button" className="zph-book-open" aria-label={`Open the story ${title}${read.includes(id) ? ', read' : ''}`} onClick={() => onOpen(id)}>Read book<BookIcon size={24} /></button>
                  <button type="button" className="zph-soft" aria-label={`Hear: ${title}`} onClick={() => voice.words(title)}><SpeakerIcon size={22} /></button>
                </div>
                {read.includes(id) && <span className="zph-tick"><TickIcon size={18} /></span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The short stories. `?story=sam` is a book being read, so Back goes to the shelf. */
export default function ZedphonicsStoriesPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [read, setRead] = useState(() => readStories(uid))
  const story = storyFor(params.get('story'))
  const forClass = isForClass(params)
  const open = (id) => setParams({ ...(id && { story: id }), ...(forClass && { for: 'class' }) }, { replace: Boolean(story) })
  // A child's shelf is behind the Stories door of the front page; a class has the one here.
  const shut = () => (forClass ? open('') : navigate(doorPath('stories'), { replace: true }))
  const finish = useCallback((id) => { if (!forClass) setRead(markStory(uid, id)) }, [uid, forClass])
  useBackHandler(story !== null, shut)
  return (
    <Stage rails look={story ? 'sky' : 'peach'} label={story ? story.title : 'Short stories'}>
      {story
        ? <StoryRun key={story.id} story={story} onLeave={shut} onFinish={finish} />
        : <Shelf read={read} onOpen={open} onLeave={() => navigate(forClass ? teacherPath() : doorPath('stories'))} />}
    </Stage>
  )
}
