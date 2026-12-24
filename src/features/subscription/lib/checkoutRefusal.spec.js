import { describe, it, expect } from 'vitest'
import { checkoutRefusalMessage, isUnclearPaymentStart } from './checkoutRefusal'

const MESSAGE =
  'Ask your parent or guardian to check their messages and approve your account.'

describe('checkoutRefusalMessage', () => {
  it('returns the server message for a permission-denied refusal', () => {
    expect(checkoutRefusalMessage({ code: 'permission-denied', message: MESSAGE })).toBe(MESSAGE)
    expect(checkoutRefusalMessage({ code: 'functions/permission-denied', message: MESSAGE })).toBe(MESSAGE)
  })

  it('ignores every other failure, so a real fault keeps its ordinary wording', () => {
    for (const code of ['unavailable', 'internal', 'functions/internal', 'unauthenticated', 'failed-precondition', '']) {
      expect(checkoutRefusalMessage({ code, message: MESSAGE })).toBe('')
    }
  })

  it('returns the server message when an earlier payment could not be checked', () => {
    const wait = "We're still checking your last payment. Please wait a minute, then try again."
    expect(checkoutRefusalMessage({ code: 'functions/unavailable', message: wait, details: { code: 'payment-unclear' } })).toBe(wait)
  })

  it('returns nothing when there is no usable message', () => {
    expect(checkoutRefusalMessage({ code: 'permission-denied' })).toBe('')
    expect(checkoutRefusalMessage({ code: 'permission-denied', message: '   ' })).toBe('')
    expect(checkoutRefusalMessage({ code: 'permission-denied', message: 42 })).toBe('')
  })

  it('never throws on a non-error', () => {
    for (const value of [null, undefined, 'permission-denied', 0, {}, []]) {
      expect(checkoutRefusalMessage(value)).toBe('')
    }
  })

  it('clips an unreasonably long message', () => {
    const long = 'x'.repeat(5000)
    expect(checkoutRefusalMessage({ code: 'permission-denied', message: long }).length).toBe(300)
  })
})

describe('isUnclearPaymentStart', () => {
  it('is true when no answer reached us, false when the server refused', () => {
    const err = (code, message = 'x', details) => Object.assign(new Error(message), { code, details })
    expect(isUnclearPaymentStart(err('functions/unavailable'))).toBe(true)
    expect(isUnclearPaymentStart(err('functions/deadline-exceeded'))).toBe(true)
    expect(isUnclearPaymentStart(err('functions/internal', 'internal'))).toBe(true)
    expect(isUnclearPaymentStart(err('functions/aborted', 'x', { code: 'payment-unclear' }))).toBe(true)
    expect(isUnclearPaymentStart(err('functions/internal', 'Could not start the payment.'))).toBe(false)
    expect(isUnclearPaymentStart(err('functions/permission-denied'))).toBe(false)
    expect(isUnclearPaymentStart(null)).toBe(false)
  })

  it('the status number the SDK adds never reaches the screen', () => {
    expect(checkoutRefusalMessage({ code: 'functions/permission-denied', message: 'Ask a parent. [403]' })).toBe('Ask a parent.')
  })
})
