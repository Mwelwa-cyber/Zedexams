/**
 * The admin user list's column rules, read from the stylesheet.
 *
 * jsdom does not evaluate container queries, so a component spec cannot see
 * which layout applies at a given width. These are the layout facts the fix
 * for the squeezed User column rests on, checked on the CSS text.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(resolve(here, 'adminUsersList.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const toRem = (v) => Number(v.replace('rem', ''))

/** Each `@container (min-width: Nrem) { … }` block, with its threshold. */
function containerBlocks() {
  const out = []
  const re = /@container\s*\(min-width:\s*([\d.]+)rem\)\s*\{/g
  let m
  while ((m = re.exec(css))) {
    let depth = 1
    let i = re.lastIndex
    while (depth && i < css.length) {
      if (css[i] === '{') depth += 1
      if (css[i] === '}') depth -= 1
      i += 1
    }
    out.push({ min: Number(m[1]), body: css.slice(re.lastIndex, i - 1) })
  }
  return out
}

describe('admin user list columns', () => {
  it('follows the list width with a container query, not the viewport', () => {
    expect(css).toMatch(/\.admin-users-table\s*\{[^}]*container-type:\s*inline-size/)
    expect(css).not.toMatch(/@media/)
  })

  it('never lets the User column shrink below 12rem, and the columns fit the container they switch on at', () => {
    const blocks = containerBlocks()
    expect(blocks.length).toBe(2)
    for (const { min, body } of blocks) {
      const cols = body.match(/grid-template-columns:\s*([^;]+);/)[1].trim()
      const userMin = cols.match(/^minmax\(([\d.]+)rem/)
      expect(userMin, `User column has a floor at ${min}rem`).not.toBeNull()
      expect(toRem(userMin[1])).toBeGreaterThanOrEqual(12)
      const fixed = cols.replace(/^minmax\([^)]*\)\s*/, '').split(/\s+/).map(toRem)
      const columns = fixed.length + 1
      const gap = toRem(body.match(/column-gap:\s*([\d.]+rem)/)?.[1] ?? '1rem')
      // px-5 on each row = 2.5rem of padding inside the container.
      const needed = toRem(userMin[1]) + fixed.reduce((a, b) => a + b, 0) + gap * (columns - 1) + 2.5
      expect(needed, `layout at ${min}rem needs ${needed}rem`).toBeLessThanOrEqual(min)
    }
  })

  it('names every column in each layout', () => {
    for (const area of ['user', 'role', 'grade', 'status', 'joined', 'signin', 'actions']) {
      expect(css).toContain(`[data-col='${area}'] { grid-area: ${area}; }`)
    }
  })
})
