/**
 * What Puff may answer from: functions/puffAsk/puffFacts.json, made from the
 * words of its guide (src/features/puffGuide/lib/parts.js), because a function
 * cannot read src/. Run it after a change there: npm run puff:facts.
 * test:puff-ask fails while the two differ.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PARTS } from '../../src/features/puffGuide/lib/parts.js'

export const FACTS_FILE = fileURLToPath(new URL('../../functions/puffAsk/puffFacts.json', import.meta.url))

const booksToday = PARTS.find((p) => p.id === 'notes-guides')
/**
 * Books & Guides. Puff's recorded line still says that the books are not open
 * yet. They open with a switch of their own (featureFlags.booksForTeachers), so
 * these are the facts while it is on, and the old ones while it is off
 * (`closed`). The new line to record: docs/puff-answers.md.
 */
const BOOKS = {
  what: 'ZedExams’ own books, workbooks and worksheets are here, to read on your phone or computer.',
  steps: ['Press Open the book, or press Open on a workbook.', 'Then press a unit to read its pages.'],
  asks: [
    ['Can I read the whole book?', 'On Free you can read the first units of a book and the first pages of a workbook. With Pro or Max you can read all of it.'],
    ['Can I print a workbook or a worksheet?', 'Yes, on Max. Press Print on a workbook, or Choose sheets on the worksheets.'],
  ],
  more: [],
}

const plain = (p) => ({
  what: p.what, ...(p.fills ? { fills: p.fills } : {}),
  steps: p.steps.map((s) => s[1]), asks: p.asks.map((a) => [a[1], a[2]]), more: p.more.map((m) => m[1]),
})

export function factsOf(parts = PARTS) {
  return parts.map((p) => ({
    id: p.id, name: p.group === 'Settings' && p.name !== 'Settings' ? `${p.name} in Settings` : p.name, group: p.group,
    ...(p.id === 'notes-guides' ? { ...BOOKS, closed: plain(booksToday) } : plain(p)),
  }))
}
/** One part on a line, so that a change shows as the part it is in. */
export const factsText = (parts) => `[\n${factsOf(parts).map((p) => JSON.stringify(p)).join(',\n')}\n]\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const before = (() => { try { return readFileSync(FACTS_FILE, 'utf8') } catch { return '' } })()
  const text = factsText()
  if (text !== before) writeFileSync(FACTS_FILE, text)
  console.log(text === before ? 'Puff’s facts are up to date.' : 'Puff’s facts were written again.')
}
