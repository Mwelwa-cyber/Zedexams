/** Every way an admin can unpublish a note stamps `unpublishedAt`, or the notes
 *  import would publish it again. */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const updateDoc = vi.fn(async () => {})
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()), doc: (_db, ...path) => path.join('/'), updateDoc: (...a) => updateDoc(...a), serverTimestamp: () => 'now',
}))
const { unpublishNote } = await import('./firestore')

describe('unpublishing a note', () => {
  it('is stamped by the Notes Studio button', async () => {
    await unpublishNote('n1')
    expect(updateDoc).toHaveBeenCalledWith('lessons/n1', expect.objectContaining({ isPublished: false, unpublishedAt: 'now' }))
  })

  it.each(['adminContent/pages/ManageContent.jsx', 'lessons/pages/LessonDashboard.jsx'])('is stamped by %s', (file) => {
    const calls = readFileSync(`src/features/${file}`, 'utf8').split('\n').filter((l) => /updateLesson\(.*isPublished: next/.test(l))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain('unpublishedAt')
  })

  it('is stamped on a quiz by Manage content', () => {
    const body = readFileSync('src/features/adminContent/pages/ManageContent.jsx', 'utf8').split('async function unassignQuiz')[1].split('\n  }\n')[0]
    expect(body).toMatch(/updateQuiz\(.*unpublishedAt/)
  })
})
