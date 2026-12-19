#!/usr/bin/env node
/**
 * The Spelling Bee challenge draws and marks its words on the SERVER, from
 * functions/spellingBee/beeWords.js — a copy of src/data/spellingBank.js,
 * because the functions package cannot import src/. This fails when the two
 * drift: a word fixed in the bank but not on the server would be marked
 * against the old spelling.
 *
 * Fix: node scripts/sync-spelling-bee-words.mjs
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { SPELLING_BANK, SPELLING_GRADE } from '../src/data/spellingBank.js'

const require = createRequire(import.meta.url)
const { BEE_WORDS, BEE_WORDS_GRADE } = require('../functions/spellingBee/beeWords.js')

const hint = 'run: node scripts/sync-spelling-bee-words.mjs'
assert.equal(BEE_WORDS_GRADE, SPELLING_GRADE, `grade differs — ${hint}`)
assert.equal(BEE_WORDS.length, SPELLING_BANK.length, `word count differs — ${hint}`)
SPELLING_BANK.forEach((row, i) => {
  assert.equal(BEE_WORDS[i].word, row.word, `word ${i} differs — ${hint}`)
  assert.equal(BEE_WORDS[i].sentence, row.sentence, `sentence ${i} (${row.word}) differs — ${hint}`)
})
console.log(`spelling bee words: ${BEE_WORDS.length} words match the bank`)
