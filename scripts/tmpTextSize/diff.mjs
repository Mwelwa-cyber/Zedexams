import postcss from 'postcss'
import fs from 'node:fs'
import textScale from '../lib/textScale.mjs'
const file = process.cwd() + '/src/index.css'; const css = fs.readFileSync(file, 'utf8')
const plain = postcss([{ postcssPlugin: 'x', OnceExit() {} }]).process(css, { from: file }).css
console.log('plain same', plain === css)
const out = postcss([textScale()]).process(css, { from: file }).css
const back = out.replace(/calc\(((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*) \* var\(--tx, 1\)\)/g, '$1')
let a = 0; let b = 0; let n = 0
while (a < back.length && n < 6) { if (back[a] === css[b]) { a++; b++; continue } n++; console.log(JSON.stringify(css.slice(b - 90, b + 40)), '\n ->', JSON.stringify(back.slice(a - 90, a + 40))); const next = css.slice(b, b + 200); let k = 1; while (k < 60 && !next.startsWith(back.slice(a + k, a + k + 20))) k++; a += k }
