import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { canOpenInBrowser, openInBrowser } from '../../utils/openInBrowser'

/**
 * For a "page not found" screen in the Android app: a link from the website may
 * lead to a page newer than the installed app. Draws nothing on the website.
 */
export default function NewerPageNote() {
  const { pathname, search } = useLocation()
  const [failed, setFailed] = useState(false)
  if (!canOpenInBrowser()) return null
  return (
    <div className="mt-6 text-sm">
      <p>This page may be newer than your app.</p>
      <button
        type="button"
        className="inline-flex min-h-11 items-center px-3 font-bold underline"
        onClick={async () => setFailed(!await openInBrowser(`${pathname}${search}`))}
      >
        Open it in the browser
      </button>
      {failed && <p role="alert">The browser did not open. Update ZedExams on Google Play and try again.</p>}
    </div>
  )
}
