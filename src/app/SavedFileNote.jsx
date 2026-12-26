/**
 * SavedFileNote — in the Android app, says "Saved to Downloads" after any file
 * is saved, with Open and Share. The website's browser has its own message.
 */
import { Suspense, lazy, useEffect, useState } from 'react'
import { isNativePlatform } from '../utils/runtime'
import { onSavedFile } from '../utils/savedFile.js'

const SavedFileCard = lazy(() => import('./SavedFileCard'))

export default function SavedFileNote() {
  const [saved, setSaved] = useState(null)
  useEffect(() => {
    if (!isNativePlatform()) return undefined
    let n = 0
    return onSavedFile((file) => setSaved({ ...file, key: (n += 1) }))
  }, [])
  if (!saved) return null
  return <Suspense fallback={null}><SavedFileCard key={saved.key} file={saved} onClose={() => setSaved(null)} /></Suspense>
}
