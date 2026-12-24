/**
 * PageOutline: what a learner page shows while its own code is downloading.
 *
 * On a slow connection that takes seconds, and the page used to be blank under
 * a 2px line. This is the shape of a learner page in grey blocks (a title, then
 * cards) and the words "Loading…", inside the menu, which stays usable.
 *
 * Held back about 200ms, so moving between tabs that are already on the phone
 * shows nothing.
 */
import Skeleton from '../../../shared/components/Skeleton'
import useDelayedFlag from '../../../shared/hooks/useDelayedFlag'

export default function PageOutline() {
  const show = useDelayedFlag(true)
  if (!show) return null
  return (
    <div className="lhx-stack" role="status" aria-live="polite" aria-busy="true">
      <p className="lhx-page-sub" style={{ fontWeight: 800 }}>Loading…</p>
      <Skeleton className="lhx-skel" height={92} style={{ borderRadius: 22 }} />
      <Skeleton className="lhx-skel" height={150} index={1} style={{ borderRadius: 22 }} />
      <Skeleton className="lhx-skel" height={110} index={2} style={{ borderRadius: 22 }} />
    </div>
  )
}
