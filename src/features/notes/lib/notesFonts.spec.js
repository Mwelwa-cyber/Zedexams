import { afterEach, describe, expect, it } from 'vitest'
import { ensureNotesFonts } from './notesFonts'

afterEach(() => { document.head.innerHTML = '' })

describe('ensureNotesFonts', () => {
  it('adds the notes fonts as one stylesheet link, however often it is called', () => {
    ensureNotesFonts()
    ensureNotesFonts()
    const links = document.head.querySelectorAll('link[data-notes-fonts]')
    expect(links).toHaveLength(1)
    expect(links[0].rel).toBe('stylesheet')
    for (const face of ['Instrument+Serif', 'IBM+Plex+Sans', 'IBM+Plex+Mono', 'Lora']) {
      expect(links[0].href).toContain(face)
    }
  })
})
