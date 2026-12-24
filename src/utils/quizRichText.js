import { sanitizeQuizRichHTML } from '../editor/utils/sanitize.js'
import { stripImportJunkChars } from './textJunk.js'
import { latexToUnicode } from './latexToUnicode.js'
import {
  toHTML as tiptapJsonToHtml,
  hydrateVerticalArithmetic,
  hydrateFractions,
  hydrateNumberBases,
} from '../editor/utils/safeRender.js'

const STRIP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'META', 'LINK'])
const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'BR',
  'STRONG',
  'EM',
  'U',
  'S',
  // <mark> carries an intentional highlight from the exam paper (e.g. a
  // comprehension question asking "what does the highlighted word mean?").
  // Keep it in sync with QUIZ_RICH_ALLOWED_TAGS in src/editor/utils/sanitize.js
  // — dropping it here flattens highlights on edit (the past-papers-flatten bug).
  'MARK',
  'SUB',
  'SUP',
  'UL',
  'OL',
  'LI',
  'SPAN',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  // Headings & blockquote — common in pasted past-paper content. Before this
  // was added, paste would unwrap <h1>/<h2>/<h3>/<blockquote> (text survives,
  // structure is lost) causing past papers to visibly flatten after edits.
  'H1',
  'H2',
  'H3',
  'BLOCKQUOTE',
])
const TAG_ALIASES = {
  B: 'strong',
  I: 'em',
  STRIKE: 's',
  FONT: 'span',
}
const BLOCK_TAGS = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'H1', 'H2', 'H3', 'BLOCKQUOTE'])
const SAFE_TEXT_ALIGN = new Set(['left', 'center', 'right'])
const SAFE_CLASS_NAMES = new Set(['mnode', 'etable', 'vert-arith', 'math-frac', 'num-base'])
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgb(a)?\([\d\s,.%]+\)|hsl(a)?\([\d\s,.%]+\)|transparent|currentcolor|inherit)$/i
// Only a real HTML tag makes a value HTML. A teacher may type "Write the <word>
// that fits" or "a<b and c>d"; read as HTML, those words were thrown away. So
// the name must be an HTML one, and what follows it an attribute or the ">".
const HTML_TAG_NAMES = 'a|abbr|article|aside|audio|b|big|blockquote|body|br|button|caption|center|cite|code|col|colgroup|dd|del|div|dl|dt|em|embed|figcaption|figure|font|footer|form|h[1-6]|head|header|hr|html|i|iframe|img|input|ins|kbd|li|link|main|mark|math|meta|nav|object|ol|p|picture|pre|q|s|samp|script|section|select|small|source|span|strike|strong|style|sub|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|tr|tt|u|ul|video|wbr'
const HTML_RE = new RegExp(`</?(?:${HTML_TAG_NAMES})(?:\\s*/?>|\\s+(?:data-[\\w-]+|[a-z][\\w:-]*\\s*=)[^>]*>)`, 'i')
const KATEX_VERSION = '0.16.11'

let katexLoaderPromise = null

function canUseDom() {
  return typeof window !== 'undefined' && typeof document !== 'undefined' && typeof DOMParser !== 'undefined'
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/'/g, '&#39;')
}

function normalizeLineBreaks(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n')
}

function cleanColorValue(value) {
  const normalized = String(value ?? '').trim().toLowerCase()
  return COLOR_RE.test(normalized) ? normalized : ''
}

function cleanStyleAttribute(styleValue) {
  const next = []

  String(styleValue ?? '')
    .split(';')
    .map(rule => rule.trim())
    .filter(Boolean)
    .forEach(rule => {
      const separator = rule.indexOf(':')
      if (separator === -1) return

      const property = rule.slice(0, separator).trim().toLowerCase()
      const rawValue = rule.slice(separator + 1).trim()

      if (property === 'text-align') {
        const normalized = rawValue.toLowerCase()
        if (SAFE_TEXT_ALIGN.has(normalized)) next.push(`text-align:${normalized}`)
        return
      }

      if (property === 'color' || property === 'background-color') {
        const clean = cleanColorValue(rawValue)
        if (clean) next.push(`${property}:${clean}`)
      }
    })

  return next.join(';')
}

function plainTextToHtml(value) {
  const text = normalizeLineBreaks(value).trim()
  if (!text) return ''

  return text
    .split(/\n{2,}/)
    .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

function replaceElement(element, tagName, doc) {
  const replacement = doc.createElement(tagName)

  for (const { name, value } of Array.from(element.attributes)) {
    if (name.toLowerCase() === 'color' && tagName === 'span') {
      replacement.setAttribute('style', `color:${value}`)
      continue
    }
    replacement.setAttribute(name, value)
  }

  while (element.firstChild) {
    replacement.appendChild(element.firstChild)
  }

  element.parentNode?.replaceChild(replacement, element)
  return replacement
}

function cleanCellSpan(value) {
  const numeric = Number.parseInt(String(value ?? '').trim(), 10)
  if (!Number.isFinite(numeric)) return ''
  return String(Math.min(Math.max(numeric, 1), 12))
}

function sanitizeElementAttributes(element) {
  const tagName = element.tagName.toUpperCase()
  const originalAttributes = Array.from(element.attributes)

  originalAttributes.forEach(attribute => element.removeAttribute(attribute.name))

  let hasMathClass = false

  originalAttributes.forEach(attribute => {
    const name = attribute.name.toLowerCase()
    const value = String(attribute.value ?? '')

    if (name.startsWith('on')) return

    if (name === 'class') {
      const classes = value
        .split(/\s+/)
        .map(item => item.trim())
        .filter(item => SAFE_CLASS_NAMES.has(item))
      if (classes.length) {
        element.setAttribute('class', classes.join(' '))
        hasMathClass = classes.includes('mnode')
      }
      return
    }

    if (name === 'style') {
      const cleanStyle = cleanStyleAttribute(value)
      if (cleanStyle) element.setAttribute('style', cleanStyle)
      return
    }

    if (name === 'align') {
      const normalized = value.trim().toLowerCase()
      if (SAFE_TEXT_ALIGN.has(normalized)) {
        const previousStyle = element.getAttribute('style')
        const nextStyle = [previousStyle, `text-align:${normalized}`].filter(Boolean).join(';')
        element.setAttribute('style', cleanStyleAttribute(nextStyle))
      }
      return
    }

    // Accept both `data-latex` (legacy editor) and `data-math-latex`
    // (Tiptap MathInline extension). Normalise to `data-latex` so the rest
    // of the pipeline — renderMathInElement, serializeEditorElement,
    // sanitizeQuizRichHTML — sees a single canonical form.
    if (
      tagName === 'SPAN' &&
      (hasMathClass || value) &&
      (name === 'data-latex' || name === 'data-math-latex')
    ) {
      element.setAttribute('data-latex', value)
      return
    }

    if (tagName === 'SPAN' && name === 'data-display') {
      element.setAttribute('data-display', value === 'true' ? 'true' : 'false')
      return
    }

    if ((tagName === 'TD' || tagName === 'TH') && (name === 'colspan' || name === 'rowspan')) {
      const cleanSpan = cleanCellSpan(value)
      if (cleanSpan) element.setAttribute(name, cleanSpan)
    }

    // ── Grade-7 math blocks ──
    // Vertical-arithmetic <div> wrapper. The hydrator rebuilds the visual
    // children from these data-* attributes, so we just need to preserve
    // them through every sanitisation pass.
    if (tagName === 'DIV' && (
      name === 'data-vertical-arithmetic' ||
      name === 'data-operator' ||
      name === 'data-lines' ||
      name === 'data-answer' ||
      name === 'data-working'
    )) {
      element.setAttribute(name, value)
      return
    }
    // Fraction <span>. Numerator/denominator (plus optional whole-number
    // for mixed fractions) stored as data-*; the renderer stacks them.
    if (tagName === 'SPAN' && (
      name === 'data-math-fraction' ||
      name === 'data-whole' ||
      name === 'data-num' ||
      name === 'data-den'
    )) {
      element.setAttribute(name, value)
      return
    }
    // Number-base <span>: 313 with subscript base 5 → 313₅.
    if (tagName === 'SPAN' && (
      name === 'data-number-base' ||
      name === 'data-number' ||
      name === 'data-base'
    )) {
      element.setAttribute(name, value)
      return
    }
  })

  if (tagName === 'SPAN' && element.getAttribute('data-latex') && !element.classList.contains('mnode')) {
    element.setAttribute('class', 'mnode')
  }

  if (tagName === 'SPAN' && element.classList.contains('mnode') && !element.getAttribute('data-latex')) {
    element.removeAttribute('class')
  }

  if (tagName === 'TABLE' && !element.classList.contains('etable')) {
    element.setAttribute('class', 'etable')
  }
}

function sanitizeDomNode(node, doc) {
  if (node.nodeType === Node.TEXT_NODE) return
  if (node.nodeType !== Node.ELEMENT_NODE) {
    node.parentNode?.removeChild(node)
    return
  }

  let element = node
  const alias = TAG_ALIASES[element.tagName.toUpperCase()]
  if (alias) {
    element = replaceElement(element, alias, doc)
  }

  const tagName = element.tagName.toUpperCase()
  if (STRIP_TAGS.has(tagName)) {
    element.parentNode?.removeChild(element)
    return
  }

  if (!ALLOWED_TAGS.has(tagName)) {
    const children = Array.from(element.childNodes)
    children.forEach(child => {
      element.parentNode?.insertBefore(child, element)
      sanitizeDomNode(child, doc)
    })
    element.parentNode?.removeChild(element)
    return
  }

  Array.from(element.childNodes).forEach(child => sanitizeDomNode(child, doc))
  sanitizeElementAttributes(element)
}

function normalizeSanitizedHtml(html) {
  if (!canUseDom()) return String(html ?? '').trim()

  const doc = new DOMParser().parseFromString(`<body>${String(html ?? '')}</body>`, 'text/html')
  Array.from(doc.body.childNodes).forEach(node => sanitizeDomNode(node, doc))
  const output = doc.body.innerHTML.trim()
  if (output === '<br>' || !output) return ''
  // Final defensive pass: DOMPurify enforces the tag/attr allow-list on top of
  // our own normalisation. If anything upstream ever leaks a tag or attribute
  // we didn't expect (e.g. from pasted rich text or future refactors), the
  // battle-tested library catches it — two layers instead of one.
  return sanitizeQuizRichHTML(output)
}

/**
 * Convert a LaTeX fragment into a human-readable plain-text/Unicode string.
 *
 * KaTeX math nodes are stored as `<span class="mnode" data-latex="…">`. They
 * render with JavaScript in the live app, but the paper exports (PDF print
 * window, DOCX) and the studio Preview don't run KaTeX — so without this the
 * options/stems carrying math came out blank or as raw `\frac{1}{3}` markup.
 * This keeps the common Zambian primary-maths notation (×, ÷, fractions,
 * powers, π, °, √, ≤/≥) readable. Unknown commands degrade gracefully: their
 * braced argument is kept and the backslash command is dropped.
 */
/**
 * Convert a LaTeX fragment into a human-readable plain-text/Unicode string.
 *
 * KaTeX math nodes are stored as `<span class="mnode" data-latex="…">`. They
 * render with JavaScript in the live app, but the paper exports (PDF print
 * window, DOCX) and the studio Preview don't run KaTeX — so without this the
 * options/stems carrying math came out blank or as raw `\frac{1}{3}` markup.
 *
 * The conversion itself lives in latexToUnicode.js, which PARSES rather than
 * pattern-matches. The ordered-regex version this replaced lost the bar of any
 * fraction whose numerator contained braces — the quadratic formula printed as a
 * product — and had no `\ce{}` handling at all, so chemistry printed without its
 * subscripts and mhchem's precipitate marker printed as the letter "v".
 *
 * Kept as a named export here because every caller and test already imports it
 * from this module.
 */
export function latexToReadableText(latex) {
  return latexToUnicode(latex)
}

export function isRichTextHtml(value) {
  return HTML_RE.test(String(value ?? ''))
}

// Detect a Tiptap doc — either the live object or its JSON-stringified form.
// Returns the doc object if recognised, otherwise null. Without this guard
// ensureRichTextHtml would treat the JSON literal as plain text and escape it
// into <p>{&quot;type&quot;:&quot;doc&quot;...}</p> at save time.
function asTiptapDoc(value) {
  if (value && typeof value === 'object' && value.type === 'doc' && Array.isArray(value.content)) {
    return value
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (parsed && parsed.type === 'doc' && Array.isArray(parsed.content)) return parsed
      } catch { /* not JSON */ }
    }
  }
  return null
}

export function ensureRichTextHtml(value) {
  const tiptapDoc = asTiptapDoc(value)
  if (tiptapDoc) {
    const html = normalizeSanitizedHtml(tiptapJsonToHtml(tiptapDoc))
    return html
  }

  const input = String(value ?? '')
  if (!input.trim()) return ''
  const normalized = normalizeSanitizedHtml(isRichTextHtml(input) ? input : plainTextToHtml(input))
  if (!normalized) return ''
  if (!/\bdata-latex=/.test(normalized) && !/<table\b/i.test(normalized) && !richTextToPlainText(normalized).replace(/\s+/g, '').trim()) {
    return ''
  }
  return normalized
}

export function richTextToPlainText(value) {
  // A Tiptap doc is walked directly — it has no HTML to parse. Both shapes the
  // editor produces are accepted: the live object held in section state, and
  // the JSON string `serializeRichField` writes to Firestore.
  //
  // Without this the doc fell through to `String(value)` below, which is how a
  // reopened paper printed "[object Object]" in the builder's question box and
  // its raw `{"type":"doc",…}` on the preview page. Both callers asked the
  // right function for plain text; the function only knew one of the three
  // shapes it was being handed.
  const tiptapDoc = asPlainTextTiptapDoc(value)
  if (tiptapDoc) return tiptapDocToPlainText(tiptapDoc)

  const input = String(value ?? '')
  if (!input.trim()) return ''
  if (!canUseDom()) {
    if (!isRichTextHtml(input)) return input.replace(/\s+/g, ' ').trim()
    return input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  }

  // The rich-HTML branch may carry text that originally came from the DOM
  // (editor content, pasted markup). Run it through the DOMPurify-backed
  // quiz allow-list before re-parsing so nothing executable is ever
  // re-interpreted as HTML; the plain-text branch is already escaped by
  // plainTextToHtml. Text content is preserved either way, which is all
  // this function extracts.
  const htmlInput = isRichTextHtml(input) ? sanitizeQuizRichHTML(input) : plainTextToHtml(input)
  const doc = new DOMParser().parseFromString(`<body>${htmlInput}</body>`, 'text/html')
  const pieces = []

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      pieces.push(node.textContent ?? '')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return

    const element = node
    const tagName = element.tagName.toUpperCase()

    if (tagName === 'BR') {
      pieces.push('\n')
      return
    }

    if (element.classList.contains('mnode')) {
      pieces.push(latexToReadableText(element.getAttribute('data-latex') || element.textContent || ''))
      pieces.push(' ')
      return
    }

    // Grade-7 math blocks read out as a plain-text representation so AI
    // verifiers, search, and the OCR-export plain fallback all see
    // human-readable content.
    if (element.classList.contains('math-frac')) {
      const w = element.getAttribute('data-whole') || ''
      const n = element.getAttribute('data-num') || ''
      const d = element.getAttribute('data-den') || ''
      pieces.push(`${w ? `${w} ` : ''}${n}/${d}`.trim())
      pieces.push(' ')
      return
    }
    if (element.classList.contains('num-base')) {
      const n = element.getAttribute('data-number') || ''
      const b = element.getAttribute('data-base') || ''
      pieces.push(b ? `${n}_${b}` : n)
      pieces.push(' ')
      return
    }
    if (element.classList.contains('vert-arith')) {
      const op = element.getAttribute('data-operator') || '+'
      const lines = (element.getAttribute('data-lines') || '').split('|')
      const answer = element.getAttribute('data-answer') || ''
      const summary = `${lines.join(` ${op} `)} = ${answer || '___'}`
      pieces.push('\n')
      pieces.push(summary.trim())
      pieces.push('\n')
      return
    }

    const isCell = tagName === 'TD' || tagName === 'TH'
    const isRow = tagName === 'TR'

    if (BLOCK_TAGS.has(tagName)) pieces.push('\n')
    Array.from(element.childNodes).forEach(walk)
    if (isCell) pieces.push('\t')
    if (isRow) pieces.push('\n')
    if (BLOCK_TAGS.has(tagName)) pieces.push('\n')
  }

  Array.from(doc.body.childNodes).forEach(walk)

  // Strip DOCX-to-text garbage here too (not just at import) so content
  // already stored in Firestore renders cleanly without a data migration.
  // See src/utils/textJunk.js. U+00A0 is normalised to a real space after.
  return stripImportJunkChars(pieces.join(''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/**
 * Re-exported, not defined here.
 *
 * "This question is empty" is the most-hit blocking rule on a paper, and it was
 * the last one the server could not run — this implementation reached for
 * DOMParser. It now lives in the shared assessment package, DOM-free, so the
 * studio and the export callable reach the same verdict about the same
 * question. The swap is proven against this file's own DOM behaviour over a
 * corpus, with every deliberate difference named: see
 * src/utils/richTextContentParity.spec.js.
 */
export { richTextHasContent } from '../../functions/shared/assessment/richTextContentCore.js'

// Tiptap node types that carry NO formatting on their own — a document built
// only from these (with no marks) is "just plain text".
const PLAIN_TIPTAP_NODES = new Set(['doc', 'paragraph', 'text', 'hardBreak', 'hard_break'])

function tiptapDocHasFormatting(node) {
  if (!node || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some(tiptapDocHasFormatting)
  // A special node (fraction, math, number-base, table, image, list…) means
  // there's formatting/structure a plain textarea would destroy.
  if (node.type && !PLAIN_TIPTAP_NODES.has(node.type)) return true
  // Any mark on a text run (bold / italic / underline / sup / sub…).
  if (Array.isArray(node.marks) && node.marks.length > 0) return true
  if (Array.isArray(node.content)) return node.content.some(tiptapDocHasFormatting)
  return false
}

/**
 * True when a rich-text value carries formatting (marks or non-paragraph
 * nodes) that a plain `<textarea>` round-trip would silently destroy.
 *
 * Plain text — or a Tiptap/HTML doc that's only paragraphs of unmarked text —
 * returns false, so the quick builder can safely keep editing it as plain text.
 * Accepts Tiptap JSON (object or stringified), HTML, or plain strings.
 */
export function richTextHasFormatting(value) {
  if (value == null || value === '') return false
  if (typeof value === 'object') return tiptapDocHasFormatting(value)
  if (typeof value !== 'string') return false
  const s = value.trim()
  if (!s) return false
  if (s.startsWith('{') || s.startsWith('[')) {
    try { return tiptapDocHasFormatting(JSON.parse(s)) } catch { return false }
  }
  if (s.startsWith('<')) {
    // HTML: formatting if any tag other than paragraph / line-break remains.
    const stripped = s.replace(/<\/?p\b[^>]*>/gi, '').replace(/<br\s*\/?>/gi, '')
    return /<[a-z!/][^>]*>/i.test(stripped)
  }
  return false
}

/**
 * A Tiptap doc, whether handed over live (the shape the editor holds and
 * `RichEditor` emits) or stringified (the shape `serializeRichField` persists).
 *
 * Deliberately looser than `asTiptapDoc` above, which also demands
 * `Array.isArray(content)`: a doc with no content walks to '' here, which is
 * the right answer for plain text, whereas rejecting it would send the raw JSON
 * back to the caller.
 */
function asPlainTextTiptapDoc(value) {
  if (value && typeof value === 'object' && !Array.isArray(value) && value.type === 'doc') return value
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  // Cheap pre-check before JSON.parse, so ordinary text starting with `{` is
  // not parsed on every keystroke.
  if (!trimmed.startsWith('{') || !trimmed.includes('"type"') || !trimmed.includes('"doc"')) return null
  try {
    const parsed = JSON.parse(trimmed)
    return parsed && typeof parsed === 'object' && parsed.type === 'doc' ? parsed : null
  } catch {
    // Not JSON — legitimate user text that happens to start with `{`.
    return null
  }
}

function tiptapDocToPlainText(doc) {
  const out = []
  ;(doc.content || []).forEach(child => walkTiptapNode(child, out))
  return out
    .join('')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

// Walk a Tiptap document object and concatenate its visible text. Mirrors the
// block/inline rules of richTextToPlainText (paragraph → newline, hard_break
// → newline, table cells separated by tabs, math nodes by their LaTeX source).
function walkTiptapNode(node, out) {
  if (!node || typeof node !== 'object') return
  const type = node.type
  if (type === 'text') {
    if (typeof node.text === 'string') out.push(node.text)
    return
  }
  if (type === 'hardBreak' || type === 'hard_break') {
    out.push('\n')
    return
  }
  if (type === 'math' || type === 'inlineMath' || type === 'mathBlock' || type === 'mathInline') {
    const latex = node.attrs?.latex || node.attrs?.['data-latex'] || ''
    if (latex) out.push(`${latex} `)
    return
  }
  if (type === 'mathFraction') {
    const w = node.attrs?.whole || ''
    const n = node.attrs?.num || ''
    const d = node.attrs?.den || ''
    out.push(`${w ? `${w} ` : ''}${n}/${d}`.trim() + ' ')
    return
  }
  if (type === 'numberBase') {
    const n = node.attrs?.number || ''
    const b = node.attrs?.base || ''
    out.push(b ? `${n}_${b} ` : `${n} `)
    return
  }
  if (type === 'verticalArithmetic') {
    const op = node.attrs?.operator || '+'
    const lines = Array.isArray(node.attrs?.lines) ? node.attrs.lines : []
    const ans = node.attrs?.answer || ''
    out.push(`\n${lines.join(` ${op} `)} = ${ans || '___'}\n`)
    return
  }
  const isBlock =
    type === 'paragraph' || type === 'heading' || type === 'blockquote' ||
    type === 'bulletList' || type === 'orderedList' || type === 'listItem' ||
    type === 'codeBlock'
  const isCell = type === 'tableCell' || type === 'tableHeader'
  const isRow = type === 'tableRow'

  if (isBlock) out.push('\n')
  ;(node.content || []).forEach(child => walkTiptapNode(child, out))
  if (isCell) out.push('\t')
  if (isRow) out.push('\n')
  if (isBlock) out.push('\n')
}

/**
 * Extract plain text from any of the rich-text shapes used by the editor:
 *   - HTML string (legacy quizzes)
 *   - Tiptap JSON object { type: 'doc', content: [...] }
 *   - Tiptap JSON serialised as a string (current quizzes — see
 *     serializeRichField in quizSections.js)
 *   - plain string
 *
 * Now a straight delegation: `richTextToPlainText` understands all four shapes
 * itself. It did not, and that was the bug — the callers that broke were the
 * ones that did not KNOW they might be holding a doc, so they reached for the
 * shorter name and got "[object Object]" (the studio builder) or raw JSON (the
 * paper preview). Two implementations of "plain text of a rich value" is what
 * allowed one of them to be right and the other wrong; there is now one.
 */
export function extractRichTextPlain(value) {
  if (value == null) return ''
  return richTextToPlainText(value)
}

export function createMathNodeHtml(latex, displayMode = false) {
  const normalized = String(latex ?? '').trim()
  if (!normalized) return ''

  return `<span class="mnode" data-latex="${escapeAttribute(normalized)}" data-display="${displayMode ? 'true' : 'false'}">${escapeHtml(normalized)}</span>`
}

export function createTableHtml(rows = 2, columns = 2) {
  const safeRows = Math.min(Math.max(Number(rows) || 2, 1), 8)
  const safeColumns = Math.min(Math.max(Number(columns) || 2, 1), 6)
  const body = Array.from({ length: safeRows }, () => (
    `<tr>${Array.from({ length: safeColumns }, () => '<td><br></td>').join('')}</tr>`
  )).join('')

  return `<table class="etable"><tbody>${body}</tbody></table><p><br></p>`
}

export function serializeEditorElement(editorElement) {
  if (!editorElement) return ''
  const clone = editorElement.cloneNode(true)

  // Math nodes: the ONLY authoritative source of the node's content is the
  // `data-latex` / `data-math-latex` attribute, never `textContent`. After
  // KaTeX renders, textContent becomes the rendered glyphs (Σ, π, →, arrows,
  // fraction chars). Falling back to textContent when the attribute is empty
  // was how those glyphs leaked back into question text as literal characters
  // on every save-reload cycle. A math node with no LaTeX is broken data —
  // delete it rather than immortalising the rendered glyph.
  clone.querySelectorAll('.mnode').forEach(node => {
    const latex = (
      node.getAttribute('data-latex') ||
      node.getAttribute('data-math-latex') ||
      ''
    ).trim()
    if (!latex) {
      node.remove()
      return
    }
    // Normalise to the canonical attribute name going forward.
    node.setAttribute('data-latex', latex)
    node.removeAttribute('data-math-latex')
    node.textContent = latex
    node.removeAttribute('contenteditable')
    node.removeAttribute('spellcheck')
  })

  clone.querySelectorAll('[contenteditable]').forEach(node => node.removeAttribute('contenteditable'))
  clone.querySelectorAll('[spellcheck]').forEach(node => node.removeAttribute('spellcheck'))

  return ensureRichTextHtml(clone.innerHTML)
}

export function loadKaTeXAssets() {
  if (!canUseDom()) return Promise.resolve(null)
  if (window.katex?.render) return Promise.resolve(window.katex)
  if (katexLoaderPromise) return katexLoaderPromise

  katexLoaderPromise = new Promise(resolve => {
    const existingLink = document.querySelector('link[data-katex-styles="true"]')
    if (!existingLink) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css`
      link.setAttribute('data-katex-styles', 'true')
      document.head.appendChild(link)
    }

    const existingScript = document.querySelector('script[data-katex-script="true"]')
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(window.katex || null), { once: true })
      existingScript.addEventListener('error', () => resolve(null), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.js`
    script.async = true
    script.setAttribute('data-katex-script', 'true')
    script.onload = () => resolve(window.katex || null)
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })

  return katexLoaderPromise
}

export function renderMathInElement(container) {
  if (!container) return

  const katex = window.katex
  container.querySelectorAll('.mnode').forEach(node => {
    // Only trust the attribute. Falling back to textContent re-ingests the
    // already-rendered KaTeX glyphs (Σ, π, arrows, etc.) as "LaTeX" and
    // immortalises them in the next save. If the attribute is missing or
    // empty, the node is broken — leave it empty.
    const latex = (
      node.getAttribute('data-latex') ||
      node.getAttribute('data-math-latex') ||
      ''
    ).trim()
    const displayMode = node.getAttribute('data-display') === 'true'

    node.setAttribute('contenteditable', 'false')
    node.setAttribute('spellcheck', 'false')

    if (!latex) {
      node.textContent = ''
      return
    }

    if (katex?.render) {
      try {
        katex.render(latex, node, {
          throwOnError: false,
          displayMode,
          strict: 'ignore',
        })
        return
      } catch (error) {
        console.error('KaTeX render failed:', error)
      }
    }

    node.textContent = latex
  })

  // Grade-7 math blocks share this renderer too — the editor viewer,
  // quiz runner, and quiz preview all flow through here.
  hydrateVerticalArithmetic(container)
  hydrateFractions(container)
  hydrateNumberBases(container)
}

export function normalizeRichTextPayload(value) {
  return ensureRichTextHtml(value)
}
