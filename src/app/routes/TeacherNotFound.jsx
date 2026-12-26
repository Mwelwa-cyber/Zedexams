import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import NewerPageNote from '../../shared/components/NewerPageNote'
import SeoHelmet from '../../shared/components/SeoHelmet'
import { capture } from '../../utils/analytics'

/** "Page not found" for an unknown /teacher address, drawn inside the shell. */
export default function TeacherNotFound() {
  const { pathname, search } = useLocation()

  // The same event the full-page NotFound records, so a dead link still counts.
  useEffect(() => {
    capture('route_not_found', {
      path: `${pathname}${search}`,
      from: typeof document !== 'undefined' ? document.referrer : '',
      role: 'teacher',
    })
  }, [pathname, search])

  const link = {
    border: '1px solid var(--zt-line)',
    color: 'var(--zt-text)',
    background: 'var(--zt-card)',
  }

  return (
    <div className="mx-auto max-w-lg py-10 text-center">
      <SeoHelmet title="Page not found" path={pathname} noIndex />
      <h1 className="text-xl font-black" style={{ color: 'var(--zt-text)' }}>We could not find that page</h1>
      <p className="mt-2 text-sm" style={{ color: 'var(--zt-text-muted)' }}>
        The link may be old, or the page has moved. Your saved work is in My Library.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Link to="/teacher" className="inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-bold" style={link}>Teacher home</Link>
        <Link to="/teacher/library" className="inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-bold" style={link}>My Library</Link>
      </div>
      <div style={{ color: 'var(--zt-text)' }}><NewerPageNote /></div>
    </div>
  )
}
