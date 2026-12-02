import { useAuth } from '../contexts/AuthContext.jsx'
import { normalizeAdvancedPreferences } from '../utils/teacherSettingsCore.js'

/**
 * The teacher's "Autosave drafts" switch (Settings → Advanced,
 * `teacherPreferences.advanced.autosave`). ONE reader, so every surface that
 * saves work-in-progress honours the same switch the same way.
 *
 * Unset means ON — the normalizer's default — so a teacher who never opened
 * Settings keeps the safety net. OFF means off all the way down: nothing is
 * written AND nothing is offered back.
 */
export function useAutosavePreference() {
  const { userProfile } = useAuth() || {}
  return normalizeAdvancedPreferences(userProfile?.teacherPreferences?.advanced).autosave
}
