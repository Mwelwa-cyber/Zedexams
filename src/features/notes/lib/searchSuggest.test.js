// node src/features/notes/lib/searchSuggest.test.js
import assert from 'node:assert/strict'
import { letterSlips, suggestSearch } from './searchSuggest.js'
import { matchesNoteSearch } from '../reader/readerCore.js'

const row = (title, words = '') => ({ title, searchText: `${title} ${words}`.toLowerCase() })
const NOTES = [
  row('Addition of Fractions', 'numerator denominator'),
  row('Division of Fractions'),
  row('1.1 The Digestive System', 'stomach'),
  row('2.4 Conjunctions'),
  row('1.3 Pronouns'),
  row('3.1 Blood', 'artery vein'),
]
const ask = (q) => suggestSearch(NOTES, q, matchesNoteSearch)

// One slip of each kind.
assert.equal(letterSlips('blood', 'blod'), 1)
assert.equal(letterSlips('blood', 'bloood'), 1)
assert.equal(letterSlips('blood', 'bload'), 1)
assert.equal(letterSlips('blood', 'bolod'), 1)
assert.equal(letterSlips('blood', 'blood'), 0)
assert.equal(letterSlips('blood', 'nouns'), 3, 'counting stops past the limit')

// What children really type.
assert.equal(ask('fracton'), 'fractions')
assert.equal(ask('fractoins'), 'fractions')
assert.equal(ask('digestiv systm'), 'digestiv system', 'a word that already finds something is left alone')
assert.equal(ask('conjuctions'), 'conjunctions')
assert.equal(ask('Bload'), 'blood')
assert.equal(ask('additon of fracions'), 'addition of fractions')

// Never a guess that leads nowhere, or a word nobody meant.
assert.equal(ask('photosynthesis'), null)
assert.equal(ask('cat'), null, 'three letters are too few to guess from')
assert.equal(ask('fractons blod'), null, 'each word is close, but no note has both')
assert.equal(ask('stomoch'), null, 'words inside a note are not offered')
assert.equal(ask('blood fractions'), null, 'both words are right: there is nothing to correct')
assert.equal(ask('  '), null)
assert.equal(suggestSearch([], 'fracton', matchesNoteSearch), null)

console.log('note search suggestions: all pass')
