/**
 * StudioReportButton — "Report a problem" inside every teacher studio
 * (operator ask, 2026-12-21). One tap opens a small menu with WhatsApp and
 * Email; both are pre-filled with the studio and page (studioReportCore), so
 * the report says where the problem is. The teacher sends it themselves from
 * WhatsApp or their mail app. For every teacher, free included.
 *
 * Renders nothing on pages that are not a studio (the dashboard, Help &
 * Support, settings), where Help & Support is one tap away already.
 *
 * `compact` is the phone header's icon-only button; otherwise it is the
 * labelled button in the desktop top bar.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Flag, Mail, MessageCircle } from 'lucide-react'
import { buildStudioReportLinks, studioNameForPath } from '../utils/studioReportCore.js'

export default function StudioReportButton({ supportEmail, compact = false, className = '' }) {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return undefined
    function onDown(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    function onKey(e) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!studioNameForPath(pathname)) return null
  const { studio, whatsappUrl, mailtoUrl } = buildStudioReportLinks({ pathname, supportEmail })

  const itemStyle = {
    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
    color: 'var(--zt-text, #1f2937)', textDecoration: 'none', fontSize: 14, fontWeight: 700,
  }

  return (
    <div ref={ref} className={`relative flex-shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Report a problem in the ${studio}`}
        className={compact ? 'tdv2m-iconbtn' : 'flex items-center gap-1.5 rounded-xl border-2 font-bold transition-colors'}
        style={compact ? undefined : {
          background: 'var(--zt-card)', borderColor: 'var(--zt-card-border)', color: 'var(--zt-text)',
          padding: '0 12px', height: 40, fontSize: 13.5,
        }}
      >
        <Flag size={compact ? 20 : 16} strokeWidth={1.9} aria-hidden="true" />
        {compact ? null : <span>Report a problem</span>}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Report a problem"
          className="absolute right-0 mt-2 w-64 rounded-xl border-2 shadow-elev-xl overflow-hidden z-50"
          style={{ background: 'var(--zt-card, #fff)', borderColor: 'var(--zt-card-border, #e5e7eb)' }}
        >
          <p style={{ margin: 0, padding: '10px 14px', fontSize: 12.5, color: 'var(--zt-text-muted, #6b7280)' }}>
            Tell us what went wrong in the {studio}. We get the page with your message.
          </p>
          <a role="menuitem" href={whatsappUrl} target="_blank" rel="noopener noreferrer"
            style={itemStyle} onClick={() => setOpen(false)}>
            <MessageCircle size={18} aria-hidden="true" /> Report on WhatsApp
          </a>
          <a role="menuitem" href={mailtoUrl} style={itemStyle} onClick={() => setOpen(false)}>
            <Mail size={18} aria-hidden="true" /> Report by email
          </a>
        </div>
      ) : null}
    </div>
  )
}
