/**
 * The browsers the production CSS is written FOR — `build.cssTarget` in
 * vite.config.js, which Vite hands to Lightning CSS when it minifies.
 *
 * Why it has to be set (2026-12): with no target, Vite 8 aims the CSS at
 * "baseline widely available" (Chrome 111 / Safari 16.4), and Lightning CSS
 * then REWRITES every media query into the Media Queries 4 range syntax —
 * `@media (max-width: 860px)` ships as `@media (width<=860px)`. Range syntax
 * only parses from Chrome/WebView 104 and Safari 16.4. An older engine treats
 * the whole query as `not all`, so EVERY breakpoint on the site — the mobile
 * `max-width` overrides and Tailwind's `sm:`/`md:`/`lg:` alike — silently
 * stops applying.
 *
 * The reported symptom: on a budget Android phone (the app's WebView is older
 * than 104) the landing page's "Your Grade 7 week" preview kept its desktop
 * two-column grid at 360px wide, so the Weekly position card covered the
 * subject rows and cut their names off. Same root cause as the color-mix()
 * fallback (scripts/lib/colorMixFallback.mjs): minSdkVersion is 24 and the
 * handsets this product is for often run a WebView well below Chrome 111.
 *
 * Any Chrome below 104 keeps the old `max-width` / `min-width` form; 80 is a
 * deliberately conservative floor. Raising Chrome to 104+ or Safari to 16.4+
 * brings the bug back — `test:css-build-target` fails if that happens.
 */
export const CSS_BUILD_TARGET = ['chrome80', 'safari13']
