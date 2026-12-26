// src/features/notes/components/NoteImage.jsx
//
// <img> for a note picture. In the Android app a picture newer than the app
// build is not in the app's bundled files, so it falls back to the live site,
// and without internet to the copy kept when the note was saved.
// See ../lib/noteImageCore.js and ../lib/notePictures.js.
import { useEffect, useState } from 'react'
import { isNativePlatform, SITE_ORIGIN } from '../../../utils/runtime'
import { bundledNotePath, noteImageSources } from '../lib/noteImageCore'
import { keptNotePicture } from '../lib/notePictures'

export default function NoteImage({ src, onError, ...rest }) {
  const { src: first, fallback } = noteImageSources(src, { native: isNativePlatform(), origin: SITE_ORIGIN })
  // Remember which source failed, so a new `src` starts again from its own first choice.
  const [failed, setFailed] = useState(null)
  const [kept, setKept] = useState(null) // { of: src, url }
  useEffect(() => () => { if (kept) URL.revokeObjectURL(kept.url) }, [kept])
  const keptUrl = kept?.of === src ? kept.url : null
  const current = keptUrl || (fallback && failed === first ? fallback : first)
  return (
    <img
      {...rest}
      src={current}
      onError={(e) => {
        if (fallback && current === first) { setFailed(first); return }
        if (!fallback || current !== fallback) { onError?.(e); return }
        const target = e.currentTarget
        keptNotePicture(bundledNotePath(src, SITE_ORIGIN)).then((url) => {
          if (url) setKept({ of: src, url })
          else onError?.({ ...e, currentTarget: target, target })
        })
      }}
    />
  )
}
