// src/features/notes/components/NoteImage.jsx
//
// <img> for a note picture. In the Android app a picture newer than the app
// build is not in the app's bundled files, so it falls back to the live site.
// See ../lib/noteImageCore.js.
import { useState } from 'react'
import { isNativePlatform, SITE_ORIGIN } from '../../../utils/runtime'
import { noteImageSources } from '../lib/noteImageCore'

export default function NoteImage({ src, onError, ...rest }) {
  const { src: first, fallback } = noteImageSources(src, { native: isNativePlatform(), origin: SITE_ORIGIN })
  // Remember which source failed, so a new `src` starts again from its own first choice.
  const [failed, setFailed] = useState(null)
  const current = fallback && failed === first ? fallback : first
  return (
    <img
      {...rest}
      src={current}
      onError={(e) => {
        if (fallback && current === first) { setFailed(first); return }
        onError?.(e)
      }}
    />
  )
}
