import { useSyncExternalStore } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { onPuffPrefs, puffPrefs } from './puffPrefs'

/**
 * May this person have Puff? Teachers, once Admin › Settings › Developer ›
 * "Puff guides teachers" is on. An admin always has it in Teacher view, to try
 * it before teachers do. A settings read that has died counts as off.
 */
export function usePuffAvailable() {
  const { currentUser, isAdmin, isTeacher } = useAuth()
  const { settings, live } = usePlatformSettings()
  if (!currentUser) return false
  return Boolean(isAdmin || (isTeacher && live !== false && settings?.featureFlags?.puffForTeachers === true))
}

/** May this person ask Puff questions? A switch of its own, off until the owner turns it on. Admins always may. */
export function usePuffAnswers() {
  const { isAdmin } = useAuth()
  const { settings } = usePlatformSettings()
  return Boolean(usePuffAvailable() && (isAdmin || settings?.featureFlags?.puffAnswersForTeachers === true))
}

export const usePuffPrefs = () => useSyncExternalStore(onPuffPrefs, puffPrefs, puffPrefs)
