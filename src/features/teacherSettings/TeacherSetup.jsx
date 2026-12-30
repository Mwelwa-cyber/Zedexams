import { useTeachingProfile } from './lib/useTeachingProfile'
import TeachingProfileWizard from './components/teachingProfile/TeachingProfileWizard'
import './teacherSettings.css'

/**
 * The Teaching Profile setup on its own, over whatever page a teacher is on.
 * Puff's guide opens it for a new account; Settings › Teaching Profile has the
 * same setup with what is saved around it.
 */
export default function TeacherSetup({ onClose, onComplete }) {
  const { uid, loading, profile, assignments, context } = useTeachingProfile()
  if (loading || !uid) return null
  return (
    <TeachingProfileWizard
      uid={uid}
      initialProfile={profile}
      initialAssignments={assignments}
      context={context}
      fromStart
      onClose={onClose}
      onComplete={onComplete}
    />
  )
}
