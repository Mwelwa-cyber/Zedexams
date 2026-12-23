/**
 * LearnerSidebarTerms — the Terms list under the computer sidebar's tabs
 * (Z-Study mockup, 2026-12): the learner's grade, then Term 1, 2 and 3, each
 * opening to the grade's subjects with their pictures. A subject opens its
 * own page on that term (`/subjects/:id?term=N`, the same deep link the
 * subject page's term tabs write).
 *
 * The terms start closed, as the owner chose in the mockup, so the sidebar
 * is short until the learner asks for more. The term school is in carries a
 * "Now" badge — only in term time; a holiday has no term that is "now".
 *
 * The mockup's grade row is a picker. It is a plain label here: a learner's
 * grade is set once, and the learner side is open to Grade 7 only (see
 * LEARNER_GRADES), so a picker would offer nothing to pick.
 *
 * Phones never see this — the bottom bar has no room for it, and the CSS
 * hides it below the sidebar width.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { pickedSubjectsFirst } from '../../../shared/utils/learnerSubjects'
import { getGradeSubjects } from '../../../config/curriculum'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import { subjectPictureUrl } from '../lib/subjectPictures'
import LearnerIcon, { subjectIconName } from './LearnerIcon'

const TERMS = [1, 2, 3]

const Chevron = () => (
  <svg className="zs-term-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 6 6 6-6 6" />
  </svg>
)

export default function LearnerSidebarTerms({ grade, picked }) {
  const subjects = useMemo(() => pickedSubjectsFirst(getGradeSubjects(grade), picked), [grade, picked])
  const nowTerm = useMemo(() => {
    const cal = resolveLearnerCalendar(new Date())
    return cal?.phase === 'in-term' ? cal.termNumber : null
  }, [])
  const [open, setOpen] = useState(null)

  if (!grade || subjects.length === 0) return null

  return (
    <div className="zs-terms">
      <div className="zs-terms-rule" aria-hidden="true" />
      <div className="zs-terms-grade">Grade {grade}</div>
      <div className="zs-terms-head" id="zs-terms-head">Terms</div>
      <div className="zs-terms-list" role="group" aria-labelledby="zs-terms-head">
        {TERMS.map((term) => {
          const isOpen = open === term
          const listId = `zs-term-${term}-subjects`
          return (
            <div key={term} className="zs-term">
              <button
                type="button"
                className={`zs-term-btn${isOpen ? ' is-open' : ''}${nowTerm === term ? ' is-now' : ''}`}
                aria-expanded={isOpen}
                aria-controls={listId}
                onClick={() => setOpen(isOpen ? null : term)}
              >
                <Chevron />
                <span className="zs-term-name">Term {term}</span>
                {nowTerm === term && <span className="zs-term-now">Now</span>}
              </button>
              {isOpen && (
                <ul id={listId} className="zs-term-subjects" aria-label={`Term ${term} subjects`}>
                  {subjects.map((s) => {
                    const picture = subjectPictureUrl(s.id)
                    return (
                      <li key={s.id}>
                        <Link to={`/subjects/${s.id}?term=${term}`} className="zs-term-subject">
                          {picture ? (
                            <img src={picture} alt="" width="24" height="24" decoding="async" />
                          ) : (
                            <span className="zs-term-subject-ic" aria-hidden="true"><LearnerIcon name={subjectIconName(s.id)} size={18} /></span>
                          )}
                          <span>{s.label}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
