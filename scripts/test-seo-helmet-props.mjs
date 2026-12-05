/**
 * Every <SeoHelmet> passes only props SeoHelmet declares.
 *
 * JSX silently accepts a misspelt prop, and SeoHelmet ignores what it does not
 * destructure — so `noindex` (instead of `noIndex`) dropped the robots tag on
 * four pages, Guardian Zone among them, without any warning anywhere.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const helmetSrc = readFileSync(join(root, 'src/shared/components/SeoHelmet.jsx'), 'utf8')
const sig = helmetSrc.match(/export default function SeoHelmet\(\{([\s\S]*?)\}\)/)
assert.ok(sig, 'could not read SeoHelmet props')
const DECLARED = new Set([...sig[1].matchAll(/^\s*(\w+)/gm)].map((m) => m[1]))
assert.ok(DECLARED.has('noIndex') && DECLARED.has('title'), 'SeoHelmet prop list looks wrong')

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* walk(p)
    else if (/\.jsx$/.test(name) && !/\.spec\.jsx$/.test(name)) yield p
  }
}

const bad = []
for (const file of walk(join(root, 'src'))) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/<SeoHelmet\b([\s\S]*?)\/>/g)) {
    // Top-level attribute names only: strip {...} expressions first.
    let attrs = m[1]
    let prev
    do { prev = attrs; attrs = attrs.replace(/\{[^{}]*\}/g, '') } while (attrs !== prev)
    attrs = attrs.replace(/"[^"]*"|'[^']*'/g, '')
    for (const [, name] of attrs.matchAll(/(?:^|\s)([A-Za-z][\w-]*)\s*(?==|\s|$)/g)) {
      if (!DECLARED.has(name)) bad.push(`${relative(root, file)}: <SeoHelmet ${name}>`)
    }
  }
}
assert.deepEqual(bad, [], `unknown SeoHelmet prop(s) — SeoHelmet ignores these:\n${bad.join('\n')}`)
console.log(`seo-helmet-props: every <SeoHelmet> uses declared props (${[...DECLARED].join(', ')})`)
