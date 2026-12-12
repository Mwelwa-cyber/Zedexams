/**
 * A pending-count pill for an admin nav item — the sidebar, the mobile drawer
 * and the page tab row all draw the same one, so a count reads the same
 * wherever the admin meets it. Renders nothing for zero or a missing count.
 */
export default function NavBadge({ count, className = 'ml-auto' }) {
  if (!count) return null
  return (
    <span
      className={`${className} inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-[10px] font-black`}
      style={{ background: '#D97757', color: '#fff', border: '2px solid #0F1B2D', boxShadow: '0 2px 0 #0F1B2D' }}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
