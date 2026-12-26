import { createPortal } from 'react-dom'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { leaveApp } from '../../../utils/leaveApp'

/** Over everything else, in an app too old to go on working (AndroidUpdateBanner). The phone's Back leaves the app.
 * On <body>, not in the page's strips: those lie below the headers, the full-screen pages and the windows. */
export default function MustUpdatePage({ link }) {
  useBackHandler(true, () => { leaveApp() }, { overlay: true })
  return createPortal(
    <div
      role="dialog" aria-modal="true" aria-labelledby="must-update-title"
      className="fixed inset-0 z-[10001] flex flex-col items-center justify-center overflow-y-auto theme-bg theme-text font-body p-6 text-center"
    >
      <img src="/zedexams-app-icon.jpg" alt="" className="h-20 w-20 rounded-2xl" />
      <h1 id="must-update-title" className="mt-5 text-2xl font-extrabold">Please update ZedExams</h1>
      <p className="mt-2 max-w-xs text-base font-semibold">This version is too old to use. The update is free on Google Play, and your work is safe.</p>
      <a
        href={link} target="_blank" rel="noopener noreferrer"
        className="mt-6 inline-flex min-h-[52px] w-full max-w-xs items-center justify-center rounded-2xl px-6 text-base font-extrabold"
        style={{ background: 'var(--lhx-action, #c2410c)', color: 'var(--lhx-action-ink, #fff)' }}
      >
        Update on Google Play
      </a>
    </div>,
    document.body,
  )
}
