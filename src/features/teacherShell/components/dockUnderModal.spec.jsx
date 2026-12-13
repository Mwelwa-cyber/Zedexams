import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

// The floating mobile dock is position:fixed at z-index 70. A full-screen
// modal (fixed inset-0, z-50) sits below it, so the dock paints over the
// modal's bottom action bar and covers its confirm button — seen on the
// learner-review screen on a phone. The dock must get out of the way of any
// full-screen modal, but NOT for the always-mounted navigation drawer, which
// carries aria-modal even while closed.

// vitest runs from the repo root.
const css = readFileSync('src/shared/styles/dashboardV2.css', 'utf8')

const FULL_SCREEN_MODAL = '.fixed.inset-0[aria-modal="true"]'
const HIDE_RULE = /body:has\(\.fixed\.inset-0\[aria-modal="true"\]\)\s+\.tdv2m-dockbar\s*\{[^}]*pointer-events:\s*none/

describe('floating dock under a full-screen modal', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('the stylesheet hides the dock (and stops it taking taps) while one is open', () => {
    expect(css).toMatch(HIDE_RULE)
  })

  it('the selector matches a full-screen modal layer', () => {
    document.body.innerHTML = `
      <nav class="tdv2m-dockbar"></nav>
      <div class="fixed inset-0 z-50" role="dialog" aria-modal="true"></div>`
    expect(document.querySelector(`body:has(${FULL_SCREEN_MODAL}) .tdv2m-dockbar`)).not.toBeNull()
  })

  it('the selector ignores the always-mounted navigation drawer', () => {
    document.body.innerHTML = `
      <nav class="tdv2m-dockbar"></nav>
      <div class="tdv2m-drawer-root" aria-hidden="true">
        <div class="tdv2m-drawer" role="dialog" aria-modal="true"></div>
      </div>`
    expect(document.querySelector(`body:has(${FULL_SCREEN_MODAL}) .tdv2m-dockbar`)).toBeNull()
  })

  it('the selector does nothing when no modal is open', () => {
    document.body.innerHTML = '<nav class="tdv2m-dockbar"></nav>'
    expect(document.querySelector(`body:has(${FULL_SCREEN_MODAL}) .tdv2m-dockbar`)).toBeNull()
  })
})
