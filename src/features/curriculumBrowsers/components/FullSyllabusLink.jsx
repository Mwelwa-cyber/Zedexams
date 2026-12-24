import { Link } from 'react-router-dom'
import { ArrowRight } from '../../../shared/components/icons'
import Icon from '../../../shared/components/Icon'

/** These pages are summaries; the topics to teach from are in Syllabi Studio. */
export default function FullSyllabusLink({ era = '2023', className = 'mb-5' }) {
  return (
    <Link
      to={era === '2013' ? '/teacher/syllabi?era=2013' : '/teacher/syllabi'}
      className={`${className} inline-flex min-h-[44px] items-center gap-2 rounded-full border theme-border theme-card px-4 py-2 text-sm font-black theme-text no-underline shadow-elev-md hover:theme-card-hover`}
    >
      Open the full {era} syllabus
      <Icon as={ArrowRight} size="xs" strokeWidth={2.2} />
    </Link>
  )
}
