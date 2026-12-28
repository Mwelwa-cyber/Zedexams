/**
 * A PDF of some of a PDF's pages, made in the browser with nothing but the file.
 * Pure; test:teacher-books-core.
 *
 * A set of worksheets is one file, and a teacher prints the ones they picked. A
 * PDF may be changed by writing at its end: what is said last is what counts. So
 * the file is left as it is and its list of pages is written again, with only
 * the picked ones. Every reader of PDFs knows this, and no page is redrawn.
 *
 * @param {Uint8Array} bytes the whole file
 * @param {object} inFile where things are in it, from the set's book.json:
 *   `kids` each page's object number in order, `pages` that of the list itself,
 *   and the file's own `root`, `size` and `xref` (the place of its table)
 * @param {number[]} picked page numbers from 1, in the order they come out
 * @returns {Uint8Array}
 */
export function pickPages(bytes, inFile, picked) {
  const { kids, pages, root, size, xref } = inFile
  const chosen = picked.map((n) => kids[n - 1])
  if (!chosen.length || !chosen.every(Boolean)) throw new Error('There is no such page in this file')
  const start = bytes.length + 1
  const list = `\n${pages} 0 obj\n<< /Type /Pages /Count ${chosen.length} /Kids [ ${chosen.map((k) => `${k} 0 R`).join(' ')} ] >>\nendobj\n`
  const table = `xref\n0 1\n0000000000 65535 f \n${pages} 1\n${String(start).padStart(10, '0')} 00000 n \n`
  const end = `trailer\n<< /Size ${size} /Root ${root} 0 R /Prev ${xref} >>\nstartxref\n${bytes.length + list.length}\n%%EOF\n`
  const more = new TextEncoder().encode(list + table + end)
  const out = new Uint8Array(bytes.length + more.length)
  out.set(bytes)
  out.set(more, bytes.length)
  return out
}
