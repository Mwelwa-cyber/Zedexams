import { useEffect, useRef, useState } from 'react'
import { fetchSmallPicture } from '../services/bookApi'

/** The cover, or a unit's small picture. It comes when it is about to be seen, and leaves its space until then. */
export default function BookPicture({ bookId, name, className = '' }) {
  const box = useRef(null)
  const [url, setUrl] = useState('')

  useEffect(() => {
    let live = true
    setUrl('')
    const load = () => fetchSmallPicture(bookId, name).then((u) => { if (live) setUrl(u) }, () => {})
    if (typeof IntersectionObserver === 'undefined') { load(); return () => { live = false } }
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); load() }
    }, { rootMargin: '200px' })
    seen.observe(box.current)
    return () => { live = false; seen.disconnect() }
  }, [bookId, name])

  return (
    <span ref={box} className={`tbk-pic ${className}`} aria-hidden="true">
      {url ? <img src={url} alt="" draggable="false" /> : null}
    </span>
  )
}
