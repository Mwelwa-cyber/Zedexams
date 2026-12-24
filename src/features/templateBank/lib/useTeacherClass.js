import { useMemo } from 'react'
import { useTeachingProfile } from '../../teacherSettings'
import { resolveActiveAssignmentId } from '../../../utils/teachingProfileCore'

/** The class the teacher works with now, every class of theirs, and their school. */
export function useTeacherClass() {
  const { loading, profile, assignments, schoolName } = useTeachingProfile()
  const teacherClass = useMemo(() => {
    const { id } = resolveActiveAssignmentId(profile || {}, assignments || [])
    return (assignments || []).find((a) => a.id === id) || assignments?.[0] || null
  }, [profile, assignments])
  return { loading, teacherClass, classes: assignments || [], schoolName: schoolName || '' }
}
