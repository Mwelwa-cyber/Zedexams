/**
 * gameStudyLinks — where to read about what a game practises.
 *
 * Stated per game, not matched by name: a game's own topic ("Vocabulary",
 * "Zambia") is almost never the title of a note. A topic here is the title of
 * a published Grade 7 note, as a topic key (shared/utils/topicQuizLinks.js).
 * A game with no note of its own opens its subject.
 *
 * Pure — tested by gameStudyLinks.test.js, against the shipped notes.
 */
import { gameSubjectMeta } from './gameSubjects.js'

/** game id → the Grade 7 note topic, `{ subject, topic, label }`. */
export const GAME_TOPICS = Object.freeze({
  english_punctuation_g7: { subject: 'english', topic: 'punctuation', label: 'Punctuation' },
  english_word_builder_g7: { subject: 'english', topic: 'dictation-and-spelling', label: 'Dictation and Spelling' },
  english_story_trail_g7: { subject: 'english', topic: 'intensive-reading', label: 'Intensive Reading' },
  english_grammar_g7: { subject: 'english', topic: 'tenses-and-sentence-structure', label: 'Tenses and Sentence Structure' },
  math_fraction_ladder_g7: { subject: 'mathematics', topic: 'operations-on-fractions', label: 'Operations on Fractions' },
  math_ratio_percent_g7: { subject: 'mathematics', topic: 'direct-proportion', label: 'Direct Proportion' },
  social_zambia_civics_g7: { subject: 'social-studies', topic: 'how-government-works', label: 'How Government Works' },
})

/** @returns {{to: string, label: string}|null} */
export function gameStudyLink(game) {
  const topic = Number(game?.grade) === 7 ? GAME_TOPICS[game?.id] : null
  if (topic) {
    return {
      to: `/study-topic?${new URLSearchParams({ subject: topic.subject, topic: topic.topic })}`,
      label: `Study ${topic.label}`,
    }
  }
  const subject = gameSubjectMeta(game?.subject)
  return subject ? { to: `/subjects/${subject.id}`, label: `Study ${subject.label}` } : null
}
