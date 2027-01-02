import { describe, expect, it } from 'vitest'
import { isHiddenFromBank, SPECIAL_PAPER_NAMES, SPECIAL_PAPERS_HIDDEN } from './specialPapers.js'
import server from '../../functions/questionBankTidy/specialPapers.js'

const HIDDEN = [...SPECIAL_PAPER_NAMES, 'SPECIAL PAPER 2', 'Special Papers']
const SHOWN = ['Mathematics', 'creative-technology-studies', 'Special Needs', 'paper-1', '', undefined]

describe('Special Papers in the question bank', () => {
  it('leaves out Special Paper 1 and 2, however they are written, and no other subject', () => {
    for (const subject of HIDDEN) expect(isHiddenFromBank({ subject })).toBe(SPECIAL_PAPERS_HIDDEN)
    for (const subject of SHOWN) expect(isHiddenFromBank({ subject })).toBe(false)
    expect(isHiddenFromBank('special-paper-1')).toBe(SPECIAL_PAPERS_HIDDEN)
    expect(isHiddenFromBank(null)).toBe(false)
  })

  it('says the same on the page and on the server', () => {
    expect(server.SPECIAL_PAPERS_HIDDEN).toBe(SPECIAL_PAPERS_HIDDEN)
    for (const subject of [...HIDDEN, ...SHOWN]) expect(server.isHiddenFromBank({ subject })).toBe(isHiddenFromBank({ subject }))
  })
})
