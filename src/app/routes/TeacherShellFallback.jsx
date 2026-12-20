import useDelayedFlag from '../../shared/hooks/useDelayedFlag'

/** After this long, the placeholder also says in words what is happening. */
export const TEACHER_SHELL_SLOW_MS = 1500

/**
 * What a teacher sees while the teacher area's own code (TeacherLayout — the
 * sidebar, top bar and page well) is still downloading.
 *
 * Before this, that wait fell through to App.jsx's route fallback, a 2px line
 * at the top of an otherwise empty page — on a slow connection, or on the first
 * visit after a new release, the Record of Work studio sat on a blank
 * light-blue screen for many seconds. This draws the outline of the shell in
 * the theme's placeholder colour instead, and after TEACHER_SHELL_SLOW_MS adds
 * a plain "Loading your workspace…" line.
 *
 * Deliberately light, because the route table that mounts it is part of the
 * entry chunk: no icons, no dashboard stylesheet, only tokens and the shared
 * `.zx-sk` placeholder class. It also carries NO `data-teacher-shell` marker —
 * teacherRoutes.spec.jsx keys "this page is inside the shell" on that marker,
 * and a placeholder must not be able to satisfy it.
 *
 * Like PageLoader, nothing at all is painted for a load that finishes within
 * the shared ~200 ms delay, so a warm navigation does not flash a skeleton.
 */
export default function TeacherShellFallback() {
  const visible = useDelayedFlag(true)
  const slow = useDelayedFlag(true, { delay: TEACHER_SHELL_SLOW_MS })
  if (!visible) return null

  return (
    <div
      className="studio-theme theme-bg min-h-screen flex"
      data-testid="teacher-shell-loading"
      aria-busy="true"
    >
      <div
        className="hidden md:flex flex-col gap-3 p-5 w-[264px] shrink-0 border-r theme-border"
        aria-hidden="true"
      >
        <div className="zx-sk" style={{ height: 36, width: 140, borderRadius: 10, marginBottom: 12 }} />
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="zx-sk"
            style={{ height: 28, borderRadius: 10, '--zx-delay': `calc(var(--load-stagger) * ${i})` }}
          />
        ))}
      </div>
      <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 pt-[calc(5rem+env(safe-area-inset-top))] md:pt-8">
        <div className="max-w-5xl mx-auto space-y-5" aria-hidden="true">
          <div className="zx-sk" style={{ height: 18, width: 160, borderRadius: 10 }} />
          <div className="zx-sk" style={{ height: 34, width: '60%', borderRadius: 10 }} />
          <div className="zx-sk" style={{ height: 160, borderRadius: 16 }} />
          <div className="zx-sk" style={{ height: 220, borderRadius: 16 }} />
        </div>
        {slow && (
          <p
            role="status"
            aria-live="polite"
            className="text-center font-bold text-sm mt-6"
            style={{ color: 'var(--zt-text-muted)' }}
          >
            Loading your workspace…
          </p>
        )}
      </main>
    </div>
  )
}
