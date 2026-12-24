import { Link } from 'react-router-dom'
import Desk from '../components/Desk'
import { BookIcon, PeopleIcon, PrintIcon, SpeakerIcon } from '../components/Icons'
import useDesk from '../hooks/useDesk'
import { ZEDPHONICS_BASE, classPath, storiesPath, toClass } from '../lib/paths'

const waysOf = ({ alphabetPath, guidePath, notesPath, soundsPath, worksheetsPath }) => [
  { to: soundsPath({ show: true }), icon: <SpeakerIcon />, name: 'Teach a sound to the class', about: 'Pick any sound and show its lesson on a big screen' },
  { to: classPath(), icon: <PeopleIcon />, name: 'My class', about: 'Each child\u2019s sound and level' },
  { all: true, to: guidePath(), icon: <BookIcon size={24} />, name: 'How to teach reading', about: 'Nine short parts, and a card for every sound' },
  { all: true, to: notesPath(), icon: <BookIcon size={24} />, name: 'Phonics notes', about: 'What each idea is, how to teach it, and mistakes to avoid' },
  { all: true, to: worksheetsPath(), icon: <PrintIcon size={24} />, name: 'Worksheets', about: 'Sheets to save and print' },
  { all: true, to: toClass(alphabetPath()), icon: <span className="zph-reading">Aa</span>, name: 'The alphabet', about: 'A warm-up before a lesson, A to Z' },
  { to: toClass(storiesPath()), icon: <BookIcon size={24} />, name: 'Short stories', about: 'Two stories to read with the class' },
]

/**
 * Where a teacher starts. Every teacher has the alphabet, the worksheets, the
 * phonics notes and the guide, from the side menu; an admin has the rest here too, until it opens.
 */
export default function ZedphonicsTeacherPage() {
  const desk = useDesk()
  const ways = waysOf(desk)
  const shown = desk.open ? ways.filter((w) => w.all).reverse() : ways
  return (
    <Desk {...(desk.open ? { back: 'Teacher home', backTo: '/teacher' } : { back: 'Back to Zedphonics', backTo: ZEDPHONICS_BASE })} title="Zedphonics for teachers" about="Letter sounds and first words, for learners who can’t read yet.">
      <nav className="zph-desk-doors" aria-label="For teachers">
        {shown.map(({ to, icon, name, about }) => (
          <Link key={name} className="zph-desk-card" to={to}>
            <span className="zph-desk-chip" aria-hidden="true">{icon}</span>
            <span><b>{name}</b><small>{about}</small></span>
          </Link>
        ))}
      </nav>
    </Desk>
  )
}
