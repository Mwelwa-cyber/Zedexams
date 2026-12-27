import { useEffect, useState } from 'react'
import { appKeepsFiles, isStorageFile, keepShownPicture, keptFile } from '../utils/appFileStore'

/**
 * An <img> for an uploaded picture. In the Android app it shows the copy the
 * app kept, or loads the picture and keeps it (see appFileStore.js). On the
 * website, and for any other address, it is a plain <img>.
 *
 * `keepAs`: the name to keep it under, when its address can change.
 */
export default function KeptImage({ src, keepAs, ...rest }) {
  if (!appKeepsFiles() || !isStorageFile(src)) return <img src={src} {...rest} />
  // `key`: a new picture starts again from "is it on this phone?".
  return <AppImage key={src} src={src} name={keepAs || src} {...rest} />
}

function AppImage({ src, name, onLoad, onError, ...rest }) {
  // Nothing is asked for until the phone has said whether it holds a copy.
  const [shown, setShown] = useState({ url: undefined, readable: false })

  useEffect(() => {
    let alive = true
    let copy = null
    keptFile(name).then((kept) => {
      if (!alive) return
      if (kept) copy = URL.createObjectURL(kept.blob)
      setShown(copy ? { url: copy, readable: false } : { url: src, readable: true })
    })
    return () => {
      alive = false
      if (copy) URL.revokeObjectURL(copy)
    }
  }, [src, name])

  return (
    <img
      {...rest}
      // Asked for this way, the picture can be read again and kept.
      crossOrigin={shown.readable ? 'anonymous' : undefined}
      src={shown.url}
      onLoad={(event) => {
        if (shown.readable) void keepShownPicture(src, name)
        onLoad?.(event)
      }}
      onError={(event) => {
        // A copy that will not draw, or a picture that may be shown but not
        // read: ask once more the ordinary way before calling it missing.
        if (shown.readable || shown.url !== src) { setShown({ url: src, readable: false }); return }
        onError?.(event)
      }}
    />
  )
}
