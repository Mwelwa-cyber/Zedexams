import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { getRoleLandingPath } from '../../utils/navigation'
import Button from './Button'
import Logo from './Logo'

/**
 * The top of every public page: logo, the links between public pages, and
 * either Sign in + Get started (visitor) or one button to the person's own
 * front page. `register` is where Get started goes, so a teacher page can open
 * sign-up as a teacher.
 */
const PAGES = [
  { to: '/papers', label: 'Past papers' },
  { to: '/games', label: 'Games' },
  // Five links do not fit on one line on the narrowest phones; Pricing is
  // also in the footer and on the pages that sell something.
  { to: '/pricing', label: 'Pricing', className: 'max-[359px]:hidden' },
  { to: '/teachers', label: 'For teachers' },
  { to: '/blog', label: 'Blog' },
]

function PageLinks({ className, learner }) {
  const { pathname } = useLocation()
  return (
    <nav aria-label="Pages" className={className}>
      {PAGES.filter(({ to }) => !(learner && to === '/teachers')).map(({ to, label, className: extra = '' }) => (
        <Link
          key={to}
          to={to}
          aria-current={pathname === to ? 'page' : undefined}
          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center whitespace-nowrap text-[13px] font-bold hover:underline sm:text-sm ${pathname === to ? 'theme-text underline underline-offset-4' : 'theme-text-muted'} ${extra}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}

export default function PublicHeader({ register = '/register' }) {
  const { currentUser, userProfile } = useAuth()
  const home = getRoleLandingPath(userProfile, '/')
  const isStaff = home === '/teacher' || home === '/admin'
  // The page for teachers opens nothing for a signed-in learner.
  const learner = !!currentUser && home === '/dashboard'
  return (
    <>
      <header className="safe-top sticky top-0 z-30 backdrop-blur-md bg-[color:var(--bg)]/85 border-b theme-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 sm:px-8">
          <Link to="/" aria-label="ZedExams home" className="flex shrink-0 items-center">
            <Logo size="sm" />
          </Link>
          <PageLinks learner={learner} className="hidden items-center gap-5 lg:flex" />
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-3">
            {currentUser ? (
              <Button as={Link} to={home} variant="secondary" size="sm" className="!min-h-[44px] shrink-0 whitespace-nowrap">
                {isStaff ? 'Dashboard' : 'Home'}
              </Button>
            ) : (
              <>
                <Button as={Link} to="/login" variant="ghost" size="sm" className="!min-h-[44px] shrink-0 whitespace-nowrap">
                  Sign in
                </Button>
                <Button as={Link} to={register} variant="primary" size="sm" className="!min-h-[44px] shrink-0 whitespace-nowrap">
                  Get started
                </Button>
              </>
            )}
          </div>
        </div>
      </header>
      {/* Phones and tablets: one row under the bar. It scrolls away with the
          page, so the fixed part stays small. */}
      <PageLinks learner={learner} className="flex items-center justify-between gap-1 border-b px-4 theme-border sm:justify-center sm:gap-8 lg:hidden" />
    </>
  )
}
