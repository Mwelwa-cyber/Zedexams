// src/features/notes/lib/notesFonts.js
//
// The web fonts notes.css names (Instrument Serif, IBM Plex, Lora), loaded as a
// <link> and not as an @import inside notes.css. A failed @import makes the
// browser treat the whole stylesheet as failed, Vite then refuses the page's
// code, and /notes showed the error card on any phone that could not reach
// Google Fonts: offline, or online with the font host blocked. A <link> that
// fails only leaves the fallback faces (Georgia, system-ui).
//
// The service worker keeps the sheet and the font files once they have loaded.
// Same pattern as features/dashboardV2/lib/dashboardFonts.js. Safe to call often.

const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=IBM+Plex+Sans:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500&family=Lora:ital,wght@0,400;0,500;0,600;1,400&display=swap'

export function ensureNotesFonts() {
  if (typeof document === 'undefined') return
  if (document.querySelector('link[data-notes-fonts]')) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = FONT_HREF
  link.setAttribute('data-notes-fonts', '')
  document.head.appendChild(link)
}
