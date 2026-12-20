/* Loading-tempo mirror guard (npm run test:loading-tempo).
 *
 * The app's loading rhythm is declared once, as --load-tempo in
 * src/shared/styles/zxLoading.css. Three surfaces cannot read that token and
 * must therefore carry the derived durations literally:
 *
 *   index.html                              the inline boot skeleton, which
 *                                           paints before any CSS bundle exists
 *   src/shared/components/FullScreenLoader   the React loader that takes over
 *                                           from it mid-animation
 *   src/app/guards/sessionRestorationScreen.css  the session-restoration screen
 *
 * The first two are documented as needing to stay keyframes-identical so the
 * thin line KEEPS MOVING across the skeleton → React hand-off. Nothing enforced
 * that, and the failure is quiet in the worst way: the line visibly jumps speed
 * for one frame during the swap, which reads as a stutter on a slow connection
 * — exactly where it is least likely to be noticed in development and most
 * likely to be seen by a user.
 *
 * 2026-12-20: the boot surfaces lost their spinning ring (two counter-rotating
 * arcs and a glow) for the operator's pick, the logo over one thin line, and
 * the session-restoration screen became a card whose line fills ONCE. So the
 * guard now pins the line's tempo, and fails if a spin or glow comes back.
 *
 * This checks the numbers agree. It deliberately does NOT check colours: the
 * boot surfaces are hard-coded brand values by design (no theme is on <body>
 * yet), documented in each file.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

const TOKENS = read('src/shared/styles/zxLoading.css')

// The one declaration everything else derives from.
const tempoMatch = TOKENS.match(/--load-tempo:\s*([\d.]+)s/)
assert.ok(tempoMatch, '--load-tempo must be declared in src/shared/styles/zxLoading.css')
const TEMPO = Number(tempoMatch[1])
assert.ok(TEMPO > 0 && TEMPO < 10, `--load-tempo looks wrong: ${TEMPO}s`)

// Derived durations: the indeterminate line on the tempo.
const BAR = TEMPO
const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'

const s = (n) => `${Number(n.toFixed(3))}s`

/* ── The two boot-line mirrors ─────────────────────────────────────────── */

const BOOT_SURFACES = [
  ['index.html', read('index.html')],
  ['src/shared/components/FullScreenLoader.jsx', read('src/shared/components/FullScreenLoader.jsx')],
]

for (const [name, src] of BOOT_SURFACES) {
  assert.ok(
    src.includes(`animation: zed-boot-bar ${s(BAR)} ${EASE} infinite;`),
    `${name}: the thin line must run at ${s(BAR)} on the shared easing`,
  )
  for (const gone of ['zed-boot-spin', 'zed-boot-glow', 'zed-boot-arc']) {
    assert.ok(
      !src.includes(gone),
      `${name}: ${gone} is back. The boot loader is the logo over one thin line, with nothing spinning (operator's pick, 2026-12-20).`,
    )
  }
}

/* ── The session-restoration screen ────────────────────────────────────── */
// This one CAN read the token (it loads with the bundle), so the guard is that
// it derives rather than hard-codes — a literal duration here is the drift.
// Its line fills ONCE, so it must not loop, and nothing on it may spin.

const ZSR = read('src/app/guards/sessionRestorationScreen.css')

assert.match(
  ZSR,
  /animation:\s*zsr-fill\s+calc\(var\(--load-tempo/,
  'sessionRestorationScreen.css: the filling line must derive from --load-tempo, not hard-code a duration',
)
assert.ok(
  !/animation:[^;]*infinite/.test(ZSR),
  'sessionRestorationScreen.css: an infinite animation is back. The welcome back card fills its line once and nothing loops (operator\'s pick, 2026-12-20).',
)
assert.ok(
  !/zsr-spin|zsr-glow|zsr__ring/.test(ZSR),
  'sessionRestorationScreen.css: the spinning ring is back. The welcome back card has nothing that spins.',
)

/* ── Skeleton tints must resolve against the LIVE theme ────────────────── */
// A custom property is substituted where it is DECLARED. The reading themes are
// declared on `body.theme-*`, so a color-mix built at `:root` resolves against
// the default palette and every other theme inherits that already-computed
// value — a pale sky blue on the terracotta cream, in every theme, which is the
// exact defect the skeleton retint exists to remove. It fails silently: the
// placeholder still renders, just in the wrong palette.

const rootBlock = TOKENS.match(/:root\s*\{[\s\S]*?\}/)
assert.ok(rootBlock, 'zxLoading.css must declare its tempo tokens on :root')
for (const token of ['--skeleton-base', '--skeleton-hi']) {
  assert.ok(
    !rootBlock[0].includes(token),
    `zxLoading.css: ${token} is declared on :root, so it substitutes the DEFAULT theme's accent and never follows the reader's theme. Declare it on \`body\`, where the theme class lives.`,
  )
  assert.match(
    TOKENS,
    new RegExp(`body\\s*\\{[\\s\\S]*?${token}:`),
    `zxLoading.css: ${token} must be declared on \`body\``,
  )
}

/* ── No stray second tempo in the system stylesheet ────────────────────── */
// Every infinite loop in zxLoading.css must derive from the token. The two
// exceptions are declared here rather than left to judgement: the button
// spinner and the dots are deliberately faster than the page tempo, because a
// 14px indicator on the tempo reads as stalled.
const INLINE_DURATIONS = [...TOKENS.matchAll(/animation:[^;]*?([\d.]+m?s)[^;]*infinite/g)].map(
  (m) => m[1],
)
const ALLOWED = new Set(['0.9s', '1.2s'])
for (const d of INLINE_DURATIONS) {
  assert.ok(
    ALLOWED.has(d),
    `zxLoading.css: infinite animation at a hard-coded ${d} — derive it from --load-tempo, or add it to ALLOWED here with a reason`,
  )
}

console.log('loading tempo: all mirrors agree (--load-tempo:', `${TEMPO}s)`)
