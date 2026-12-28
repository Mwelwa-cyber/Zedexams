import { useMemo } from 'react'
import { PHONE_ONLY_TOOLS } from '../../../shared/constants/teacherPhoneTools'
import { usePermittedStudios } from '../components/StudioGroupPanels'

/**
 * The cards of the phone's All Teacher Tools: the studios, then the pages a
 * computer lists in its sidebar and no studio opens, with the registry's own
 * pages (`isPage`: Zedphonics) last. The rest of the sidebar
 * (Settings, Help…) is behind the picture in the corner: TeacherAccountPage.
 */
export default function usePhoneTools() {
  const studios = usePermittedStudios()
  return useMemo(() => [
    ...studios.filter((s) => !s.isPage),
    ...PHONE_ONLY_TOOLS,
    ...studios.filter((s) => s.isPage),
  ], [studios])
}
