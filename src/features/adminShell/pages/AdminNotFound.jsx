import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { capture } from '../../../utils/analytics'

/** "Page not found" for an unknown /admin address, drawn inside the shell. */
export default function AdminNotFound() {
  const { pathname, search } = useLocation()

  // The same event the full-page NotFound records, so a dead link still counts.
  useEffect(() => {
    capture('route_not_found', {
      path: `${pathname}${search}`,
      from: typeof document !== 'undefined' ? document.referrer : '',
      role: 'admin',
    })
  }, [pathname, search])

  return (
    <div className="mx-auto max-w-lg py-10 text-center">
      <SeoHelmet title="Page not found" path={pathname} noIndex />
      <h1 className="text-xl font-black theme-text">We could not find that page</h1>
      <p className="mt-2 text-sm theme-text-muted">The link may be old, or the page has moved. Everything is in the menu.</p>
      <Link to="/admin" className="admin-game-btn-primary mt-5 inline-flex min-h-[44px] items-center px-5 text-sm font-bold">
        Go to dashboard
      </Link>
    </div>
  )
}
