import { useEffect, useState } from 'react'
import { useBackClosesPopup } from '../hooks/useBackHandler'
import { smallNotePicture } from '../utils/smallNotePicture'
import KeptImage from './KeptImage'

// Wraps an <img> with a click-to-zoom lightbox. Used for question and passage
// illustrations where students need to read fine details (maps, diagrams).
//
// Props:
//   src        — image URL
//   alt        — accessible label
//   className  — applied to the inline (non-zoomed) image
//   wrapperClassName — applied to the inline button wrapper
//   fallbackText — caption shown when the image fails to load (e.g. the
//                  question's diagramText). Prevents the broken-icon UX when
//                  a Storage URL 404s or a stale blob: URL slipped through.
//   priority   — when true (the question/passage image the learner is
//                  actively looking at), load eagerly with a high fetch
//                  priority instead of `loading="lazy"`. Lazy-loading the
//                  primary on-screen illustration just delays the very
//                  content the learner is waiting on.
export default function ZoomableImage({ src: written, alt, className = '', wrapperClassName = '', fallbackText = '', priority = false }) {
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  // A note picture is asked for at its small copy first, then as it was written.
  const [noSmall, setNoSmall] = useState(null)
  const src = noSmall === written ? written : smallNotePicture(written)
  const onImageError = () => {
    if (src !== written) { setNoSmall(written); return }
    setFailed(true)
    setOpen(false)
  }
  useBackClosesPopup(open)

  // Reset the failure state when the src changes so a corrected URL gets a
  // fresh load attempt instead of staying stuck on the placeholder.
  useEffect(() => {
    setFailed(false)
  }, [written])

  useEffect(() => {
    if (!open) return
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  if (!src) return null

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt || 'Image unavailable'}
        className="theme-border theme-bg-subtle theme-text-muted flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center"
      >
        <span aria-hidden="true" className="text-3xl">🖼️</span>
        <span className="text-sm font-bold">Image unavailable</span>
        {fallbackText && (
          <p className="text-xs font-bold leading-relaxed">{fallbackText}</p>
        )}
      </div>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open ${alt || 'image'} full size`}
        className={`group block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left ${wrapperClassName}`}
      >
        <KeptImage
          src={src}
          alt={alt}
          className={className}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          onError={onImageError}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt || 'Image preview'}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={event => {
              event.stopPropagation()
              setOpen(false)
            }}
            aria-label="Close image preview"
            className="absolute right-4 top-4 z-10 rounded-full bg-white/90 px-3 py-1.5 text-sm font-bold text-slate-900 shadow hover:bg-white"
          >
            Close ✕
          </button>
          <KeptImage
            src={src}
            alt={alt}
            onClick={event => event.stopPropagation()}
            onError={onImageError}
            className="max-h-[92vh] max-w-[92vw] cursor-zoom-out object-contain"
          />
        </div>
      )}
    </>
  )
}
