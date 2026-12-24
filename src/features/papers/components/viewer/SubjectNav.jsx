/**
 * Previous / next across the subjects of the same grade and year. The way back
 * to the list is the button at the top of the page.
 *
 * They REPLACE this paper: stepping through six subjects must not make the
 * learner press Back six times to leave.
 */
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from '../../../../shared/components/icons'
import { viewPath } from '../../lib/paperNav'
import { subjectMeta } from '../../lib/paperVisuals'

function SubjectNav({ prev, next }) {
  if (!prev && !next) return null
  return (
    <nav aria-label="Other subjects" className="mt-6 flex flex-wrap items-center gap-2">
      {prev && (
        <Link to={viewPath(prev)} replace className="lhx-btn lhx-btn-second lhx-btn-sm">
          <ChevronLeft size={16} strokeWidth={2.6} aria-hidden="true" />
          {subjectMeta(prev.subject).label}
        </Link>
      )}
      {next && (
        <Link to={viewPath(next)} replace className="lhx-btn lhx-btn-second lhx-btn-sm ml-auto">
          {subjectMeta(next.subject).label}
          <ChevronRight size={16} strokeWidth={2.6} aria-hidden="true" />
        </Link>
      )}
    </nav>
  )
}

export default SubjectNav
