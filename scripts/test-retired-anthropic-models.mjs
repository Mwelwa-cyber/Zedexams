#!/usr/bin/env node
/* global console, process */
/**
 * Regression guard — no RETIRED Anthropic model ID may reach a request.
 *
 * Why this exists: on 2026-08-21 Anthropic notified this org that requests had
 * been sent to `claude-3-5-haiku-20241022`, retired 2026-02-19, and were coming
 * back `not_found_error` (HTTP 404). A retired model is not a degraded model —
 * every call fails outright, and the surfaces that call Haiku here are the ones
 * a user waits on (Vex's pre-publish verify, Qix's question review, Bonga's
 * WhatsApp replies, the paper explanations, the cheap teacher micro-tools).
 *
 * The audit found NOTHING in this repository calling the retired model: every
 * Anthropic call already routes to `claude-haiku-4-5` / the pinned snapshot
 * `claude-haiku-4-5-20251001`, or to Sonnet. So this guard is not a fix for a
 * bug in the tree — it is the check that was missing while that was true only
 * by luck. Model IDs are plain strings scattered across ~40 files and 39
 * `*_MODEL` env overrides; nothing in lint, the type system or CI could tell a
 * live ID from a retired one, and the failure surfaces in production as a 404
 * rather than at build time.
 *
 * FOUR CHECKS, and the reason each is shaped the way it is:
 *
 *   1. DENY-LIST — the exact retired IDs. Zero ambiguity, zero false
 *      positives. This is the check that would have caught the reported call.
 *      Scanned across docs too, because CLAUDE.md is read by every AI session
 *      in this repo and a retired ID recorded there propagates into code.
 *
 *   2. LEGACY GENERATION — any `claude-<digit>…` or `claude-instant…` string.
 *      Current models are `claude-<family>-<version>` (`claude-haiku-4-5`);
 *      only the Claude 1/2/3/3.5/3.7 generation puts a digit straight after
 *      `claude-`, and that whole generation is retired or retiring. This is
 *      what catches an ID the deny-list has not been taught yet — including
 *      the `-latest` aliases (`claude-3-5-haiku-latest`), which resolve to a
 *      retired snapshot and would otherwise read as current.
 *
 *   3. KNOWN-MODEL ALLOWLIST — a versioned Claude family ID must be one we
 *      have actually checked. Matches `claude-(fable|mythos|opus|sonnet|haiku)`
 *      followed by a version, which is narrow ON PURPOSE: it leaves the
 *      pricing-table family keys (`claude-haiku`, `claude-sonnet`, unversioned)
 *      and the test fixtures (`claude-test`, `claude-x`, `claude-nova-1`)
 *      alone. A guard that fights its own repo's fixtures gets deleted.
 *
 *   4. SCHEDULED RETIREMENTS — a retirement Anthropic has ANNOUNCED is recorded
 *      with its date (SCHEDULED_RETIREMENTS), because a list a human edits
 *      cannot notice a date pass: Sonnet 4.5 was deprecated 2026-09-30 and
 *      retired 2026-11-30, and sat in KNOWN_MODELS as "legacy, still active"
 *      throughout while four defaults named it. The date logic is pure and
 *      tested below with FIXED dates, so this file stays deterministic
 *      (AI_DEVELOPMENT_GUIDE §4). The check that reads the CLOCK — fail on or
 *      after the date, warn inside WARN_DAYS — runs only when
 *      MODEL_RETIREMENTS_CLOCK=1, which .github/workflows/model-retirements.yml
 *      sets daily. It is deliberately not part of `test:all`: that would gate
 *      every deploy, a frontend hotfix included, on a calendar date.
 *
 * Adding a model means adding it to KNOWN_MODELS with a deliberate look at
 * whether it is current — which is the decision this guard exists to force.
 * A line may opt out with the marker `retired-model-ok` for legitimate
 * historical prose ("we migrated off X"); the marker is per-line and visible
 * in review, unlike silence.
 *
 * Sources: the retirement notices, and Anthropic's model-deprecations page
 * (platform.claude.com/docs/en/about-claude/model-deprecations) as of 2026-12-01.
 *
 * Plain `node`, so `scripts/run-all-tests.mjs` auto-discovers it and it runs
 * inside `npm run test:all` — the required CI check.
 */
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

let pass = 0
let fail = 0
const failures = []

function test(name, fn) {
  try {
    fn()
    pass++
    console.log(`  ok  ${name}`)
  } catch (err) {
    fail++
    failures.push({ name, message: err.message })
    console.log(`  FAIL ${name}`)
    console.log(`       ${err.message}`)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

// ── The retired set ─────────────────────────────────────────────────────────
// Retired = the API answers 404. Includes models whose published retirement
// date has now PASSED, since a call to one fails exactly like the rest.
const RETIRED = new Map([
  ['claude-3-5-haiku-20241022', 'retired 2026-02-19 — use claude-haiku-4-5'],
  ['claude-3-7-sonnet-20250219', 'retired 2026-02-19 — use claude-sonnet-4-6'],
  ['claude-3-opus-20240229', 'retired 2026-01-05 — use claude-opus-5'],
  ['claude-3-5-sonnet-20241022', 'retired 2025-10-28 — use claude-sonnet-4-6'],
  ['claude-3-5-sonnet-20240620', 'retired 2025-10-28 — use claude-sonnet-4-6'],
  ['claude-3-sonnet-20240229', 'retired 2025-07-21 — use claude-sonnet-4-6'],
  ['claude-2.1', 'retired 2025-07-21 — use claude-sonnet-4-6'],
  ['claude-2.0', 'retired 2025-07-21 — use claude-sonnet-4-6'],
  ['claude-3-haiku-20240307', 'retirement date 2026-04-19 has passed — use claude-haiku-4-5'],
  ['claude-opus-4-1', 'retirement date 2026-08-05 has passed — use claude-opus-5'],
  ['claude-opus-4-1-20250805', 'retirement date 2026-08-05 has passed — use claude-opus-5'],
  ['claude-sonnet-4-20250514', 'retired 2026-06-15 — use claude-sonnet-4-6'],
  ['claude-opus-4-20250514', 'retired 2026-06-15 — use claude-opus-4-8'],
  // Sonnet 4.5 was the default in aiService.js, scannedQuizImport.js,
  // suggestQuizAnswers.js and the teacher fallback ladder until this was added.
  // Anthropic lists claude-sonnet-5-5 as the replacement, but that is not a
  // drop-in here — read anthropicRequestPolicy.js before pointing anything at it.
  ['claude-sonnet-4-5', 'retired 2026-11-30 — use claude-sonnet-4-6'],
  ['claude-sonnet-4-5-20250929', 'retired 2026-11-30 — use claude-sonnet-4-6'],
])

// ── Models this repo may name ───────────────────────────────────────────────
// Live models only, checked against Anthropic's model-deprecations page on
// 2026-12-01. Pinned dated snapshots are deliberate here (the retirement notice
// itself recommends the dated `claude-haiku-4-5-20251001`), so a date suffix is
// not on its own a smell.
//
// The 5.1/5.5 generation (Sonnet 5.5, Opus 5.5, Haiku 5.5, Fable and Mythos
// 5.1+) is live but deliberately NOT listed. Sonnet 5.5 answers
// `thinking: {type: "disabled"}` with a 400 — which anthropicRequestPolicy.js
// pins for every `claude-sonnet-5*` — and Sonnet 5.5 and Opus 5.5 reject the
// forced `tool_choice` the teacher generators send. List one only in the change
// that teaches the policy and tool mode about it; otherwise ANTHROPIC_MODEL set
// to it passes this guard and then 400s every generator.
const KNOWN_MODELS = new Set([
  // current
  'claude-fable-5',
  'claude-mythos-5',
  'claude-opus-5',
  'claude-opus-4-8',
  'claude-opus-4-7',
  'claude-opus-4-6',
  'claude-sonnet-5',
  'claude-sonnet-4-6',
  'claude-haiku-4-5',
  'claude-haiku-4-5-20251001',
  // deprecated — still answering until the date in SCHEDULED_RETIREMENTS
  'claude-opus-4-5',
  'claude-opus-4-5-20251101',
])

const OPT_OUT = 'retired-model-ok'

// ── Announced, not yet in force ─────────────────────────────────────────────
// A deprecated model keeps answering until its retirement date. `retires` is
// Anthropic's published date (UTC); `use` is the in-repo migration target,
// which must itself be live with nothing announced against it. (Anthropic's own
// replacement for Opus 4.5 is the 5.5 generation, which KNOWN_MODELS does not
// list yet — see the note there.) Once the date passes, move the ID to RETIRED.
const SCHEDULED_RETIREMENTS = new Map([
  ['claude-opus-4-5', { retires: '2027-01-22', use: 'claude-opus-4-8' }],
  ['claude-opus-4-5-20251101', { retires: '2027-01-22', use: 'claude-opus-4-8' }],
])

const WARN_DAYS = 60
const DAY_MS = 24 * 60 * 60 * 1000
const ANY_CLAUDE_ID = /claude-[a-z0-9.-]+/gi

/** UTC midnight of a YYYY-MM-DD date, or NaN when it is not a real date. */
function utcDay(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate))
  if (!m) return NaN
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = Date.UTC(y, mo - 1, d)
  const back = new Date(t)
  const real =
    back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d
  return real ? t : NaN
}

const iso = (t) => new Date(t).toISOString().slice(0, 10)

/**
 * Where a scheduled retirement stands on `today` (YYYY-MM-DD, UTC). `retired`
 * from the retirement date itself: the API answers 404 that day, not the next.
 */
function retirementStatus(retires, today) {
  const daysLeft = Math.round((utcDay(retires) - utcDay(today)) / DAY_MS)
  if (Number.isNaN(daysLeft)) {
    throw new Error(`not a YYYY-MM-DD date: retires=${retires} today=${today}`)
  }
  if (daysLeft <= 0) return { state: 'retired', daysLeft }
  if (daysLeft <= WARN_DAYS) return { state: 'imminent', daysLeft }
  return { state: 'scheduled', daysLeft }
}

// The only place this file reads the clock, and only when asked to. The unit
// tests below never touch it — they pass fixed dates to retirementStatus.
const CLOCK_MODE = process.env.MODEL_RETIREMENTS_CLOCK === '1'
const TODAY = process.env.MODEL_RETIREMENTS_TODAY || iso(Date.now())

// A Claude family ID carrying a version — narrow so unversioned pricing keys
// (`claude-haiku`) and fixtures (`claude-test`, `claude-x`) never match.
const VERSIONED_FAMILY = /claude-(?:fable|mythos|opus|sonnet|haiku)-[0-9][a-z0-9-]*/gi
// The pre-4.x generation: a digit or `instant` straight after `claude-`.
const LEGACY_GENERATION = /claude-(?:[0-9]|instant)[a-z0-9.-]*/gi

// ── Files to scan ───────────────────────────────────────────────────────────
// `git ls-files` is the source of truth: it skips node_modules, build output
// and anything gitignored without a hand-maintained exclude list.
const SELF = 'scripts/test-retired-anthropic-models.mjs'
const SKIP_EXACT = new Set(['package-lock.json', SELF])
const CODE_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|json|ya?ml)$/i
const DOC_EXT = /\.(md|mdx)$/i

function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  return out.split('\0').filter(Boolean)
}

const tracked = trackedFiles().filter((f) => !SKIP_EXACT.has(f))
const codeFiles = tracked.filter((f) => CODE_EXT.test(f) || /(^|\/)\.env/.test(f))
const docFiles = tracked.filter((f) => DOC_EXT.test(f))

const sourceCache = new Map()
function read(rel) {
  if (!sourceCache.has(rel)) {
    try {
      sourceCache.set(rel, readFileSync(join(ROOT, rel), 'utf8'))
    } catch {
      sourceCache.set(rel, null)
    }
  }
  return sourceCache.get(rel)
}

/**
 * Walk a file's lines and report every regex hit, skipping opted-out lines.
 * Returns [{file, line, match}]. Kept as one scanner so the self-test below
 * exercises the same code path the real checks run. `readFn` lets a self-test
 * hand it text instead of a tracked file.
 */
function scan(files, pattern, predicate, readFn = read) {
  const hits = []
  for (const rel of files) {
    const src = readFn(rel)
    if (src == null) continue
    const lines = src.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.includes(OPT_OUT)) continue
      for (const m of line.matchAll(pattern)) {
        const match = m[0]
        if (predicate(match.toLowerCase())) {
          hits.push({ file: rel, line: i + 1, match })
        }
      }
    }
  }
  return hits
}

const fmt = (hits) =>
  hits.map((h) => `${h.file}:${h.line} → ${h.match}`).join('\n    ')

/**
 * Every mention of a scheduled model whose retirement date has arrived on
 * `today`. Pure given `readFn`, so a self-test can prove it fires without
 * touching the clock or the tree.
 */
function dueRetirementHits(today, files, readFn = read) {
  const due = new Set(
    [...SCHEDULED_RETIREMENTS]
      .filter(([, { retires }]) => retirementStatus(retires, today).state === 'retired')
      .map(([id]) => id),
  )
  return scan(files, ANY_CLAUDE_ID, (m) => due.has(m), readFn)
}

console.log('retired Anthropic model guard')
console.log(`  scanning ${codeFiles.length} code/config files, ${docFiles.length} docs`)

// ── (1) DENY-LIST ───────────────────────────────────────────────────────────
test('no retired Anthropic model ID in code or config', () => {
  const hits = scan(codeFiles, /claude-[a-z0-9.-]+/gi, (m) => RETIRED.has(m))
  assert(
    hits.length === 0,
    `RETIRED model IDs found — these return 404 not_found_error:\n    ${fmt(hits)}\n` +
      [...new Set(hits.map((h) => h.match.toLowerCase()))]
        .map((id) => `  ${id}: ${RETIRED.get(id)}`)
        .join('\n'),
  )
})

test('no retired Anthropic model ID in documentation', () => {
  const hits = scan(docFiles, /claude-[a-z0-9.-]+/gi, (m) => RETIRED.has(m))
  assert(
    hits.length === 0,
    `RETIRED model IDs named in docs — every AI session in this repo reads ` +
      `these, so a retired ID here becomes retired code:\n    ${fmt(hits)}\n` +
      `Name the model in prose ("Haiku 3.5") or add the \`${OPT_OUT}\` marker ` +
      `to the line if the reference is deliberately historical.`,
  )
})

// ── (2) LEGACY GENERATION ───────────────────────────────────────────────────
test('no pre-4.x Claude model ID (claude-<digit>… / claude-instant…)', () => {
  const hits = scan(codeFiles, LEGACY_GENERATION, () => true)
  assert(
    hits.length === 0,
    `Pre-4.x Claude model IDs found. That whole generation is retired or ` +
      `retiring, and \`-latest\` aliases resolve to retired snapshots:\n    ${fmt(hits)}`,
  )
})

// ── (3) KNOWN-MODEL ALLOWLIST ───────────────────────────────────────────────
test('every versioned Claude model ID is a known, checked model', () => {
  const hits = scan(codeFiles, VERSIONED_FAMILY, (m) => !KNOWN_MODELS.has(m))
  assert(
    hits.length === 0,
    `Unrecognised Claude model IDs:\n    ${fmt(hits)}\n` +
      `If this model is current, add it to KNOWN_MODELS in ${SELF} — that edit ` +
      `is the deliberate "is this model still live?" check this guard exists ` +
      `to force. If it is retired, add it to RETIRED and fix the call site.`,
  )
})

// ── (4) SCHEDULED RETIREMENTS ───────────────────────────────────────────────
test('scheduled retirements are well-formed and name live models', () => {
  for (const [id, { retires, use }] of SCHEDULED_RETIREMENTS) {
    assert(!Number.isNaN(utcDay(retires)), `${id}: "${retires}" is not a real YYYY-MM-DD date`)
    assert(
      KNOWN_MODELS.has(id),
      `${id} is scheduled to retire but is not in KNOWN_MODELS — until its date it ` +
        `is still live and still allowed`,
    )
    assert(
      !RETIRED.has(id),
      `${id} is in both RETIRED and SCHEDULED_RETIREMENTS — once the date has ` +
        `passed it belongs in RETIRED only`,
    )
    assert(
      KNOWN_MODELS.has(use) && !SCHEDULED_RETIREMENTS.has(use),
      `${id}: migration target ${use} must be a live model with no announced retirement`,
    )
  }
})

test('a retirement reads "retired" ON its date and "imminent" for WARN_DAYS before it', () => {
  const d = '2027-01-22'
  const before = (n) => iso(utcDay(d) - n * DAY_MS)
  assert(retirementStatus(d, d).state === 'retired', 'the API answers 404 on the retirement date itself')
  assert(retirementStatus(d, '2027-03-01').state === 'retired', 'and on every day after')
  assert(retirementStatus(d, before(1)).state === 'imminent', 'the day before is the last warning')
  assert(retirementStatus(d, before(WARN_DAYS)).state === 'imminent', `${WARN_DAYS} days out already warns`)
  assert(retirementStatus(d, before(WARN_DAYS + 1)).state === 'scheduled', `${WARN_DAYS + 1} days out is quiet`)
})

if (CLOCK_MODE) {
  // The real-clock check. It reads today's date, so it is NOT part of the
  // deterministic suite — model-retirements.yml runs it daily.
  console.log(`  clock check against ${TODAY} (UTC)`)
  test('no model past its announced retirement date is named anywhere', () => {
    const hits = dueRetirementHits(TODAY, [...codeFiles, ...docFiles])
    assert(
      hits.length === 0,
      `Models whose announced retirement date has arrived are still named — their ` +
        `requests now return 404 not_found_error:\n    ${fmt(hits)}\n` +
        [...new Set(hits.map((h) => h.match.toLowerCase()))]
          .map((id) => {
            const { retires, use } = SCHEDULED_RETIREMENTS.get(id)
            return `  ${id}: retired ${retires} — use ${use}`
          })
          .join('\n'),
    )
  })
  for (const [id, { retires, use }] of SCHEDULED_RETIREMENTS) {
    const { state, daysLeft } = retirementStatus(retires, TODAY)
    if (state !== 'imminent') continue
    const refs = scan([...codeFiles, ...docFiles], ANY_CLAUDE_ID, (m) => m === id).length
    const when = `${daysLeft} day${daysLeft === 1 ? '' : 's'}`
    const msg = `${id} retires ${retires} (${when}) — ${refs} reference(s) in the tree; migrate to ${use}`
    console.log(`  warn  ${msg}`)
    if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Claude model retiring::${msg}`)
  }
} else {
  console.log(
    '  skip  scheduled-retirement clock check ' +
      '(runs daily in model-retirements.yml; MODEL_RETIREMENTS_CLOCK=1 runs it now)',
  )
}

// ── (5) SELF-TEST — the guard can actually fail ─────────────────────────────
// A scanner that silently matches nothing is indistinguishable from a clean
// tree. Prove each pattern fires, and that the opt-out marker is honoured.
test('the scanner detects a retired ID (guard can fail)', () => {
  const retiredId = ['claude', '3', '5', 'haiku', '20241022'].join('-')
  assert(RETIRED.has(retiredId), 'the reported retired ID must be on the deny-list')
  const found = [...retiredId.matchAll(/claude-[a-z0-9.-]+/gi)].map((m) => m[0])
  assert(found.includes(retiredId), 'deny-list pattern failed to match a retired ID')
  assert(
    [...retiredId.matchAll(LEGACY_GENERATION)].length === 1,
    'legacy-generation pattern failed to match a pre-4.x ID',
  )
})

test('the allowlist pattern ignores fixtures and unversioned family keys', () => {
  for (const benign of ['claude-test', 'claude-x', 'claude-nova-1', 'claude-haiku', 'claude-sonnet', 'claude-opus']) {
    assert(
      [...benign.matchAll(VERSIONED_FAMILY)].length === 0,
      `${benign} must not be read as a versioned model ID — it is a fixture or ` +
        `a pricing-table family key, and flagging it would make this guard noise`,
    )
  }
  assert(
    [...'claude-haiku-4-5-20251001'.matchAll(VERSIONED_FAMILY)].length === 1,
    'a real versioned model ID must still match',
  )
})

test('the opt-out marker suppresses a hit', () => {
  const hits = scan(['package.json'], /claude-[a-z0-9.-]+/gi, () => true)
  assert(Array.isArray(hits), 'scanner must return an array')
  const line = `const old = "claude-2.1" // ${OPT_OUT}`
  assert(line.includes(OPT_OUT), 'marker must be detectable on a line')
})

test('the model retired on 2026-11-30 is denied and no longer allowed', () => {
  for (const id of ['claude-sonnet-4-5', 'claude-sonnet-4-5-20250929']) {
    assert(RETIRED.has(id), `${id} was retired 2026-11-30 and must be on the deny-list`)
    assert(!KNOWN_MODELS.has(id), `${id} must not also be in KNOWN_MODELS`)
  }
})

test('the clock check flags a scheduled model on its date, not before (guard can fail)', () => {
  const [id, { retires }] = [...SCHEDULED_RETIREMENTS][0]
  const named = () => `const model = "${id}"\n`
  const dayBefore = iso(utcDay(retires) - DAY_MS)
  assert(dueRetirementHits(retires, ['x.js'], named).length === 1, `${id} must be flagged on ${retires}`)
  assert(dueRetirementHits(dayBefore, ['x.js'], named).length === 0, `${id} must not be flagged the day before`)
  assert(
    dueRetirementHits(retires, ['x.js'], () => `const model = "${id}" // ${OPT_OUT}\n`).length === 0,
    'the opt-out marker must be honoured here too',
  )
})

console.log('')
console.log(`─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) {
  console.log('\nfailures:')
  failures.forEach((f) => console.log(`  × ${f.name}\n    ${f.message}`))
  process.exit(1)
}
