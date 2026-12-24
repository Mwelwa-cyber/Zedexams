/**
 * Text-level guards for the Assessment Studio's chrome CSS.
 *
 * Each of these is a defect that shipped because a stylesheet rule was missing,
 * or outranked a rule it was never meant to beat. jsdom applies no cascade, so
 * a component test cannot see any of them; they are pinned on the text.
 *
 *   1. The studio's <button> reset has NO specificity. As `.studio-v2 button`
 *      it beat every single-class rule, so the shared ActionMenu's items,
 *      ConfirmDialog's buttons, the preview's zoom buttons and every
 *      utility-classed button rendered inside the studio as bare text.
 *   2. `sv-row-2` (the header form's Page setup rows) has a rule. It was in the
 *      markup with no CSS, so each pair of fields stacked full width.
 *   3. A preview SHEET does not contain a second page. `.sv-paper`'s box
 *      (720px cap, 56/64px padding, its own shadow and type size) is handed
 *      back to the sheet, which already has the document's margins.
 *   4. The floating dock and add button are gone, and the view tabs pin at the
 *      top — which is what lets the website's bottom bar stay on a phone.
 *   5. A block's header wraps instead of widening the page.
 *   6. The paper-details drawer and sheet stand over their own scrim.
 *   7. A closed slide-over is hidden, shadow and all.
 *   8. The topic box fills its cell, Save keeps its word on a phone, and the
 *      pinned bars are solid.
 *
 * Run: node scripts/test-assessment-studio-chrome.mjs   (npm run test:assessment-studio-chrome)
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
// Comments describe the old selectors; the assertions are about live rules.
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

const studioCss = stripComments(read('src/shared/styles/assessmentStudio.css'))
const pagesCss = stripComments(read('src/features/assessmentStudio/styles/paperPages.css'))

let passed = 0
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1 }

/**
 * The declaration block of a rule whose selector ends with `selectorPattern`.
 * A selector can head several rules (a base rule, a media-query override), so
 * `wants` picks the one being asserted on; without it, the first is returned.
 */
function ruleBody(css, selectorPattern, wants = () => true) {
  const re = new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`, 'g')
  for (const match of css.matchAll(re)) {
    if (wants(match[1])) return match[1]
  }
  return null
}

// 1 ── the button reset ───────────────────────────────────────────────────
ok(/:where\(\.studio-v2 button\)\s*\{/.test(studioCss),
  'the studio button reset is wrapped in :where(), so it has no specificity')
ok(!/(^|[\s,}])\.studio-v2 button\s*\{/.test(studioCss),
  'no `.studio-v2 button { … }` rule: at (0,1,1) it strips every single-class button style')
{
  const body = ruleBody(studioCss, ':where\\(\\.studio-v2 button\\)')
  ok(body && /padding:\s*0/.test(body) && /background:\s*none/.test(body),
    'the reset still resets padding and background for the studio’s own bare buttons')
}

// The chosen option of a segmented control is dark in Night, where the ink is near-white.
ok(/\[data-theme='night'\] \.studio-v2 \.sv-seg-btn\.on\s*\{\s*background:\s*#[0-5]/.test(studioCss),
  'Night gives the chosen segment a dark fill')

// 2 ── page setup rows ────────────────────────────────────────────────────
{
  const body = ruleBody(studioCss, '\\.studio-v2 \\.sv-row-2')
  ok(body, '`.sv-row-2` has a rule')
  ok(body && /display:\s*grid/.test(body) && /grid-template-columns:\s*repeat\(2/.test(body),
    'and it lays the two fields side by side')
  ok(read('src/features/assessmentStudio/components/AssessmentBlocks.jsx').includes('className="sv-row-2"'),
    'the header form still uses the class the rule is for')
}

// 3 ── the sheet is the page ──────────────────────────────────────────────
{
  const body = ruleBody(pagesCss, '\\.pp-sheet\\.studio-v2 \\.pp-sheet-body\\.sv-paper')
  ok(body, 'the sheet body resets the `.sv-paper` box')
  for (const decl of ['max-width: none', 'padding: 0', 'box-shadow: none', 'font-size: inherit', 'line-height: inherit']) {
    ok(body && body.includes(decl), `the sheet body sets \`${decl}\``)
  }
  const preview = read('src/features/assessmentStudio/components/views/PaperPagesPreview.jsx')
  ok(preview.includes('className="pp-sheet studio-v2"') && preview.includes('className="pp-sheet-body sv-paper"'),
    'the preview still renders the two class pairs that selector is written for')
}

// 4 ── no bottom chrome; tabs pinned on top ───────────────────────────────
ok(!/\.sv-dock\b/.test(studioCss) && !/\.sv-fab\b/.test(studioCss),
  'the floating dock and round add button have no rules left')
{
  const stack = ruleBody(studioCss, '\\.studio-v2 \\.sv-top-stack')
  ok(stack && /position:\s*sticky/.test(stack) && /top:\s*var\(--sv-stack-top\)/.test(stack),
    'the document bar and tabs pin together, at --sv-stack-top')
  ok(/html\[data-teacher-mobile-header='shown'\] \.studio-v2\s*\{[^}]*--sv-stack-top:/.test(studioCss),
    'and sit below the website’s phone header while that header is on screen')
  const bar = ruleBody(studioCss, '\\.studio-v2 \\.sv-builder-bar', (body) => /position:\s*sticky/.test(body))
  ok(bar && /top:\s*calc\(var\(--sv-stack-top\) \+ var\(--sv-top-stack-h/.test(bar),
    'the builder toolbar pins under the stack’s measured height')
}
{
  const bars = read('src/features/assessmentStudio/components/AssessmentBars.jsx')
  ok(!/export function BottomBar\b/.test(bars), 'AssessmentBars no longer exports a bottom bar')
  const header = read('src/features/teacherShell/components/MobileChrome.jsx')
  ok(header.includes('dataset.teacherMobileHeader'), 'the phone header publishes whether it is on screen')
}

// 5 ── a block's header fits, at every width ──────────────────────────────
// Type + "Not finished" + "Locked" + the menu are wider than a small phone (in
// one line they made the page 347px wide) and, with a long type name, wider
// than the card on a computer too.
{
  const head = ruleBody(studioCss, '\\.studio-v2 \\.sv-block-head')
  ok(head && /flex-wrap:\s*wrap/.test(head), 'the block header wraps at every width')
}

// 6 ── a panel stands over its own scrim ──────────────────────────────────
// The paper-details drawer and sheet sat at 70 under a scrim at 100: the form
// showed grey and no tap reached a field.
{
  const zIndex = (selector) => Number(/z-index:\s*(\d+)/.exec(
    ruleBody(studioCss, selector, (body) => /z-index/.test(body)) || '')?.[1])
  const scrim = zIndex('\\.studio-v2 \\.sv-scrim')
  const slide = zIndex('\\.studio-v2 \\.sv-slideover')
  for (const name of ['sv-drawer', 'sv-sheet']) {
    const panel = zIndex(`\\.studio-v2 \\.${name}`)
    ok(panel > scrim, `.${name} (${panel}) is above .sv-scrim (${scrim})`)
    ok(panel <= slide, `.${name} is not above a slide-over opened from it`)
  }
}

// 7 ── a closed slide-over is gone ────────────────────────────────────────
{
  const closed = ruleBody(studioCss, '\\.studio-v2 \\.sv-slideover:not\\(\\.open\\)')
  ok(closed && /visibility:\s*hidden/.test(closed) && /box-shadow:\s*none/.test(closed),
    'a closed slide-over is hidden and casts no shadow')
  ok(closed && /visibility 0s 0\.3s/.test(closed), 'but only after it has slid away')
}

// 8 ── small ones ─────────────────────────────────────────────────────────
ok(!/\.sv-tos-table \.topic\s*\{/.test(studioCss),
  'the 30% topic column width is not also given to the topic box inside it')
ok(!/\.sv-app-bar-save-label\s*\{\s*display:\s*none/.test(studioCss),
  'the Save button keeps its word on a phone')
for (const bar of ['sv-app-bar', 'sv-tabs', 'sv-builder-bar']) {
  const body = ruleBody(studioCss, `\\.studio-v2 \\.${bar}`, (b) => /background:/.test(b))
  ok(body && /background:\s*var\(--sv-canvas\)/.test(body), `.${bar} is solid: the paper scrolls behind it`)
}

console.log(`✓ assessment-studio-chrome: ${passed} assertions passed`)
