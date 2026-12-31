// AI error taxonomy — plain `node` assertion tests (no Firebase, no React).
// Run: node src/utils/aiErrorTaxonomy.test.js
// Wired into test:all via the `test:ai-error-taxonomy` npm script.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { AI_ERROR_REASON } from './aiErrorReasons.js'
import { mapAiError, isRetryableAiError } from './aiErrorTaxonomy.js'
import { aiPauseMessage, aiRestsUntil, isAiPause } from './aiPause.js'
import { toFriendlyError } from './friendlyErrors.js'
import { messageFromError as diagramMessage, messageFromTableError } from './testPaperDiagramErrors.js'

let passed = 0
function ok(name, cond) { assert.ok(cond, name); passed++; console.log(`  ok  ${name}`) }

console.log('aiErrorTaxonomy')

// Firebase callable error shape: { code: 'functions/<code>', message, details }
const fbErr = (code, details) => ({ code: `functions/${code}`, message: 'x', details })

// ── burst throttle: retryable, "try again in Ns", NOT "tomorrow" ───────────
{
  const m = mapAiError(fbErr('resource-exhausted',
    { reason: AI_ERROR_REASON.BURST_RATE_LIMIT, retryAfterSec: 35, action: 'checkShortAnswer' }))
  ok('burst → category burst + retryable', m.category === 'burst' && m.retryable === true)
  ok('burst → retryAfterSec surfaced', m.retryAfterSec === 35)
  ok('burst message says "in 35 seconds"', /35 seconds/.test(m.userMessage))
  ok('burst message does NOT say tomorrow', !/tomorrow/i.test(m.userMessage))
}

// ── daily quota: terminal, "try again tomorrow" ────────────────────────────
{
  const m = mapAiError(fbErr('resource-exhausted', { reason: AI_ERROR_REASON.DAILY_QUOTA_EXHAUSTED }))
  ok('daily → category daily + NOT retryable', m.category === 'daily' && m.retryable === false)
  ok('daily message says tomorrow', /tomorrow/i.test(m.userMessage))
}

// ── the AI pause: a day, never money, and the same words on both sides ─────
{
  const server = createRequire(import.meta.url)('../../functions/aiPause.js')
  const at = (iso) => Date.parse(iso)
  const days = {
    '2026-12-31T05:51:00Z': '1 January',
    '2026-02-01T00:00:00Z': '1 March',
    '2026-10-30T12:00:00Z': '1 November',
    // 01:30 on 1 January in Zambia: the limit starts again at 02:00.
    '2026-12-31T23:30:00Z': "2 o'clock this morning",
  }
  for (const [iso, day] of Object.entries(days)) {
    ok(`${iso} → until ${day}, server and app alike`,
      aiRestsUntil(at(iso)) === day && server.aiRestsUntil(at(iso)) === day)
  }
  ok('the server says when: the 1st, 00:00 UTC',
    new Date(server.aiResumesAt(at('2026-12-31T05:51:00Z'))).toISOString() === '2027-01-01T00:00:00.000Z')
  const text = server.aiPauseMessage(at('2026-12-31T05:51:00Z'))
  ok('no word about money, limits or admins', text === 'The AI is resting until 1 January.' &&
    aiPauseMessage({ now: at('2026-12-31T05:51:00Z') }) === text)
  ok('it says what was not made', aiPauseMessage({ label: 'worksheet', now: at('2026-12-31T05:51:00Z') }) ===
    'The AI is resting until 1 January, so your worksheet was not made.')
  ok('known by the reason, by our sentence and by the old one',
    isAiPause(fbErr('resource-exhausted', { reason: AI_ERROR_REASON.MONTHLY_BUDGET_EXHAUSTED })) &&
    isAiPause(text) && isAiPause(new Error('The monthly AI budget has been reached.')))
  ok('no other error is taken for it', !isAiPause('Something went wrong') && !isAiPause(null) &&
    !isAiPause(fbErr('resource-exhausted', { reason: AI_ERROR_REASON.DAILY_QUOTA_EXHAUSTED })))
  const friendly = toFriendlyError({ code: 'functions/resource-exhausted', message: text }, { category: 'ai' })
  ok('the friendly card does not call it a daily limit', friendly.title === 'The AI Is Resting' && /resting until/.test(friendly.message))
  for (const say of [diagramMessage, messageFromTableError]) {
    ok('a picture or table that was refused is not sold an upgrade',
      /resting until/.test(say({ code: 'functions/resource-exhausted', message: text })))
  }
}

// ── monthly budget: terminal ───────────────────────────────────────────────
{
  const m = mapAiError(fbErr('resource-exhausted', { reason: AI_ERROR_REASON.MONTHLY_BUDGET_EXHAUSTED }))
  ok('budget → category budget + NOT retryable', m.category === 'budget' && m.retryable === false)
  ok('budget message does NOT say tomorrow', !/tomorrow/i.test(m.userMessage))
}

// ── provider timeout / unavailable: retryable ──────────────────────────────
{
  ok('local timeout marker → provider + retryable',
    mapAiError({ code: 'timeout', message: 'AI_TIMEOUT' }).category === 'provider')
  ok('deadline-exceeded → provider + retryable',
    mapAiError(fbErr('deadline-exceeded', {})).retryable === true)
  ok('unavailable → provider',
    mapAiError(fbErr('unavailable', {})).category === 'provider')
}

// ── resource-exhausted with NO reason (older backend) → treat as burst ─────
{
  const m = mapAiError(fbErr('resource-exhausted', {}))
  ok('bare resource-exhausted → burst (retryable), never "tomorrow"',
    m.category === 'burst' && m.retryable === true && !/tomorrow/i.test(m.userMessage))
}

// ── unknown error → not retryable, generic message ─────────────────────────
{
  const m = mapAiError(new Error('boom'))
  ok('unknown → category unknown + NOT retryable', m.category === 'unknown' && m.retryable === false)
  ok('isRetryableAiError helper agrees', isRetryableAiError(new Error('boom')) === false)
}

// ── drift guard: frontend reasons match the backend source of truth ────────
{
  const here = dirname(fileURLToPath(import.meta.url))
  const backend = readFileSync(join(here, '../../functions/aiErrorReasons.js'), 'utf8')
  for (const value of Object.values(AI_ERROR_REASON)) {
    assert.ok(backend.includes(`"${value}"`), `backend must define reason "${value}"`)
  }
  ok('every frontend reason code exists in functions/aiErrorReasons.js', true)
}

console.log(`aiErrorTaxonomy: ${passed} checks passed`)
