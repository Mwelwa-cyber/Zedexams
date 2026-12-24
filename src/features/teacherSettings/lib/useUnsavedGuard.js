import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { setPopGuard } from '../../../shared/utils/navHistoryCore.js'
import { isPlainInAppLinkClick, setActiveShellNavGuard } from '../../../shared/utils/shellNavGuardCore'

export const UNSAVED_SETTINGS_MESSAGE = 'You have changes that are not saved. Leave without saving?'

const pathOf = (href) => {
  try {
    const url = new URL(href, window.location.origin)
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}

// Asks before a settings page with unsaved changes is left. Four ways out:
//   • a link (the page's own, the menus') → caught on `window`, ahead of the
//     router and the shell, and asked in the page's dialog;
//   • the browser's or phone's back button → navHistoryCore.setPopGuard, and
//     the back-button registry in the Android app;
//   • a shell button that is not a link (Log out) → the shell's own gate, which
//     needs an answer at once, so window.confirm;
//   • closing or reloading the tab → the browser's own question.
//
// `goUp` is what the page's "Settings" arrow does; `backLinkRef` is that arrow.
export function useUnsavedGuard({ dirty, goUp, backLinkRef }) {
  const navigate = useNavigate()
  // The way out that was stopped, kept until the teacher answers. null = no dialog.
  const [pending, setPending] = useState(null)
  const clearPopRef = useRef(null)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const ask = useCallback((go) => setPending({ go }), [])

  useEffect(() => {
    if (!dirty) return undefined
    const onClick = (event) => {
      const anchor = event.target?.closest?.('a[href]')
      if (!anchor || anchor.hasAttribute('download')) return
      if (!isPlainInAppLinkClick(event, anchor, window.location.origin)) return
      const to = pathOf(anchor.href)
      if (!to || to.split(/[?#]/)[0] === window.location.pathname) return
      event.preventDefault()
      event.stopPropagation()
      ask(anchor === backLinkRef?.current ? goUp : () => navigate(to))
    }
    const onUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onUnload)
    const clearShell = setActiveShellNavGuard(
      () => !dirtyRef.current || window.confirm(UNSAVED_SETTINGS_MESSAGE),
    )
    const clearPop = setPopGuard((retry) => ask(retry))
    clearPopRef.current = clearPop
    return () => {
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onUnload)
      clearShell()
      clearPop()
    }
  }, [dirty, ask, goUp, navigate, backLinkRef])

  // Android app, page opened with nothing behind it: the fallback would leave
  // without a popstate. With history the pop guard above does the asking.
  useBackHandler(dirty, () => ask(goUp))

  const stay = useCallback(() => setPending(null), [])
  const leave = useCallback(() => {
    const go = pending?.go
    setPending(null)
    // The arrow may itself step back in history; it must not be asked again.
    clearPopRef.current?.()
    go?.()
  }, [pending])

  return { asking: pending != null, stay, leave }
}
