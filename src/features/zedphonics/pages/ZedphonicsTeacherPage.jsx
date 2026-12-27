import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Desk from '../components/Desk'
import { BookIcon, LockIcon, PeopleIcon, PrintIcon, SpeakerIcon } from '../components/Icons'
import { askTeacherToPay, mayOpenAll } from '../lib/access'
import { ZEDPHONICS_BASE, alphabetPath, classPath, guidePath, notesPath, soundsPath, storiesPath, toClass, worksheetsPath } from '../lib/paths'

const WAYS = [
  { to: soundsPath({ show: true }), icon: <SpeakerIcon />, name: 'Teach a sound to the class', about: 'Pick any sound and show its lesson on a big screen' },
  { to: classPath(), icon: <PeopleIcon />, name: 'My class', about: 'Each child\u2019s sound and level' },
  { free: true, to: toClass(alphabetPath()), icon: <span className="zph-reading">Aa</span>, name: 'The alphabet', about: 'A warm-up before a lesson, A to Z' },
  { free: true, to: worksheetsPath(), icon: <PrintIcon size={24} />, name: 'Worksheets', about: 'Sheets to save and print' },
  { free: true, to: notesPath(), icon: <BookIcon size={24} />, name: 'Phonics notes', about: 'What each idea is, how to teach it, and mistakes to avoid' },
  { free: true, to: guidePath(), icon: <BookIcon size={24} />, name: 'How to teach reading', about: 'Nine short parts, and a card for every sound' },
  { to: toClass(storiesPath()), icon: <BookIcon size={24} />, name: 'Short stories', about: 'Two stories to read with the class' },
  { to: ZEDPHONICS_BASE, icon: <span className="zph-reading">abc</span>, name: 'The learners\u2019 page', about: 'Lessons, games, everyday words and stories, as a child has them' },
]

/**
 * Where a teacher starts, from the side menu. The free parts come first for a
 * teacher who has not paid; a tap on a locked one opens the upgrade pop-up.
 */
export default function ZedphonicsTeacherPage() {
  const paid = mayOpenAll(useAuth())
  const ways = paid ? WAYS : [...WAYS.filter((w) => w.free), ...WAYS.filter((w) => !w.free)]
  return (
    <Desk back="Teacher home" backTo="/teacher" title="Zedphonics for teachers" about="Letter sounds and first words, for learners who can’t read yet.">
      <nav className="zph-desk-doors" aria-label="For teachers">
        {ways.map(({ free, to, icon, name, about }) => {
          const inside = (
            <>
              <span className="zph-desk-chip" aria-hidden="true">{icon}</span>
              <span><b>{name}</b><small>{about}</small></span>
            </>
          )
          return paid || free
            ? <Link key={name} className="zph-desk-card" to={to}>{inside}</Link>
            : <button key={name} type="button" className="zph-desk-card" onClick={askTeacherToPay}>{inside}<span className="zph-desk-locked"><LockIcon size={16} />Locked</span></button>
        })}
      </nav>
    </Desk>
  )
}
