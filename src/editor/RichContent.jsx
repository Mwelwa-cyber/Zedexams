import { useState, useEffect } from 'react'
// Plain-text extraction lives in a pure, node-testable module. getRichPlainText
// is re-exported below so existing `import { getRichPlainText } from
// '../../editor/RichContent'` call sites keep working.
import { unwrapNestedTiptapDoc, getRichPlainText, optionPlainText } from './richPlainText.js'

function parseTiptapValue(value) {
  if (!value) return null
  if (typeof value === 'object' && value.type === 'doc') return unwrapNestedTiptapDoc(value)
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && parsed.type === 'doc') return unwrapNestedTiptapDoc(parsed)
    } catch { /* not JSON */ }
    return value  // return raw string for legacy rendering
  }
  return null
}

// Re-export so call sites can keep importing from this module.
export { getRichPlainText, optionPlainText }

export default function RichContent({ value, className = '', fallback = null }) {
  const [html, setHtml] = useState(null)

  useEffect(() => {
    if (!value) return
    const parsed = parseTiptapValue(value)
    if (!parsed) return

    // Cancelled on unmount / value change: the import resolves and the timer
    // fires asynchronously, and without this they ran against an unmounted
    // component (or, in tests, a torn-down jsdom — `document is not defined`).
    let cancelled = false
    let timer = null
    import('./utils/safeRender.js').then(({ toHTML, hydrateKatex }) => {
      if (cancelled) return
      const rendered = toHTML(parsed)
      if (rendered && rendered !== '<p></p>') {
        setHtml(rendered)
        // Hydrate after next paint so the DOM is ready
        timer = setTimeout(() => {
          if (cancelled) return
          const container = document.querySelector('[data-rich-content-pending]')
          if (container) {
            container.removeAttribute('data-rich-content-pending')
            hydrateKatex(container)
          }
        }, 0)
      }
    }).catch(() => {})
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [value])

  if (!value) return fallback

  if (!html) {
    // Shown until the renderer loads, and for good if it cannot. HTML loses its
    // tags here, or a slow phone reads "<p>…</p>" off the screen.
    const plain = optionPlainText(value)
    if (!plain) return fallback
    return <span className={`rich-content ${className}`.trim()}>{plain}</span>
  }

  return (
    <div
      className={`rich-content ${className}`.trim()}
      data-rich-content-pending=""
      dangerouslySetInnerHTML={{ __html: html }}
      ref={(el) => {
        if (el) {
          import('./utils/safeRender.js').then(({ hydrateKatex }) => {
            hydrateKatex(el)
          }).catch(() => {})
        }
      }}
    />
  )
}
