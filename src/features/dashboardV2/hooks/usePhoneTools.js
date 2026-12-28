import { useMemo } from 'react'
import { LogOut, Moon, Sun } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { DARK_TEACHER_THEME_IDS } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue } from '../../../contexts/teacherThemeStore'
import { ADMIN_PANEL_TOOL, MENU_ONLY_TOOLS } from '../../../shared/constants/teacherPhoneTools'
import { requestTeacherLogout, toggleTeacherTheme } from '../../../shared/utils/teacherShellActions'
import { usePermittedStudios } from '../components/StudioGroupPanels'

const LOGOUT_CARD = {
  id: 'log-out',
  title: 'Log out',
  description: 'Leave your account on this phone.',
  icon: LogOut,
  tint: 'rose',
  category: 'settings',
  keywords: ['sign out'],
  onSelect: requestTeacherLogout,
}

/**
 * Everything a teacher can open from the phone's All Teacher Tools: the
 * studios, then what the computer keeps in its sidebar and account menu. The
 * phone has neither, so a page left out here cannot be found on a phone.
 */
export default function usePhoneTools() {
  const studios = usePermittedStudios()
  const { isAdmin } = useAuth() || {}
  const dark = DARK_TEACHER_THEME_IDS.includes(useTeacherThemeValue())
  return useMemo(() => [
    ...studios,
    ...MENU_ONLY_TOOLS,
    ...(isAdmin === true ? [ADMIN_PANEL_TOOL] : []),
    {
      id: 'dark-colours',
      title: dark ? 'Light colours' : 'Dark colours',
      description: dark ? 'Turn the dark screen off.' : 'Turn on the dark screen.',
      icon: dark ? Sun : Moon,
      tint: 'green',
      category: 'settings',
      keywords: ['theme', 'night', 'dark', 'light', 'colour'],
      onSelect: toggleTeacherTheme,
    },
    LOGOUT_CARD,
  ], [studios, isAdmin, dark])
}
