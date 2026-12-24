import { describe, expect, it } from 'vitest'
import {
  TEACHER_PLAN_IDS, checkAnswer, filterPayments, grantMessage, learnerPlanIds, monthChoices, monthRange,
  notMessaged, paymentStatus, plainReason, planGroupsFor, refundLine, salesCsv,
} from './paymentWords'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'

describe('which plans can be given', () => {
  it('offers the learner plans on sale and the term plan, never an old one', () => {
    expect(learnerPlanIds()).toEqual(['day_pass', 'weekly', 'monthly', 'term_pass'])
    for (const id of [...learnerPlanIds(), ...TEACHER_PLAN_IDS]) expect(PLANS[id]).toBeTruthy()
  })
  it('follows the person’s role once they are known', () => {
    expect(planGroupsFor(null)).toHaveLength(2)
    expect(planGroupsFor({ role: 'teacher' })[0].ids).toEqual(TEACHER_PLAN_IDS)
    expect(planGroupsFor({ role: 'learner' })[0].ids).toContain('day_pass')
  })
})

describe('words for a payment', () => {
  it('has a plain label for every status', () => {
    expect(paymentStatus({ status: 'successful' }).label).toBe('Paid')
    expect(paymentStatus({ status: 'confirmed', provider: 'lenco' }).label).toBe('Paid, confirmed by an admin')
    expect(paymentStatus({ status: 'confirmed', provider: 'manual_grant', source: 'admin_grant' }).label).toBe('Free access')
    expect(paymentStatus({ status: 'amount_mismatch' }).label).toBe('Wrong amount')
    expect(paymentStatus({ status: 'pending' }).group).toBe('waiting')
  })
  it('says a refunded payment is refunded, whoever made the refund', () => {
    const now = new Date('2026-12-25T08:00:00Z')
    const refund = { amountZMW: 15, at: new Date('2026-12-24T22:30:00Z') }
    expect(paymentStatus({ status: 'successful', amountZMW: 15, refund })).toMatchObject({ label: 'Refunded', group: 'refunded' })
    expect(paymentStatus({ status: 'successful', amountZMW: 50, refund }).label).toBe('Part refunded')
    // By the Zambian calendar: 00:30 on the 25th.
    expect(refundLine({ status: 'successful', amountZMW: 15, refund }, now)).toBe('Refunded K15 on 25 Dec')
    expect(refundLine({ status: 'successful', amountZMW: 15, refund }, new Date('2027-02-01T08:00:00Z'))).toBe('Refunded K15 on 25 Dec 2026')
    expect(paymentStatus({ status: 'refunded', amountZMW: 50, provider: 'google_play' }).label).toBe('Refunded')
    expect(refundLine({ status: 'refunded', refundedAt: refund.at }, now)).toBe('Refunded in Google Play on 25 Dec')
    expect(refundLine({ status: 'successful', amountZMW: 15 })).toBe(null)
  })
  it('says why a payment failed, and leaves words it does not know', () => {
    expect(plainReason('Insufficient funds')).toBe('Not enough money in their account')
    expect(plainReason('Lenco 500')).toBe('The payment company was not working')
    expect(plainReason('timeout from gateway')).toBe('The payment company was not working')
    expect(plainReason('Prompt timed out')).toBe('They did not approve it in time')
    expect(plainReason('')).toBe('No reason given')
    expect(plainReason('Something new')).toBe('Something new')
  })
  it('never calls a payment paid unless the plan is on', () => {
    expect(checkAnswer({ status: 'successful' }, 'Chanda').text).toBe("Paid. Chanda's plan is on.")
    expect(checkAnswer({ status: 'failed' }).text).toMatch(/^Not paid/)
    expect(checkAnswer({ status: 'pending' }).text).toMatch(/^Still waiting/)
    expect(checkAnswer({ status: 'pending', needsSupport: true }).text).toMatch(/not the right amount/)
    expect(checkAnswer({ status: 'pending', message: 'We received your payment and are turning on your access.' }).text).toMatch(/plan is not on yet/)
  })
})

describe('finding a payment', () => {
  const rows = [
    { id: 'a', displayName: 'Chanda Mwale', email: 'chanda@x.zm', phoneNumber: '0977740465', status: 'successful' },
    { id: 'b', displayName: 'Grace Banda', email: 'grace@x.zm', paymentReference: 'MP26.1422', status: 'failed' },
    { id: 'c', displayName: 'Grace Phiri', email: 'gp@x.zm', status: 'amount_mismatch' },
  ]
  const ids = (opts) => filterPayments(rows, opts).map((r) => r.id)
  it('by name, email, phone however it is written, or reference', () => {
    expect(ids({ q: 'mwale chanda' })).toEqual(['a'])
    expect(ids({ q: 'GRACE' })).toEqual(['b', 'c'])
    expect(ids({ q: '+260 977 740 465' })).toEqual(['a'])
    expect(ids({ q: 'mp26.1422' })).toEqual(['b'])
  })
  it('and by status', () => {
    expect(ids({ status: 'mismatch' })).toEqual(['c'])
    expect(ids({ q: 'grace', status: 'failed' })).toEqual(['b'])
  })
})

it('names the people a reminder did not reach, and why', () => {
  expect(notMessaged([
    { uid: '1', name: 'A', status: 'sent' }, { uid: '2', name: 'B', status: 'skipped', reason: 'no-phone' },
    { uid: '3', name: 'C', status: 'failed', reason: 'code 131047' },
  ])).toEqual([
    { uid: '2', name: 'B', why: 'No phone number we can use' },
    { uid: '3', name: 'C', why: 'WhatsApp did not take the message' },
  ])
})

it('a gift message never mentions a price', () => {
  const base = { name: 'Chanda Mwale', planLabel: 'Monthly', email: 'c@x.zm', untilWords: '1 March 2027' }
  expect(grantMessage({ ...base, free: true, amountZMW: 50 })).toBe('Hi Chanda! You now have the Monthly plan on ZedExams, free of charge. It runs until 1 March 2027. Sign in at zedexams.com with c@x.zm.')
  expect(grantMessage({ ...base, free: false, amountZMW: 45 })).toMatch(/your payment of K45/)
})

describe('the sales file', () => {
  it('uses the Zambian calendar for the month and the times', () => {
    // 23:30 on 31 December in London is already January in Zambia.
    expect(monthChoices(new Date('2026-12-31T22:30:00Z'))[0]).toEqual({ id: '2027-01', label: 'January 2027' })
    const { from, to } = monthRange('2026-12')
    expect([from.toISOString(), to.toISOString()]).toEqual(['2026-11-30T22:00:00.000Z', '2026-12-31T22:00:00.000Z'])
    const csv = salesCsv([{ id: 'p', confirmedAt: new Date('2026-12-04T22:30:00Z'), planId: 'monthly', amountZMW: 50, displayName: '=x' }])
    expect(csv.split('\n')[1]).toMatch(/^2026-12-05 00:30,/)
  })
  it('writes what arrived, and free access as 0', () => {
    const [, short, gift] = salesCsv([
      { id: 'a', confirmedAt: new Date(), planId: 'monthly', amountZMW: 50, amountReceivedZMW: 15 },
      { id: 'b', confirmedAt: new Date(), planId: 'monthly', amountZMW: 0, provider: 'manual_grant', source: 'admin_grant' },
    ]).split('\n')
    expect(short).toContain(',Monthly,15,0,15,')
    expect(gift).toContain(',Monthly,0,0,0,Free access,')
  })
  it('has its own column for money given back, and what was kept', () => {
    const [head, row] = salesCsv([
      { id: 'a', confirmedAt: new Date(), planId: 'monthly', amountZMW: 50, provider: 'lenco', refund: { amountZMW: 20 } },
    ]).split('\n')
    expect(head).toContain('Amount (K),Refunded (K),Kept (K)')
    expect(row).toContain(',Monthly,50,20,30,Mobile money,')
  })
})
