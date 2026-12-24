/** "Convert" on a past paper: an answer the PDF does not give is saved as unanswered, never as A. */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../firebase/config', () => ({ storage: {} }))
vi.mock('firebase/storage', () => ({ ref: vi.fn(), getDownloadURL: async () => 'https://x.test/p.pdf' }))
vi.mock('../services/quizImport/documentQuizImporter', () => ({
  importQuizDocument: vi.fn(async () => {
    const q = (more) => ({ kind: 'standalone', question: { type: 'mcq', text: 'Which?', options: ['a', 'b'], correctAnswer: 0, marks: 1, ...more } })
    return { sections: [q({ noAnswerFound: true }), q()], parts: [], imageAssets: {}, warnings: [], importStatus: 'needs_review' }
  }),
  revokeImportedQuizAssets: vi.fn(),
}))

import { convertPaperToQuizDraft } from './paperToQuizConverter'

describe('convertPaperToQuizDraft', () => {
  it('flags the question the paper gives no answer for', async () => {
    vi.stubGlobal('fetch', async () => new Response('x'))
    const saveQuestions = vi.fn()
    await convertPaperToQuizDraft({
      paper: { id: 'p1', grade: '7', subject: 'mathematics', pdfPath: 'papers/p.pdf' },
      uid: 'a', createQuiz: async () => 'quiz-1', saveQuestions,
    })
    const saved = saveQuestions.mock.calls[0][1]
    expect(saved.map(q => q.answerKnown)).toEqual([false, null])
    expect(saved[0]).not.toHaveProperty('noAnswerFound')
    vi.unstubAllGlobals()
  })
})
