import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { AUDIT_FILTERS, auditLine, auditParts } from './auditWords.js'

const names = { h1: 'Chola Helper', g: 'Gift Moyo' }
const line = (row) => auditLine({ actorUid: 'h1', targetType: 'user', targetId: 'g', ...row }, names)

assert.equal(line({ action: 'user.role_change', before: { role: 'learner' }, after: { role: 'admin' } }), 'Chola Helper made Gift Moyo an admin (was a learner)')
assert.equal(line({ action: 'payment.grant', after: { subscriptionPlan: 'monthly', lifetime: false }, metadata: { planId: 'monthly', durationDays: 30, free: true, amountZMW: 0 } }),
  'Chola Helper gave Gift Moyo the monthly plan for 30 days, free')
assert.equal(line({ action: 'payment.confirm', targetType: 'payment', targetId: 'pay-1', metadata: { userId: 'g', planId: 'monthly', amountZMW: 50 } }),
  "Chola Helper confirmed Gift Moyo's K50 payment for the monthly plan")
assert.equal(line({ action: 'payment.refund', targetType: 'payment', targetId: 'pay-1', after: { accessEnded: true }, metadata: { userId: 'g', amountZMW: 15 } }),
  'Chola Helper marked K15 as given back to Gift Moyo and ended the plan')
assert.equal(line({ action: 'settings.update', targetType: 'settings', targetId: 'global', before: { maintenanceMode: false }, after: { maintenanceMode: true } }),
  'Chola Helper changed the settings (maintenance mode: off to on)')
assert.equal(line({ action: 'ai.limit_change', targetType: 'settings', targetId: 'aiMonthlyLimit', before: { limitUsd: 27.428, automatic: true }, after: { limitUsd: 35, automatic: false } }),
  'Chola Helper changed the monthly AI limit from $27.43 (automatic) to $35')
assert.equal(line({ action: 'gift.give', metadata: { tool: 'scheme_of_work', count: 3 } }), 'Chola Helper gave Gift Moyo 3 schemes of work as a gift')
// A person who starts their own trial did it, nobody did it to them.
assert.deepEqual(auditParts({ action: 'learner_trial_activated', actorUid: 'g', targetType: 'user', targetId: 'g' }, names).person, null)
// Names are not on screen as ids, and an action nobody has worded is still shown.
assert.equal(auditLine({ action: 'user.suspend', actorUid: 'x9', targetType: 'user', targetId: 'y9' }), 'Someone no longer here suspended somebody')
assert.equal(line({ action: 'new.thing' }), 'Chola Helper did: new thing')
assert.equal(auditParts({ action: 'agent.reject', actorUid: 'system', targetType: 'agentJob', targetId: 'j' }).link, '/admin/agents/jobs/j')

// Every choice in the filter is an action the server really writes.
const root = new URL('../../../functions/', import.meta.url)
const source = readdirSync(root, { recursive: true })
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js') && !f.includes('node_modules'))
  .map((f) => readFileSync(new URL(f, root), 'utf8')).join('\n')
for (const [action] of AUDIT_FILTERS) assert.ok(source.includes(`"${action}"`), `${action} is offered but nothing writes it`)
console.log('auditWords: ok')
