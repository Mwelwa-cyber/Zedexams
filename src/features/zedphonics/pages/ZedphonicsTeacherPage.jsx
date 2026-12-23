import { Link } from 'react-router-dom'
import Desk from '../components/Desk'
import { BookIcon, PeopleIcon, PrintIcon, SpeakerIcon } from '../components/Icons'
import { ZEDPHONICS_BASE, alphabetPath, classPath, guidePath, notesPath, soundsPath, storiesPath, toClass, worksheetsPath } from '../lib/paths'

const WAYS = [
  { to: soundsPath({ show: true }), icon: <SpeakerIcon />, name: 'Teach a sound to the class', about: 'Pick any sound and show its lesson on a big screen' },
  { to: classPath(), icon: <PeopleIcon />, name: 'My class', about: 'Each child\u2019s sound and level' },
  { to: guidePath(), icon: <BookIcon size={24} />, name: 'How to teach reading', about: 'Nine short parts, and a card for every sound' },
  { to: notesPath(), icon: <BookIcon size={24} />, name: 'Phonics notes', about: 'What each idea is, how to teach it, and mistakes to avoid' },
  { to: worksheetsPath(), icon: <PrintIcon size={24} />, name: 'Worksheets', about: 'Sheets to save and print' },
  { to: toClass(alphabetPath()), icon: <span className="zph-reading">Aa</span>, name: 'The alphabet', about: 'A warm-up before a lesson, A to Z' },
  { to: toClass(storiesPath()), icon: <BookIcon size={24} />, name: 'Short stories', about: 'Two stories to read with the class' },
]

/** Where a teacher starts. */
export default function ZedphonicsTeacherPage() {
  return (
    <Desk back="Back to Zedphonics" backTo={ZEDPHONICS_BASE} title="Zedphonics for teachers" about="Letter sounds and first words, for learners who can’t read yet.">
      <nav className="zph-desk-doors" aria-label="For teachers">
        {WAYS.map(({ to, icon, name, about }) => (
          <Link key={name} className="zph-desk-card" to={to}>
            <span className="zph-desk-chip" aria-hidden="true">{icon}</span>
            <span><b>{name}</b><small>{about}</small></span>
          </Link>
        ))}
      </nav>
    </Desk>
  )
}
