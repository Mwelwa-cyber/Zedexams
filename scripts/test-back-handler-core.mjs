#!/usr/bin/env node
/**
 * The Android back registry (src/shared/utils/backHandlerCore.js): who is
 * offered a back press, in what order, and what happens when a dialog will
 * not close. Fake DOM — the rules are the subject, not a browser.
 */
import assert from 'node:assert/strict'
import {
  registerBackHandler, handleBackPress, findTopDialog, findOpenPopupTrigger,
  POPUP_TRIGGER_SELECTOR, __resetBackHandlers,
} from '../src/shared/utils/backHandlerCore.js'

let passed = 0
function test(name, fn) {
  __resetBackHandlers()
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

class FakeKeyboardEvent {
  constructor(type, init) { this.type = type; Object.assign(this, init) }
}

function fakeDialog({ attrs = {}, closesOnEscape = true, visible } = {}) {
  const el = {
    isConnected: true,
    events: [],
    getAttribute: (n) => (n in attrs ? attrs[n] : null),
    hasAttribute: (n) => n in attrs,
    contains: (other) => other === el,
    dispatchEvent(e) {
      el.events.push(e)
      if (closesOnEscape && e.key === 'Escape') el.isConnected = false
    },
  }
  if (visible !== undefined) el.checkVisibility = () => visible
  return el
}

function env(dialogs, { activeElement = null, popups = [] } = {}) {
  return {
    document: {
      activeElement,
      querySelectorAll: (sel) => (sel === POPUP_TRIGGER_SELECTOR
        ? popups.filter((p) => p.isConnected)
        : dialogs.filter((d) => d.isConnected)),
    },
    window: { KeyboardEvent: FakeKeyboardEvent, getComputedStyle: () => ({}) },
  }
}

test('nothing registered, nothing open → not taken', () => {
  assert.equal(handleBackPress(env([])), false)
})

test('an open dialog is sent Escape and the press is taken', () => {
  const d = fakeDialog()
  assert.equal(handleBackPress(env([d])), true)
  assert.equal(d.events.length, 1)
  assert.equal(d.events[0].key, 'Escape')
  assert.equal(d.events[0].bubbles, true)
})

test('the LAST shown dialog is the one closed', () => {
  const under = fakeDialog()
  const top = fakeDialog()
  handleBackPress(env([under, top]))
  assert.equal(top.events.length, 1)
  assert.equal(under.events.length, 0)
})

test('hidden dialogs are skipped: aria-hidden, inert, hidden, checkVisibility', () => {
  const shown = fakeDialog()
  const list = [
    shown,
    fakeDialog({ attrs: { 'aria-hidden': 'true' } }),
    fakeDialog({ attrs: { inert: '' } }),
    fakeDialog({ attrs: { hidden: '' } }),
    fakeDialog({ visible: false }),
  ]
  const e = env(list)
  assert.equal(findTopDialog(e.document, e.window), shown)
})

test('a page handler is asked only when no dialog is open', () => {
  let asked = 0
  registerBackHandler(() => { asked += 1 })
  const d = fakeDialog()
  const e = env([d])
  assert.equal(handleBackPress(e), true)
  assert.equal(asked, 0, 'the dialog took the first press')
  assert.equal(handleBackPress(e), true)
  assert.equal(asked, 1, 'the page handler took the second')
})

test('an overlay handler outranks an open dialog', () => {
  let stayed = 0
  const d = fakeDialog({ closesOnEscape: false })
  registerBackHandler(() => { stayed += 1 }, { overlay: true })
  assert.equal(handleBackPress(env([d])), true)
  assert.equal(stayed, 1)
  assert.equal(d.events.length, 0)
})

test('a dialog that ignores Escape does not make back a dead button', () => {
  const stuck = fakeDialog({ closesOnEscape: false })
  const e = env([stuck])
  let asked = 0
  registerBackHandler(() => { asked += 1 })
  assert.equal(handleBackPress(e), true, 'first press: Escape tried')
  assert.equal(stuck.events.length, 1)
  assert.equal(handleBackPress(e), true, 'second press: falls to the page handler')
  assert.equal(stuck.events.length, 1, 'not sent Escape twice')
  assert.equal(asked, 1)
})

test('…and with no handler the second press is handed back to history', () => {
  const stuck = fakeDialog({ closesOnEscape: false })
  const e = env([stuck])
  assert.equal(handleBackPress(e), true)
  assert.equal(handleBackPress(e), false)
})

test('a NEW dialog after a stuck one is still closed', () => {
  const stuck = fakeDialog({ closesOnEscape: false })
  handleBackPress(env([stuck]))
  const fresh = fakeDialog()
  assert.equal(handleBackPress(env([stuck, fresh])), true)
  assert.equal(fresh.events.length, 1)
})

test('most recent handler first; false declines to the one before', () => {
  const order = []
  registerBackHandler(() => { order.push('first') })
  registerBackHandler(() => { order.push('second'); return false })
  assert.equal(handleBackPress(env([])), true)
  assert.deepEqual(order, ['second', 'first'])
})

test('every handler declining hands the press back', () => {
  registerBackHandler(() => false)
  assert.equal(handleBackPress(env([])), false)
})

test('a throwing handler does not swallow the press', () => {
  let asked = 0
  registerBackHandler(() => { asked += 1 })
  registerBackHandler(() => { throw new Error('boom') })
  assert.equal(handleBackPress(env([])), true)
  assert.equal(asked, 1)
})

test('the disposer removes exactly its own handler', () => {
  let a = 0
  let b = 0
  const offA = registerBackHandler(() => { a += 1 })
  registerBackHandler(() => { b += 1; return false })
  offA()
  offA()
  assert.equal(handleBackPress(env([])), false)
  assert.equal(a, 0)
  assert.equal(b, 1)
})

test('Escape is sent from the focused element when focus is inside the dialog', () => {
  const d = fakeDialog()
  const inner = { dispatchEvent(e) { inner.got = e; d.isConnected = false } }
  d.contains = (o) => o === inner
  handleBackPress(env([d], { activeElement: inner }))
  assert.equal(inner.got.key, 'Escape')
  assert.equal(d.events.length, 0)
})

test('no KeyboardEvent available → the dialog step is skipped, not thrown', () => {
  const d = fakeDialog()
  const e = env([d])
  e.window.KeyboardEvent = undefined
  assert.equal(handleBackPress(e), false)
})

// ── Pop-up menus ────────────────────────────────────────────────────────

function fakeTrigger({ attrs = {}, ...rest } = {}) {
  return fakeDialog({ attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'true', ...attrs }, ...rest })
}

test('an open menu is sent Escape through its trigger and the press is taken', () => {
  const t = fakeTrigger()
  let page = 0
  registerBackHandler(() => { page += 1 })
  assert.equal(handleBackPress(env([], { popups: [t] })), true)
  assert.equal(t.events[0].key, 'Escape')
  assert.equal(page, 0)
})

test('a menu is closed before the dialog under it; the next press closes the dialog', () => {
  const t = fakeTrigger()
  const d = fakeDialog()
  const e = env([d], { popups: [t] })
  assert.equal(handleBackPress(e), true)
  assert.equal(d.events.length, 0)
  assert.equal(handleBackPress(e), true)
  assert.equal(d.events.length, 1)
})

test('an overlay handler still outranks an open menu', () => {
  const t = fakeTrigger()
  let overlay = 0
  registerBackHandler(() => { overlay += 1 }, { overlay: true })
  assert.equal(handleBackPress(env([], { popups: [t] })), true)
  assert.equal(overlay, 1)
  assert.equal(t.events.length, 0)
})

test('a menu that ignores Escape does not make back a dead button', () => {
  const t = fakeTrigger({ closesOnEscape: false })
  let page = 0
  registerBackHandler(() => { page += 1 })
  const e = env([], { popups: [t] })
  assert.equal(handleBackPress(e), true)
  assert.equal(page, 0)
  assert.equal(handleBackPress(e), true)
  assert.equal(page, 1)
  assert.equal(t.events.length, 1)
})

test('a hidden trigger and aria-haspopup="false" are not open menus', () => {
  const hidden = fakeTrigger({ visible: false })
  const not = fakeTrigger({ attrs: { 'aria-haspopup': 'false' } })
  const e = env([], { popups: [hidden, not] })
  assert.equal(findOpenPopupTrigger(e.document, e.window), null)
  assert.equal(handleBackPress(e), false)
})

test('the selector needs BOTH attributes, so an open accordion is not a menu', () => {
  assert.equal(POPUP_TRIGGER_SELECTOR, '[aria-haspopup][aria-expanded="true"]')
})

console.log(`\nback-handler core: ${passed} passed`)
