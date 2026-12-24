import { useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { STUDIO_CATEGORIES, TEACHER_STUDIOS } from '../../../shared/constants/teacherStudios'
import { badgeIsPending, filterStudiosByPermission, resolveBadge } from '../../../shared/utils/teacherLauncherCore'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import usePlanLocks from '../hooks/usePlanLocks'
import StudioCard from './StudioCard'
import '../../../shared/components/glassSurface.css'

/* Category groups get the same tinted glass panels as the desktop
   workspace sections; search results and Planning & Setup take the
   neutral panel. */
const PANEL_CLASS = {
  planning: 'glass-panel glass-panel--planning',
  materials: 'glass-panel glass-panel--materials',
  assessment: 'glass-panel glass-panel--assessment',
}

/**
 * The studios this teacher may open AND that are on offer at all.
 *
 * Permission ("may this teacher open it") and availability ("is it offered
 * at all") are separate questions; both narrow the same list, so neither the
 * phone dashboard nor the tools screen's search can surface a withdrawn
 * studio.
 *
 * The live dashboard sits behind ProtectedRoute(requiredRole="teacher");
 * the only signed-out visitor is the mock-data preview page, which should
 * still show the full registry. Signed-in non-teachers keep the filter.
 */
export function usePermittedStudios() {
  const auth = useAuth() || {}
  const isTeacher = auth.currentUser ? auth.isTeacher : true
  const { filterEntries } = useStudioAvailability({ isAdmin: auth.isAdmin === true })
  return useMemo(
    () => filterEntries(filterStudiosByPermission(TEACHER_STUDIOS, { isTeacher }), 'route'),
    [isTeacher, filterEntries],
  )
}

/** Every category, in registry order, with the permitted studios in it. */
export function groupStudiosByCategory(studios, categories = STUDIO_CATEGORIES) {
  return categories.map((c) => ({ ...c, studios: studios.filter((s) => s.category === c.id) }))
}

/**
 * Tinted glass panels of two-column StudioCards, one panel per group — the
 * "All Teacher Tools" layout. The phone dashboard and the full-screen tools
 * screen both render THIS, so a tool looks the same wherever a teacher
 * meets it. Empty groups are skipped.
 */
export default function StudioGroupPanels({ groups, savedCounts = null, warnings = [], loading = false }) {
  const { studioLocked } = usePlanLocks()
  const warningSet = useMemo(() => new Set(warnings), [warnings])
  return groups.filter((g) => g.studios.length > 0).map((group) => (
    <section
      key={group.id}
      aria-label={group.label}
      className={`tdv2m-tools-panel ${PANEL_CLASS[group.id] || 'glass-panel'}`}
    >
      <h2 className={`tdv2-eyebrow tdv2m-tools-group tone-${group.id}`}>{group.label}</h2>
      <div className="tdv2m-tool-grid">
        {group.studios.map((studio) => (
          <StudioCard
            key={studio.id}
            studio={studio}
            badge={resolveBadge(studio, savedCounts, { warnings: warningSet })}
            pending={loading && badgeIsPending(studio, savedCounts)}
            locked={studioLocked(studio)}
            compact
          />
        ))}
      </div>
    </section>
  ))
}
