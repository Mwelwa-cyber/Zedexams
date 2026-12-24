/**
 * A pending-count pill for an admin nav item — the sidebar, the mobile drawer
 * and the page tab row all draw the same one, so a count reads the same
 * wherever the admin meets it. Renders nothing for zero or a missing count.
 *
 * Colours come from `.adm-badge` in adminShell.css (theme tokens), which also
 * inverts the pill where its row is itself accent-filled. `urgent` is red.
 */
export default function NavBadge({ count, urgent = false }) {
  if (!count) return null
  return <span className={urgent ? 'adm-badge is-urgent' : 'adm-badge'}>{count > 99 ? '99+' : count}</span>
}
