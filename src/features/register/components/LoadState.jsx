/**
 * What a class surface shows while it loads and when it could not: the same
 * two answers on the class page, Attendance, Reports and Progress. A slow
 * connection is told it is still working, and a failure always has a button.
 */

import useStillLoading from '../hooks/useStillLoading'
import Button from '../../../shared/components/Button'

/** `children` are the skeleton blocks. */
export function StillLoading({ children }) {
  const slow = useStillLoading(true)
  return (
    <div className="space-y-3" aria-busy="true">
      {children}
      <p role="status" className="theme-text-muted text-xs">
        {slow ? 'Still loading. This can take a while on a slow connection.' : ''}
      </p>
    </div>
  )
}

export function LoadFailed({ title, note = 'Check your internet connection, then try again.', onRetry, children }) {
  return (
    <div role="alert" className="theme-card border border-red-300 rounded-radius-md p-6 text-center space-y-3">
      <div>
        <p className="theme-text font-black">{title}</p>
        <p className="theme-text-muted text-sm mt-1">{note}</p>
      </div>
      <Button type="button" onClick={onRetry} className="min-h-[44px]">Try again</Button>
      {children && <div>{children}</div>}
    </div>
  )
}
