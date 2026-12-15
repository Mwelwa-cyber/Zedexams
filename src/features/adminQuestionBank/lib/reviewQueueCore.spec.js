import { describe, it, expect } from 'vitest'
import {
  aiSaysApprove, gradeLabel, hasTopic, matchesQueueFilter, readableLabel, recommendationLabel, summarizeQueue,
} from './reviewQueueCore.js'

const noTopicApprove = { reviewStatus: 'needs_admin', aiReview: { recommendation: 'approve' } }
const withTopic = { reviewStatus: 'needs_admin', topic: 'Patterns', aiReview: { recommendation: 'needs_admin' } }
const dup = { reviewStatus: 'duplicate', topic: 'Crops', aiReview: { recommendation: 'approve' } }

describe('reviewQueueCore', () => {
  it('spots a missing topic and an approve from Qix', () => {
    expect(hasTopic(noTopicApprove)).toBe(false)
    expect(hasTopic({ topic: '  ' })).toBe(false)
    expect(hasTopic(withTopic)).toBe(true)
    expect(aiSaysApprove(noTopicApprove)).toBe(true)
    expect(aiSaysApprove(dup)).toBe(false)
  })

  it('filters and counts', () => {
    const rows = [noTopicApprove, withTopic, dup]
    expect(rows.filter((r) => matchesQueueFilter(r, 'no_topic'))).toEqual([noTopicApprove])
    expect(rows.filter((r) => matchesQueueFilter(r, 'duplicate'))).toEqual([dup])
    expect(rows.filter((r) => matchesQueueFilter(r, 'all')).length).toBe(3)
    expect(summarizeQueue(rows)).toEqual({ all: 3, no_topic: 1, ai_approve: 1, duplicate: 1 })
  })

  it('writes labels in words', () => {
    expect(readableLabel('special-paper-1')).toBe('Special Paper 1')
    expect(readableLabel('Mathematics')).toBe('Mathematics')
    expect(gradeLabel('7')).toBe('Grade 7')
    expect(gradeLabel('G7')).toBe('Grade 7')
    expect(gradeLabel('Grade 7')).toBe('Grade 7')
    expect(gradeLabel('F2')).toBe('Form 2')
    expect(recommendationLabel(dup)).toBe('Possible duplicate')
    expect(recommendationLabel(noTopicApprove)).toBe('Qix suggests approving')
    expect(recommendationLabel(withTopic)).toBe('Qix wants a person to check')
  })
})
