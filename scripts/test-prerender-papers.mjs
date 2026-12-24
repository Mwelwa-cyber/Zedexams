import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { paperPages, papersSitemap, usablePapers } from './prerenderPapers.mjs'
import { paperPageWords } from '../src/shared/utils/paperPageWords.js'

const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const maths = { id: 'm25', slug: 'maths-2025', title: 'Grade 7 Mathematics 2025 "A" & <B>', grade: '7', subject: 'mathematics', year: 2025, source: 'ecz', quizId: 'q', quizStatus: 'attached' }
const mock = { id: 'e24', title: 'Grade 7 English mock', grade: '7', subject: 'english', year: 2024, source: 'prisca', paperNumber: 1, quizStatus: 'pending' }

// Words: only what is known about that paper.
assert.equal(paperPageWords(maths).description, 'Grade 7 Mathematics 2025 past paper, ECZ. Practise questions from it on your phone and see your mark.')
assert.equal(paperPageWords(mock).description, 'Grade 7 English 2024 past paper, Paper 1, PRISCA mock. Read it on your phone with a free account.')
assert.ok(!paperPageWords({ ...mock, source: null }).description.includes('ECZ'), 'a paper with no source is not called ECZ')

const pages = paperPages(shell, [maths, mock])
assert.deepEqual(Object.keys(pages), ['/papers/m25', '/papers/m25/maths-2025', '/papers/e24'])
const html = pages['/papers/m25']
assert.equal((html.match(/<title>/g) || []).length, 1)
assert.ok(html.includes('<title>Grade 7 Mathematics 2025 &quot;A&quot; &amp; &lt;B&gt; — ZedExams</title>'))
assert.ok(html.includes('<link rel="canonical" href="https://zedexams.com/papers/m25/maths-2025" />'))
assert.ok(html.includes('<meta property="og:url" content="https://zedexams.com/papers/m25/maths-2025" />'))
assert.ok(html.includes('/images/share/papers.jpg'))
assert.ok(!html.includes('/images/share/zedexams.jpg'))
assert.ok(html.includes('type="module"'), 'the page still starts the app')
assert.ok(!html.includes('ZedExams needs JavaScript'))

// The site map lists each paper once, at the same address its page names.
const xml = papersSitemap([maths, mock])
assert.deepEqual([...xml.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]), ['https://zedexams.com/papers/m25/maths-2025', 'https://zedexams.com/papers/e24'])

// Anything that is not a safe paper is dropped; a failed read is an empty list.
assert.deepEqual(usablePapers([maths, null, { id: '../x', title: 'x' }, { id: 'ok', slug: '../x', title: 'x' }, { id: 'no-title' }]), [maths])
assert.deepEqual(usablePapers(undefined), [])
console.log('prerender papers: ok')
