import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { BookIcon, CloseIcon, SpeakerIcon, TickIcon } from '../components/Icons'
import Stage from '../components/Stage'
import StoryRun from '../components/StoryRun'
import useVoice from '../hooks/useVoice'
import { doorPath, isForClass, teacherPath } from '../lib/paths'
import { markStory, readStories } from '../lib/progressStore'
import { wideOf } from '../lib/slideCore'
import { STORIES, storyFor } from '../lib/stories'

/** Two books side by side. A cover shows no picture: that comes after the reading. */
function Shelf({ read, onOpen, onLeave }) {
  const voice = useVoice()
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Back to my sounds" onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label="Hear: Short stories" onClick={() => voice.words('Short stories')}><SpeakerIcon /></button>
          <h1 className="zph-title">Short stories</h1>
        </div>
        <img className="zph-friends" src="/images/characters/zed-zara-reading.webp" alt="Zed and Zara reading a book" />
      </div>
      <div className="zph-mid zph-shelf" style={{ '--many': STORIES.length, '--ems': Math.max(...STORIES.flatMap((s) => s.title.split(' ')).map(wideOf)) }}>
        {STORIES.map(({ id, title, group, tint }) => (
          <button key={id} type="button" className="zph-card" aria-label={`Open the story ${title}${read.includes(id) ? ', read' : ''}`} onClick={() => onOpen(id)}>
            <span className={`zph-cover is-${tint}`}><BookIcon /><b className="zph-reading">{title}</b></span>
            <small>After letter group {group}</small>
            {read.includes(id) && <span className="zph-tick"><TickIcon size={18} /></span>}
          </button>
        ))}
      </div>
      <div className="zph-rail"><p className="zph-tip">Tap a book to read it.</p></div>
    </>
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
    <Stage rails label={story ? story.title : 'Short stories'}>
      {story
        ? <StoryRun key={story.id} story={story} onLeave={shut} onFinish={finish} />
        : <Shelf read={read} onOpen={open} onLeave={() => navigate(forClass ? teacherPath() : doorPath('stories'))} />}
    </Stage>
  )
}
