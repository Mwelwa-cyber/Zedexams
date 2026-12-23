/** Run by: npm run test:public-score-name (plain node). */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { publicScoreName } from './publicScoreName.js'

const require = createRequire(import.meta.url)
const { publicLearnerName } = require('../../../../functions/gamesLeaderboard/gamesLeaderboardCore.js')

const names = [
  'Chanda Mwale', 'chanda mwale', 'Mary Jane Banda', 'Bwalya', '', null, undefined,
  'elisha.c@zedexams.com', 'Elisha C at zedexams.com', 'luyando2014', 'zedexams.com',
  "N'gandu Phiri", 'aB3xYz9QwErTyUiOp', 'Anna-Maria Tembo', '  Joe   Soko  ', '260977123456',
  'Averyveryverylongfirstname Zulu', '😀 Mutale', 'under_score name', 'Éloïse Łuba',
]
for (const name of names) {
  assert.equal(publicScoreName(name), publicLearnerName(name), `differs for ${JSON.stringify(name)}`)
}
assert.equal(publicScoreName('Chanda Mwale'), 'Chanda M.')
assert.equal(publicScoreName('Chanda Mwale', { hidden: true }), 'Learner')

// A score never carries the account's full name.
const service = readFileSync(new URL('../services/gamesService.js', import.meta.url), 'utf8')
const saveScore = service.slice(service.indexOf('export async function saveScore('))
assert.match(saveScore.slice(0, 1600), /displayName: publicScoreName\(/)

console.log(`publicScoreName: ${names.length} names match the server's rule`)
