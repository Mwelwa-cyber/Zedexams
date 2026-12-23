import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Desk from '../components/Desk'
import { NextIcon, PeopleIcon, PlusIcon } from '../components/Icons'
import { LEVELS, faceOf, placeOf, soundsOf, startOf } from '../lib/class/classCore'
import { addClass, anyLost, listChildren, listClasses, saveChild } from '../lib/class/classStore'
import { checkPath, classPath, lessonPath, soundsPath, teacherPath, toChild } from '../lib/paths'
import { STAGES, lessonFor, lessonName, pictureUrl } from '../lib/zedphonicsContent'

const CLASS_LIST = '/teacher/register'
const children = (n) => `${n} ${n === 1 ? 'child' : 'children'}`

/** Everyone at once: one sound on the big screen. */
const WholeClass = () => (
  <section className="zph-desk-card zph-class-all">
    <div><img src={pictureUrl('tortoise')} alt="" /><img src={pictureUrl('hare')} alt="" /></div>
    <p>Pick one sound and show it to everyone on the big screen.</p>
    <Link className="zph-desk-go is-main" to={soundsPath({ show: true })}><NextIcon size={18} width={2} />Teach the whole class</Link>
  </section>
)

/** One line for each child: a tap on the sound opens its lesson, a tap on the level opens the child. */
function Children({ list, classId }) {
  return (
    <section className="zph-class-list" aria-label="Children">
      <div className="zph-class-heads" aria-hidden="true"><span>Child</span><span>Sound now</span><span>Level</span></div>
      <ul>
        {list.map(({ id, name, sound, level }) => {
          const who = { classId, childId: id }
          const { big, word } = faceOf(sound)
          return (
            <li key={id} className="zph-desk-card">
              <span className="zph-class-name">{name}</span>
              <Link className="zph-class-sound" to={toChild(lessonPath(sound), who)} aria-label={`${name} is on ${big}, as in ${word}. Open the lesson`}><b>{big}</b><small>{word}</small></Link>
              <Link className="zph-class-level" to={classPath(who)} aria-label={`${name}: Level ${level}. Open the quick check, or change it`}>
                <b>Level {level}</b>
                <span aria-hidden="true">{Array.from({ length: LEVELS }, (_, i) => <i key={i} className={i < level ? 'is-on' : ''} />)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="zph-class-tip">Tap a sound to open its lesson. There are {LEVELS} levels, one for each stage. A child moves up after passing the quick check: tap their level to start it.</p>
    </section>
  )
}

/** One child: their lesson, the quick check that moves them up, and the teacher's own hand on both. */
function Child({ child, classId, onSet, note }) {
  const { name, sound, level } = child
  const who = { classId, childId: child.id }
  const { big, word } = faceOf(sound)
  return (
    <Desk back="My class" backTo={classPath({ classId })} title={name} about={`Level ${level}, ${STAGES[level - 1].name}`}>
      {note}
      <div className="zph-class-do">
        <section className="zph-desk-card">
          <h2>Sound now</h2>
          <p><span className="zph-class-sound"><b>{big}</b><small>{word}</small></span>{name} moves on to the next sound when this lesson is finished.</p>
          <Link className="zph-desk-go is-main" to={toChild(lessonPath(sound), who)}>Open the lesson</Link>
        </section>
        <section className="zph-desk-card">
          <h2>Quick check</h2>
          {level < LEVELS
            ? <><p>Give {name} the phone or computer. Passing it moves them up to Level {level + 1}, {STAGES[level].name}. You can start it at any time.</p><Link className="zph-desk-go is-main" to={toChild(checkPath(level), who)}>Start the quick check</Link></>
            : <p>Level {LEVELS} is the last one.</p>}
        </section>
      </div>
      <section>
        <h2>Change it yourself</h2>
        <p>For a child who can already read a little, or who needs to go back.</p>
        <div className="zph-desk-topics" role="group" aria-label="Level">
          {STAGES.map(({ n, name: stage }) => <button key={n} type="button" aria-pressed={n === level} aria-label={`Level ${n}, ${stage}`} onClick={() => n !== level && onSet(startOf(n))}>{n}</button>)}
        </div>
        <div className="zph-pick-tiles" role="group" aria-label="Sound now">
          {soundsOf(level).map((s) => {
            const face = faceOf(s)
            return <button key={s} type="button" aria-pressed={s === sound} aria-label={lessonName(lessonFor(s))} onClick={() => s !== sound && onSet({ level, sound: s })}><b>{face.big}</b><small>{face.word}</small></button>
          })}
        </div>
      </section>
    </Desk>
  )
}

/** Which class to add: every one on the Class List that is not here yet. */
const Pick = ({ classes, onPick }) => (
  <section className="zph-desk-card">
    <h2>Which class?</h2>
    <div className="zph-desk-topics">
      {classes.map(({ id, name }) => <button key={id} type="button" onClick={() => onPick(id)}>{name}</button>)}
    </div>
  </section>
)

/**
 * My class: every child on the teacher's own Class List with the sound they are
 * on and their reading level. A child new on the Class List shows here by
 * themselves, at Level 1 with s; one who left the class is not shown.
 */
export default function ZedphonicsClassPage() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const [params, setParams] = useSearchParams()
  const [wanted, childId] = [params.get('class'), params.get('child')]
  const [classes, setClasses] = useState(null)
  const [roster, setRoster] = useState(null) // { classId, list }
  const [failed, setFailed] = useState(false)
  const [picking, setPicking] = useState(false)
  const [told, setTold] = useState(null) // { text, bad }

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const lost = await anyLost()
      const all = await listClasses(uid)
      if (lost) setTold({ bad: true, text: 'The last lesson or quick check was not saved. You can set the child\u2019s sound and level yourself.' })
      setClasses(all)
    } catch (err) {
      console.warn('[zedphonics] the class list did not load', err)
      setFailed(true)
    }
  }, [uid])
  useEffect(() => { if (uid) load() }, [uid, load])

  const here = classes?.filter((c) => c.learners) || []
  const others = classes?.filter((c) => !c.learners) || []
  const open = here.find((c) => c.id === wanted) || here[0]
  const openId = open?.id
  useEffect(() => {
    if (!openId) return undefined
    let on = true
    listChildren(openId)
      .then((list) => { if (on) setRoster({ classId: openId, list }) })
      .catch((err) => { console.warn('[zedphonics] the children did not load', err); if (on) setFailed(true) })
    return () => { on = false }
  }, [openId])

  // Shown at once and taken back if it is refused: with no internet it is kept on the device and sent later.
  const put = async (classId, change, save, sorry) => {
    const before = classes
    setClasses((all) => all.map((c) => (c.id === classId ? { ...c, learners: change(c.learners) } : c)))
    setTold(null)
    try { await save() } catch (err) {
      console.warn('[zedphonics] the class was not saved', err)
      setClasses(before)
      setTold({ bad: true, text: sorry })
    }
  }
  const add = (classId) => {
    setPicking(false)
    setParams({ class: classId }, { replace: true })
    put(classId, () => ({}), () => addClass(uid, classId), 'The class was not added. Check your internet and try again.')
  }
  const onAdd = () => {
    if (others.length === 1) add(others[0].id)
    else if (others.length) setPicking(true)
    else setTold({ text: here.length ? 'Everyone on your Class List is already here.' : 'You have no class on your Class List yet.' })
  }
  const set = (child, place) => put(openId, (all) => ({ ...all, [child.id]: place }), () => saveChild(uid, openId, child.id, place), 'That was not saved. Check your internet and try again.')

  const note = told && <p className={`zph-class-note${told.bad ? ' is-bad' : ''}`} role="status">{told.text}</p>
  const list = roster?.classId === openId && roster ? roster.list.map((c) => ({ ...c, ...placeOf(open.learners[c.id]) })) : null
  const child = childId && list?.find((c) => c.id === childId)
  if (child) return <Child child={child} classId={openId} onSet={(place) => set(child, place)} note={note} />

  const ready = classes && (!open || list)
  const about = !ready || !open ? 'See which sound each child is on, and open the lesson.' : `${open.name} · ${children(list.length)}. Only you see this list.`
  const addButton = (main) => <button type="button" className={`zph-desk-go${main ? ' is-main' : ''}`} onClick={onAdd}><PlusIcon />Add from Class List</button>
  return (
    <Desk back="For teachers" backTo={teacherPath()} title="My class" about={about} side={ready && open && addButton()}>
      {note}
      {picking && <Pick classes={others} onPick={add} />}
      {here.length > 1 && (
        <div className="zph-desk-topics" role="group" aria-label="Class">
          {here.map((c) => <button key={c.id} type="button" aria-pressed={c.id === openId} onClick={() => setParams({ class: c.id }, { replace: true })}>{c.name}</button>)}
        </div>
      )}
      <div className="zph-class">
        <WholeClass />
        {failed && <section className="zph-class-none" role="alert"><h2>Your class did not load</h2><p>Check your internet and try again.</p><button type="button" className="zph-desk-go is-main" onClick={() => { setClasses(null); setRoster(null); load() }}>Try again</button></section>}
        {!failed && !ready && <section className="zph-class-none" aria-busy="true"><p role="status">Opening your class…</p></section>}
        {!failed && ready && !open && (
          <section className="zph-class-none">
            <span aria-hidden="true"><PeopleIcon size={34} /></span>
            <h2>No children here yet</h2>
            <p>{classes.length ? 'Add your class from the Class List.' : 'First make your class on the Class List, with the children\u2019s names.'} Every child starts at Level 1, with the sound s.</p>
            {classes.length ? addButton(true) : <Link className="zph-desk-go is-main" to={CLASS_LIST}>Open the Class List</Link>}
          </section>
        )}
        {!failed && ready && open && (list.length
          ? <Children list={list} classId={openId} />
          : <section className="zph-class-none"><h2>No names on this Class List yet</h2><p>Add the children there and they show here by themselves.</p><Link className="zph-desk-go is-main" to={CLASS_LIST}>Open the Class List</Link></section>)}
      </div>
    </Desk>
  )
}
