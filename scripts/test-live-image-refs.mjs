/**
 * The orphan audit must count every picture a document still shows as live.
 * It had its own short field list and missed stacked figures, passage
 * pictures and bank rows — files `--orphans --delete` would then remove.
 */
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { questionDocPaths, parentDocPaths, bankRowPaths, LIVE_REF_SOURCES } from './lib/liveImageRefs.mjs'

const B = 'examsprepzambia.firebasestorage.app'
const u = (p) => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(p)}?alt=media&token=t`
let passed = 0
const ok = (name, cond) => { assert.ok(cond, name); passed++; console.log(`  ✓ ${name}`) }

const q = {
  imageUrl: u('assessment-images/u/a.png'),
  images: [{ url: u('assessment-images/u/stacked.png') }],
  optionMedia: [{ imageUrl: u('assessment-images/u/opt.png') }, null],
  passage: { imageUrl: u('assessment-images/u/legacy-passage.png') },
}
const qp = new Set(questionDocPaths(q, B))
ok('a question\'s main picture is live', qp.has('assessment-images/u/a.png'))
ok('a question\'s STACKED figures are live (the old audit missed these)', qp.has('assessment-images/u/stacked.png'))
ok('option pictures are live', qp.has('assessment-images/u/opt.png'))
ok('a legacy embedded passage picture is live', qp.has('assessment-images/u/legacy-passage.png'))

const pp = parentDocPaths({ passages: [{ imageUrl: u('assessment-images/u/passage.png') }, {}] }, B)
ok('a passage picture on the PAPER document is live (the old audit missed these)', pp.includes('assessment-images/u/passage.png'))
ok('an empty document shows nothing', parentDocPaths({}, B).length === 0 && questionDocPaths(null, B).length === 0)

ok('question-bank rows are scanned', LIVE_REF_SOURCES.bankCollections.includes('questionBank'))
const bank = new Set(bankRowPaths({ data: JSON.stringify({ imageUrl: u('question-bank-images/b1/x/1-a.png'), images: [{ url: u('question-bank-images/b1/x/2-b.png') }] }) }, B))
ok('a bank row\'s pictures are read out of its JSON `data` (the old reading saw none)', bank.has('question-bank-images/b1/x/1-a.png') && bank.has('question-bank-images/b1/x/2-b.png'))
ok('a bank row with unreadable data shows nothing rather than throwing', bankRowPaths({ data: '{bad' }, B).length === 0)
ok('papers and quizzes are scanned for their own pictures', ['assessments', 'quizzes'].every((c) => LIVE_REF_SOURCES.parentCollections.includes(c)))

const audit = readFileSync(new URL('./audit-storage.mjs', import.meta.url), 'utf8')
ok('the audit reads its live set through this module, not a list of its own', /from "\.\/lib\/liveImageRefs\.mjs"/.test(audit) && /questionDocPaths\(/.test(audit) && /parentDocPaths\(/.test(audit) && /bankRowPaths\(/.test(audit))

ok('with no bucket name, a URL naming another bucket still counts as live', questionDocPaths({ imageUrl: 'https://firebasestorage.googleapis.com/v0/b/examsprepzambia.appspot.com/o/assessment-images%2Fu%2Fold.png?alt=media' }, null).includes('assessment-images/u/old.png'))
ok('the audit passes no bucket name', !/DocPaths\(d\.data\(\), bucket/.test(audit))

console.log(`liveImageRefs: ${passed} checks passed`)
