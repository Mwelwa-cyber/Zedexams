/**
 * The admin shell FOLLOWS the workspace theme. It must never pin a palette.
 *
 * WHAT THIS GUARDS
 * ----------------
 * `/admin` used to render inside a fixed light skin: `.admin-game-theme`
 * re-declared every `--zt-*` workspace token and every reading token
 * (--bg / --card / --text / --border …) with its own cream-and-navy values.
 * That was the reason the admin area had no themes at all — whatever
 * `data-theme` said on <html>, the subtree re-declared the answer.
 *
 * Since 2026-12 the admin shell shares the teacher's chrome and the same four
 * workspace themes (Terracotta, Miombo Green, Copperbelt, Night). The root is
 * `.studio-theme.admin-game-theme`: `.studio-theme` maps the reading tokens
 * onto `--zt-*`, and `.admin-game-theme` adds only its OWN vocabulary
 * (`--adm-*`: glass surfaces and sticker tones).
 *
 * So the invariant inverted. One `--zt-accent: #FF7A1A` inside
 * `.admin-game-theme` would quietly freeze that token for /admin under every
 * theme, and the page would look right in whichever theme the author was on.
 *
 * WHY A TEXT TEST
 * ---------------
 * jsdom resolves `var(--zt-text)` to the empty string, so a component spec
 * cannot see which selector last declared a custom property. The cascade
 * fact is checked on the stylesheet text instead.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const read = (p) => readFileSync(resolve(root, p), 'utf8')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')

const indexCss = strip(read('src/index.css'))
const shellCss = strip(read('src/features/adminShell/adminShell.css'))
const layout = read('src/features/adminShell/pages/AdminLayout.jsx')

/** Every innermost rule as {selectors[], body}. */
function rules(css) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2],
  }))
}

/** Custom properties declared by any rule whose selector mentions the scope. */
function customProps(css, test) {
  const out = []
  for (const rule of rules(css)) {
    const hit = rule.selectors.filter(test)
    if (!hit.length) continue
    for (const decl of rule.body.split(';')) {
      const m = decl.match(/^\s*(--[a-z0-9-]+)\s*:/i)
      if (m) out.push({ token: m[1], selector: hit[0] })
    }
  }
  return out
}

const mentionsAdmin = (s) => /\.admin-game-theme\b/.test(s) || /\[data-admin-shell\]/.test(s)
// The print stylesheet flattens every scope to black-on-white on purpose.
const withoutPrint = (css) => {
  let out = ''
  let i = 0
  while (i < css.length) {
    const at = css.indexOf('@media', i)
    if (at === -1) { out += css.slice(i); break }
    const open = css.indexOf('{', at)
    if (open === -1) { out += css.slice(i); break }
    if (!/print/.test(css.slice(at, open))) { out += css.slice(i, open + 1); i = open + 1; continue }
    let depth = 1
    let j = open + 1
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1
      else if (css[j] === '}') depth -= 1
      j += 1
    }
    out += css.slice(i, at)
    i = j
  }
  return out
}

const declared = [
  ...customProps(withoutPrint(indexCss), mentionsAdmin),
  ...customProps(withoutPrint(shellCss), mentionsAdmin),
]

/* ── 1. The parser is reading something ───────────────────────────────── */

const own = declared.filter((d) => d.token.startsWith('--adm-'))
assert.ok(
  own.length >= 10,
  `only ${own.length} --adm-* tokens found on the admin scope — the parser is `
  + 'no longer reading the block, so this guard covers nothing',
)

/* ── 2. No workspace or reading token is pinned ───────────────────────── */

const READING = new Set([
  '--bg', '--bg-soft', '--card', '--card-soft', '--text', '--text-muted',
  '--border', '--accent', '--accent-fg', '--accent-text', '--on-accent',
  '--hero-gradient', '--success-bg', '--success-fg', '--warning-bg',
  '--warning-fg', '--danger-bg', '--danger-fg', '--info-bg', '--info-fg',
])
const pinned = declared.filter((d) => d.token.startsWith('--zt-') || READING.has(d.token))
assert.deepEqual(
  pinned.map((d) => `${d.token} (${d.selector})`), [],
  'the admin scope re-declares a theme token. /admin follows the workspace '
  + 'theme through .studio-theme; a pin here freezes that token under all four '
  + 'themes. Declare an --adm-* token instead.',
)

/* ── 3. The glass tokens have a Night answer ──────────────────────────── */

const night = customProps(indexCss, (s) => /\[data-theme=['"]night['"]\]\s+\.admin-game-theme$/.test(s))
  .map((d) => d.token)
for (const token of ['--adm-glass-bg', '--adm-glass-border', '--adm-soft-bg']) {
  assert.ok(
    night.includes(token),
    `[data-theme='night'] .admin-game-theme does not restate ${token} — the `
    + 'light glass value would paint a white card under Night text.',
  )
}

/* ── 4. The shell root carries both scopes ────────────────────────────── */

assert.match(
  layout, /className="[^"]*\bstudio-theme\b[^"]*\badmin-game-theme\b/,
  'AdminLayout\'s root must be `studio-theme admin-game-theme`: without '
  + '.studio-theme the reading tokens never map onto the workspace theme.',
)
assert.ok(
  !/ThemeSelector/.test(layout),
  'AdminLayout mounts the READING-theme selector again. The admin area is '
  + 'themed by the workspace picker (AdminThemePicker) only.',
)

/* ── 5. .surface wears the workspace colours, not the reading theme's ─── */

const surface = rules(indexCss).find((r) => r.selectors.some((x) => /\.admin-game-theme :is\(\.surface$/.test(x)))
assert.ok(surface, 'the .surface rule for the admin area is gone: with a Midnight reading theme the boxes turn black')
assert.match(surface.body, /background:\s*var\(--zt-card\)/)
assert.match(surface.body, /[^-]color:\s*var\(--zt-text\)/)

/* ── 6. The guard can fail ────────────────────────────────────────────── */

const poisoned = customProps('.admin-game-theme { --zt-accent: #FF7A1A; }', mentionsAdmin)
assert.equal(poisoned[0]?.token, '--zt-accent', 'a pin would not be detected')

console.log(`admin surface tokens OK — ${own.length} --adm-* declarations, no theme token pinned`)
