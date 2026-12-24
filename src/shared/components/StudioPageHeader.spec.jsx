/**
 * The studio header on a phone: title, icon and button share one row, so on
 * the narrowest ones the icon goes, or it covers the end of the title. jsdom
 * has no boxes, so the stylesheet's own rule is what is asserted.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/shared/components/studioPageHeader.css', 'utf8')

describe('StudioPageHeader on a phone', () => {
  it('gives the icon’s room to the title on the narrowest phones', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 359px)'))
    expect(narrow).toMatch(/\.studio-page-header__icon \{ display: none; \}/)
  })
})
