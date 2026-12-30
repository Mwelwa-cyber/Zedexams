/**
 * Settings > Text size (learners, 2026-12): make the words themselves grow.
 * ============================================================================
 *
 * The learner pages set nearly every font size in fixed px (over 2,000 of
 * them), so no rule on <body> could ever reach them: the old "Larger text"
 * switch changed the body size and almost nothing on screen moved.
 *
 * This build step rewrites each of those sizes from
 *
 *     font-size: 15px;   →   font-size: calc(15px * var(--tx, 1));
 *
 * and `--tx` is set by one attribute on <html> while a learner page is open
 * (shared/styles/learnerTextSize.css, shared/utils/learnerTextSize.js).
 * With the size at Normal nothing sets `--tx`, so every size is multiplied by
 * 1 and is exactly the number in the stylesheet.
 *
 * Why the words and not the page: teachers' Text size ZOOMS the page (see
 * --teacher-text-zoom in index.css). On a 360px phone a zoom of 1.3 leaves a
 * learner a 277px page, narrower than any screen the learner pages are laid
 * out for, and it moves the places a finger points at in the map, label and
 * "tap the spot" activities. Bigger words on the same page wrap instead.
 *
 * Left alone, on purpose:
 *   • sizes that follow a parent (em, %) — the parent has already grown;
 *   • sizes worked out from the box they must fit (cqi, or the --w/--h/--ems
 *     family), which would spill out of it;
 *   • sizes in pt: printed paper;
 *   • `html`/`:root`, because rem would then grow every gap and picture too;
 *   • anything inside `@media print`;
 *   • the teachers', admin and Zedphonics stylesheets, where `--tx` is never
 *     set and the longer text would only be weight.
 */

const SCALE = 'var(--tx, 1)'

/** Stylesheets no learner page uses, or that size their words to the screen. */
const NOT_LEARNER = [
  /\/src\/editor\//,
  /\/src\/features\/(admin\w*|assessmentStudio|classTimetable|dashboardV2|lessonPlanStudio|marketing|parentPortal|studioFeedback|teacher\w*|uiAudit|visualStudio)\//,
  // Its card on the learner's Home is a learner card; the rest is Zedphonics.
  /\/src\/features\/zedphonics\/(?!components\/ZedphonicsCard\.css$)/,
  /\/src\/features\/notes\/guides\//,
  /\/src\/shared\/styles\/(assessmentStudio|dashboardV2|lessonStudio)\.css$/,
  /\/src\/shared\/components\/studio\w*\.css$/,
]

export function isLearnerStylesheet(file) {
  const path = String(file || '').replace(/\\/g, '/')
  return !NOT_LEARNER.some((re) => re.test(path))
}

const NUMBER = '(?:\\d+\\.?\\d*|\\.\\d+)'
const FIXED_LENGTH = new RegExp(`^${NUMBER}(px|rem)$`)
const FOLLOWS_PARENT = new RegExp(`(^|[^\\w.])${NUMBER}(em|ex|ch|%)`)
const FITS_A_BOX = /\dcq(w|h|i|b|min|max)\b|var\(--(w|h|z|u|p|tile|ems|size)\b/
const PRINTED = new RegExp(`${NUMBER}(pt|mm|cm|in)\\b`)
const IS_A_SIZE = new RegExp(`${NUMBER}(px|rem|vw|vh|vmin|vmax|svh|dvh)\\b|var\\(`)

/** The scaled form of a font-size, or null when it must stay as it is. */
export function scaleFontSize(value) {
  const v = value.trim()
  if (v.includes('--tx')) return null
  if (new RegExp(`^0(px|rem)?$`).test(v)) return null
  if (FOLLOWS_PARENT.test(v) || FITS_A_BOX.test(v) || PRINTED.test(v)) return null
  if (!IS_A_SIZE.test(v)) return null // inherit, unset, smaller, …
  return `calc(${v} * ${SCALE})`
}

/** A fixed line-height grows with its words, or two lines would overlap. */
export function scaleLineHeight(value) {
  const v = value.trim()
  return FIXED_LENGTH.test(v) && parseFloat(v) !== 0 ? `calc(${v} * ${SCALE})` : null
}

/** `font: 700 15px/1.2 Lexend` — only the size and a fixed line-height move. */
export function scaleFontShorthand(value) {
  const m = value.match(new RegExp(`^((?:[a-z]+|\\d{3})\\s+)*?(${NUMBER}(?:px|rem))(\\s*/\\s*([^\\s,]+))?(?=\\s)`))
  if (!m) return null
  const [whole, , size, slash, line] = m
  const before = whole.slice(0, whole.length - size.length - (slash ? slash.length : 0))
  const after = line ? `/${scaleLineHeight(line) || line}` : ''
  return `${before}calc(${size} * ${SCALE})${after}${value.slice(whole.length)}`
}

function inPrint(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === 'atrule' && (p.name === 'page' || (p.name === 'media' && /\bprint\b/.test(p.params)))) return true
  }
  return false
}

const ROOT_ONLY = /^\s*(html|:root)\s*$/

function setsRem(rule) {
  return rule.type === 'rule' && rule.selectors.some((s) => ROOT_ONLY.test(s))
}

export default function textScale() {
  return {
    postcssPlugin: 'learner-text-scale',
    OnceExit(root) {
      if (!isLearnerStylesheet(root.source?.input?.file)) return
      root.walkDecls(/^(font|font-size|line-height)$/, (decl) => {
        const rule = decl.parent
        if (rule.type !== 'rule' || setsRem(rule) || inPrint(decl)) return
        let next = null
        if (decl.prop === 'font-size') next = scaleFontSize(decl.value)
        else if (decl.prop === 'font') next = scaleFontShorthand(decl.value)
        else {
          // One line centred in a box of a fixed height: a taller line would
          // push the words out of the middle.
          const boxed = rule.nodes.some((n) => n.type === 'decl' && n.prop === 'height' && FIXED_LENGTH.test(n.value.trim()))
          next = boxed ? null : scaleLineHeight(decl.value)
        }
        if (next) decl.value = next
      })
    },
  }
}
textScale.postcss = true
