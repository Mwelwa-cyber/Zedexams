/**
 * Every file and every printed page leaves the site through one of two doors:
 *
 *   src/utils/printDocument.js  opens the print window (website) or saves a
 *                               PDF (Android app, which cannot print and whose
 *                               window.open('') writes over the app itself);
 *   src/utils/saveBlob.js       clicks the download link (website) or writes
 *                               into the phone's Downloads (the app ignores
 *                               such a click, and nothing is saved).
 *
 * So no other file may open an empty window, call print() or click a download
 * link. And the empty window must never be opened with `noopener` or
 * `noreferrer`: the browser then opens it but returns null, and the teacher
 * gets a blank white page.
 *
 * Found by reading all of src/, not from a list: a list says nothing about the
 * file somebody adds tomorrow. Plain `node` script.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

const RULES = [
  {
    what: 'opens an empty window',
    pattern: /window\.open\(\s*(''|""|``|\))/g,
    allowed: ['src/utils/printDocument.js'],
    use: 'printHtml or openPrintWindow (src/utils/printDocument.js)',
  },
  {
    what: 'calls print()',
    pattern: /\.print\(\)/g,
    // StudioCanvas prints the page itself when the website's window is blocked.
    allowed: ['src/utils/printDocument.js', 'src/features/lessonPlanStudio/components/StudioCanvas.jsx'],
    use: 'printHtml (src/utils/printDocument.js)',
  },
  {
    what: 'clicks a download link',
    pattern: /\.download\s*=(?!=)|setAttribute\(\s*['"]download['"]/g,
    // AccountPanel asks isNativePlatform first and uses saveBlob in the app.
    allowed: ['src/utils/saveBlob.js', 'src/features/learnerSettings/panels/AccountPanel.jsx'],
    use: 'saveBlob, saveFileHere or saveTextHere (src/utils/saveBlob.js)',
  },
]

const stripComments = (code) => code
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')

export function strays(code, path) {
  const text = stripComments(code)
  return RULES.filter((rule) => !rule.allowed.includes(path) && text.match(rule.pattern))
}

const problems = []

// The rules must be able to fail.
for (const bad of ["window.open('', '_blank')", 'win.print()', "a.download = 'x.csv'", "a.setAttribute('download', 'x')"]) {
  if (strays(bad, 'src/x.js').length !== 1) problems.push(`the rule no longer sees: ${bad}`)
}
for (const fine of ["window.open(url, '_blank')", '// win.print()', "if (a.download === 'x') b()"]) {
  if (strays(fine, 'src/x.js').length) problems.push(`the rule wrongly refuses: ${fine}`)
}

let files = 0
for (const entry of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.jsx?$/.test(entry.name) || /\.(spec|test)\.jsx?$/.test(entry.name)) continue
  const full = join(entry.parentPath || entry.path, entry.name)
  const path = relative(root, full).replaceAll('\\', '/')
  files += 1
  for (const rule of strays(readFileSync(full, 'utf8'), path)) {
    problems.push(`${path} ${rule.what}. The Android app cannot do that: use ${rule.use}.`)
  }
}
if (files < 500) problems.push(`only ${files} files were read, so this guard is not looking at src/`)

const door = readFileSync(join(root, 'src/utils/printDocument.js'), 'utf8')
const opens = stripComments(door).match(/window\.open\(\s*''[^)]*\)/g) || []
if (!opens.length) problems.push('src/utils/printDocument.js no longer opens the print window')
if (opens.some((call) => /noopener|noreferrer/.test(call))) {
  problems.push('src/utils/printDocument.js opens the print window with noopener/noreferrer, which returns null')
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'))
  process.exit(1)
}
console.log(`✓ print and save doors: ${files} files read, none goes round them`)
