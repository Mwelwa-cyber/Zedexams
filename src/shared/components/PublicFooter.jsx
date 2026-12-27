import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { getRoleLandingPath } from '../../utils/navigation'
import { HELPER_WHATSAPP_NUMBER, SUPPORT_WHATSAPP_NUMBER } from '../utils/whatsAppHelpCore.js'
import Icon from './Icon'
import Logo from './Logo'
import { Mail, Send } from './icons'

const SUPPORT_EMAIL = 'support@zedexams.com'
const LINK = 'inline-flex min-h-[44px] items-center gap-2 text-left [overflow-wrap:anywhere] hover:theme-text hover:underline'

const PAGES = [
  ['/papers', 'ECZ past papers'],
  ['/timetable', 'Exam timetable'],
  ['/games', 'Games'],
  ['/pricing', 'Pricing'],
  ['/teachers', 'For teachers'],
  ['/blog', 'Blog'],
  ['/company', 'Meet our AI team'],
]
const SAFETY = [
  ['/child-safety', 'Child safety'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms & Conditions'],
  ['/preferences', 'Privacy preferences'],
  ['/delete-account', 'Delete account'],
  ['/status', 'Service Status'],
]

/** Brand mark for WhatsApp; the shared icon set has none. */
function WhatsAppIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className="shrink-0">
      <path d="M19.05 4.91A10.05 10.05 0 0 0 12.04 2C6.5 2 2 6.5 2 12.04c0 1.77.46 3.5 1.34 5.02L2 22l5.07-1.32a10.05 10.05 0 0 0 4.97 1.27h.01c5.54 0 10.04-4.5 10.04-10.04a9.96 9.96 0 0 0-3.04-7.0ZM12.05 20.27h-.01a8.34 8.34 0 0 1-4.25-1.16l-.3-.18-3.01.79.81-2.94-.2-.31a8.32 8.32 0 0 1-1.27-4.43c0-4.6 3.74-8.34 8.35-8.34 2.23 0 4.32.87 5.9 2.45a8.27 8.27 0 0 1 2.44 5.9c0 4.61-3.75 8.35-8.34 8.35Zm4.58-6.24c-.25-.13-1.49-.74-1.72-.82-.23-.08-.4-.13-.57.13-.17.25-.65.82-.79.99-.15.17-.29.19-.54.06-.25-.13-1.06-.39-2.02-1.25-.74-.66-1.24-1.47-1.39-1.72-.15-.25-.02-.39.11-.51.11-.11.25-.29.38-.43.13-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.13-.57-1.37-.78-1.87-.21-.49-.42-.43-.57-.44h-.49c-.17 0-.43.06-.65.31-.22.25-.86.84-.86 2.06 0 1.21.88 2.38 1 2.55.13.17 1.74 2.66 4.22 3.73.59.25 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.49-.61 1.7-1.2.21-.59.21-1.09.15-1.2-.06-.11-.23-.17-.48-.3Z" />
    </svg>
  )
}

function Column({ title, links, children }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 font-display text-sm font-black uppercase tracking-wider theme-text">{title}</p>
      <ul className="text-sm theme-text-muted">
        {links?.map(([to, label]) => (
          <li key={to}><Link to={to} className={LINK}>{label}</Link></li>
        ))}
        {children}
      </ul>
    </div>
  )
}

/**
 * The foot of every public page. `children` go above the links (the home
 * page's newsletter box); `onContact` adds a "Contact form" button for a page
 * that can open the form. `person` keeps the WhatsApp number a person reads
 * (the safety and legal pages); a signed-in learner always gets that one.
 */
export default function PublicFooter({ children, onContact, person = false }) {
  const { currentUser, userProfile } = useAuth()
  // Nothing about the teacher side for a signed-in learner, as in PublicHeader.
  const learner = !!currentUser && getRoleLandingPath(userProfile, '/') === '/dashboard'
  const [number, shown] = person || learner
    ? [SUPPORT_WHATSAPP_NUMBER, '0977 740 465']
    : [HELPER_WHATSAPP_NUMBER, '0973 384 005']
  const pages = currentUser
    ? PAGES.filter(([to]) => !(learner && to === '/teachers'))
    : [...PAGES, ['/register', 'Create a free account'], ['/login', 'Sign in']]
  return (
    <footer className="border-t theme-border">
      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
        {children && <div className="mb-10">{children}</div>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-x-4 gap-y-8 lg:grid-cols-4">
          <div className="col-span-full lg:col-span-1">
            <Logo size="sm" />
            <p className="mt-3 max-w-xs text-sm theme-text-muted">
              {learner
                ? 'Past papers, notes and games for Grade 7 learners. Made in Zambia.'
                : 'Past papers, notes and games for Grade 7 learners, and planning and test tools for teachers. Made in Zambia.'}
            </p>
          </div>
          <Column title="Pages" links={pages} />
          <Column title="Safety and rules" links={SAFETY} />
          <div className="col-span-full lg:col-span-1">
            <Column title="Talk to us">
              <li>
                <a href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer" className={LINK}>
                  <WhatsAppIcon /> WhatsApp {shown}
                </a>
              </li>
              <li>
                <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>
                  <Icon as={Mail} size="sm" /> {SUPPORT_EMAIL}
                </a>
              </li>
              {onContact && (
                <li>
                  <button type="button" onClick={onContact} className={LINK}>
                    <Icon as={Send} size="sm" /> Contact form
                  </button>
                </li>
              )}
            </Column>
          </div>
        </div>
        <p className="mt-8 border-t pt-6 text-xs theme-text-muted theme-border">
          © {new Date().getFullYear()} ZedExams. All rights reserved.
        </p>
      </div>
    </footer>
  )
}
