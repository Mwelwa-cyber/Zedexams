import { useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useTeachingProfile } from '../../teacherSettings'
import { resolveActiveAssignmentId } from '../../../utils/teachingProfileCore'
import { sbaClassFrom } from '../../../config/sbaCurriculum'
import { savedSbaClass } from '../../../hooks/useSbaCurriculum'

/**
 * The teacher's own class, as the SBA pages need it (see sbaClassFrom).
 *
 * `teacherClass` is known at once when this device has it, else once the
 * Teaching Profile has loaded. `classes` is every active class in the profile;
 * `context` is the school calendar's term.
 */
export function useSbaClass() {
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const { loading, profile, assignments, context } = useTeachingProfile()

  const classes = useMemo(
    () => (assignments || []).filter((a) => a.isActive !== false).map(sbaClassFrom).filter(Boolean),
    [assignments],
  )
  const teacherClass = useMemo(() => {
    const { id } = resolveActiveAssignmentId(profile || {}, assignments || [])
    const active = (assignments || []).find((a) => a.id === id)
    return savedSbaClass(uid, userProfile) || sbaClassFrom(active) || classes[0] || null
  }, [uid, userProfile, profile, assignments, classes])

  return { loading, teacherClass, classes, context }
}

/** The class name in the profile for this grade (and subject when it says), or ''. */
export function classNameFor(classes, { grade, subject }) {
  const named = classes.filter((c) => c.grade === grade && c.className)
  return (named.find((c) => c.subject === subject) || named[0])?.className || ''
}
