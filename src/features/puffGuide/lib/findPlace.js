/**
 * Finds the box or button that Puff speaks of on the page a teacher is on.
 *
 * It goes by the words a teacher reads there (a label, the name of a button),
 * so no studio needs to know about Puff. When a page does not have the place
 * now, because it comes later or the plan does not open it, the answer is null:
 * Puff still says its line, without a light.
 *
 * A place is [kind, label, choices or a selector, name], from parts.js.
 */

const CONTROLS = 'select, input:not([type=hidden]), textarea, [role=combobox], [role=listbox], [role=radiogroup], [role=switch], button[aria-haspopup]'
const PRESSED = 'button, a, summary, [role=button], [role=tab], [role=radio], [role=switch], [role=option], label'
const WORDS = 'label, legend, h1, h2, h3, h4, h5, p, span, div, strong, b, th, dt, caption, summary, button'

/** Numbers change from teacher to teacher ("Insert as Q3"), arrows and stars are only decoration. */
export const plain = (text) => String(text ?? '').toLowerCase().replace(/[’']/g, '').replace(/\d+/g, '#').replace(/[^a-z#&/.]+/g, ' ').trim()

const own = (el) => el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || ''
// A button with a title and a line under it: in textContent the two run into one word.
const apart = (el) => (el.childElementCount && !el.getAttribute('aria-label') ? [...el.childNodes].map((n) => (n.childElementCount ? apart(n) : n.textContent)).join(' ') : '')

function seen(el) {
  if (el.closest('[data-puff], [hidden], [aria-hidden=true], .sr-only')) return false
  return typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true }) : true
}

const same = (a, b) => a.toLowerCase().replace(/\s+/g, ' ').trim() === b.toLowerCase().trim()

/** 4: as it is written, numbers too. 3: the very words. 2: it begins with them. 1: it has them inside. */
function fits(text, words, written = '') {
  if (written && same(text, written)) return 4
  const t = plain(text)
  if (!t || !words) return 0
  if (t === words) return 3
  if (t.startsWith(`${words} `)) return 2
  return ` ${t} `.includes(` ${words} `) ? 1 : 0
}

/** The element whose words fit best, at least this well; of two the same, the one with less in it. */
function best(root, selector, written, textOf = own, least = 1) {
  const words = plain(written)
  let found = null
  let score = 0
  for (const el of root.querySelectorAll(selector)) {
    const text = textOf(el)
    if (!text.trim() || text.length > written.length + 160) continue
    const how = fits(text, words, written) || fits(apart(el), words)
    const mine = how < least ? 0 : how * 1000 - text.length
    if (mine > 0 && (!found || mine > score) && seen(el)) { found = el; score = mine }
  }
  return found
}

/** A button. One word such as "AI" or "Add" is on many others: that button has to begin with it. */
const button = (root, label) => best(root, PRESSED, label, own, plain(label).includes(' ') ? 1 : 2)

/** The words that stand over a box, wherever the page put them. */
const heading = (root, label, least = 1) => best(root, WORDS, label, (el) => {
  const text = el.children.length > 3 ? '' : el.textContent ?? ''
  // Not a whole panel that has the words somewhere in it.
  return text.length > label.length + 60 && !plain(text).startsWith(plain(label)) ? '' : text
}, least)

function control(root, label) {
  const words = plain(label)
  for (const el of root.querySelectorAll(CONTROLS)) {
    const byId = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => root.ownerDocument?.getElementById(id)?.textContent ?? '').join(' ')
    if (fits(el.getAttribute('aria-label') || byId, words) === 3 && seen(el)) return el
  }
  const named = best(root, 'label, legend, .studio-label', label, (el) => {
    // A label may hold its own select: the choices inside are not its name.
    const copy = el.cloneNode(true)
    copy.querySelectorAll('select, option, textarea, button').forEach((x) => x.remove())
    return copy.textContent
  }) ?? heading(root, label, 3)
  if (named) {
    const inside = named.control ?? named.querySelector(CONTROLS)
    if (inside && seen(inside)) return inside
    for (let box = named.parentElement, up = 0; box && up < 4; box = box.parentElement, up += 1) {
      const next = [...box.querySelectorAll(CONTROLS)].find((el) => seen(el) && named.compareDocumentPosition(el) & 4)
      if (next) return next
    }
  }
  return [...root.querySelectorAll('input, textarea')].find((el) => fits(el.getAttribute('placeholder'), words) >= (words.includes(' ') ? 1 : 2) && seen(el)) ?? null
}

/** The smallest box that holds all of them. */
function around(els) {
  let box = els[0]
  while (box && !els.every((el) => box.contains(el))) box = box.parentElement
  return box
}

function choices(root, label, items) {
  const found = [...new Set(items.map((t) => button(root, t)).filter(Boolean))]
  const box = found.length > 1 && found.length * 2 >= items.length ? around(found) : null
  // Buttons far apart on the page are not one choice.
  if (box && !box.querySelector('h1, main')) return box
  if (label) {
    const named = heading(root, label)
    for (let box = named?.parentElement, up = 0; box && up < 3; box = box.parentElement, up += 1) if (box.querySelector(PRESSED)) return box
  }
  return found.find((el) => items.some((t) => fits(own(el), plain(t)) >= 2)) ?? null
}

const FILLED = 'input, select, textarea, button, a, li, table, dl, img'
/** The nearest box round a heading that has what the heading is about, and never the whole page. */
function under(named) {
  if (named.matches('h1')) return named.parentElement
  const most = named.closest('section, article, fieldset, [role=region]')
  // The first heading of a section is about all of it.
  const first = most?.querySelector('h1, h2, h3, h4, h5, legend, label')
  if (first && (first === named || first.contains(named) || named.contains(first))) return most
  let last = named
  for (let box = named.parentElement, up = 0; box && up < 4; box = box.parentElement, up += 1) {
    if (box === most) return box
    if (box.firstElementChild === named && named.nextElementSibling?.childElementCount > 1) return box
    if (box.querySelector('h1, nav, main') || box.matches('main, body')) return last
    if (!box.matches('header, [class*=head]') && ([...box.querySelectorAll(FILLED)].some((el) => !named.contains(el)) || box.childElementCount > 2)) return box
    last = box
  }
  return most ?? last
}

function part(root, label, items = []) {
  const heads = items.length ? [...root.querySelectorAll('table')].find((t) => seen(t) && items.filter((i) => plain(t.tHead?.textContent ?? '').includes(plain(i))).length * 2 > items.length) : null
  if (heads) return heads
  const named = label ? heading(root, label, 2) : null
  return named ? under(named) : null
}

/**
 * @param {ParentNode} root  the page, or the dialog that is open on it
 * @param {[string, string, (string[]|string|null)?]} place  a label "a|b" may read either way
 */
export function findPlace(root, [kind, labels, more]) {
  for (const label of labels.split('|')) {
    const found = findOne(root, kind, label, more ?? undefined)
    if (found) return found
  }
  return null
}

function findOne(root, kind, label, more) {
  if (kind === 'at') return [...root.querySelectorAll(more)].find(seen) ?? null
  if (kind === 'button' || kind === 'file') return button(root, label) ?? (kind === 'file' ? part(root, label) : null)
  if (kind === 'select' || kind === 'box' || kind === 'toggle') return control(root, label)
  if (kind === 'choice' || kind === 'tabs') return choices(root, label, more ?? [])
  if (kind === 'text') return heading(root, label, plain(label).includes(' ') ? 1 : 2)
  return part(root, label, more)
}

/**
 * What the page shows now: the dialog on top, or the page itself without the
 * menu beside it. `whole`: with the menu and the bars too.
 */
export function pageNow(doc = document, whole = false) {
  const dialogs = [...doc.querySelectorAll('[aria-modal=true]')].filter(seen)
  return dialogs.at(-1) ?? ((!whole && doc.querySelector('.tshell-root > main')) || doc.body)
}

/** What stands in a box, to know that a teacher has changed it. */
export function valueOf(el) {
  if (!el) return ''
  if ('value' in el && !/^(button|a)$/i.test(el.tagName)) return el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value
  return `${el.textContent}|${el.getAttribute('aria-checked') ?? ''}|${el.getAttribute('aria-pressed') ?? ''}`
}

const CHOSEN = '[aria-pressed=true], [aria-checked=true], [aria-selected=true], input:checked'
/** Whether a list or a choice has an answer already: from the teacher's profile, or a draft. */
export function isChosen(el) {
  if (!el) return false
  if (/^select$/i.test(el.tagName)) return Boolean(el.value)
  return el.matches(CHOSEN) || Boolean(el.querySelector(CHOSEN))
}

/** Whether more than one is ticked, as the days of a week: then one press is seldom all of it. */
export const isSeveral = (el) => (el?.querySelectorAll('[aria-pressed=true], [aria-checked=true], input[type=checkbox]:checked').length ?? 0) > 1

/** "Change": it opens a choice that was made, and makes none itself. */
export const opensAgain = (button) => /^change\b/i.test(own(button).trim())

/** Whether a place of this kind is filled in already, so that a teacher keeps it or changes it. */
export function isAnswered(el, kind) {
  if (!el) return false
  if (kind === 'box') return Boolean(el.value?.trim())
  // A switch is always one or the other.
  if (kind === 'toggle') return true
  // Some pages fold a choice that was made into one line with a Change button.
  return (kind === 'select' || kind === 'choice') && (isChosen(el) || (kind === 'choice' && [...el.querySelectorAll('button')].some(opensAgain)))
}

/** Whether a press on `target` is a press on `el`, or on the words that belong to it. */
export const isPressed = (el, target) => Boolean(el && (el.contains(target) || (el.id && target.closest(`label[for="${CSS.escape(el.id)}"]`))))
