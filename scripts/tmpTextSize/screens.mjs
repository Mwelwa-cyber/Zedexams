// Temporary: [name, address, ...what to press, in order]. A regex presses the first button or link it names.
const lesson = '/notes/g7sci_n_1_1'
export const SCREENS = [
  ['home', '/dashboard'], ['notes', '/notes'], ['notes-science', '/notes?subject=science&term=1'], ['note', lesson], ['note-learn', lesson, /learn/i],
  ['note-maths', '/notes/FIRST_MATHS'], ['note-english', '/notes/FIRST_ENGLISH'], ['note-social', '/notes/FIRST_SOCIAL'],
  ['quizzes', '/quizzes'], ['quizzes-all', '/quizzes/all'], ['quiz', '/quiz/FIRST_QUIZ'], ['quiz-run', '/quiz/FIRST_QUIZ', /start|begin/i], ['quiz-answered', '/quiz/FIRST_QUIZ', /start|begin/i, '.opt1', /check|next/i],
  ['papers', '/papers'], ['paper', '/papers/p0'], ['paper-quiz', '/papers/p0/quiz'], ['paper-quiz-run', '/papers/p0/quiz', /start|begin/i], ['paper-quiz-answered', '/papers/p0/quiz', /start|begin/i, '.opt1', /check|next/i], ['paper-practice', '/papers/p0/practice'],
  ['games', '/games'], ['game-integers', '/games/play/math_integers_g7'], ['game-integers-run', '/games/play/math_integers_g7', /start|play/i], ['game-punct', '/games/play/english_punctuation_g7', /start|play/i],
  ['game-memory', '/games/play/english_meaning_match_g7', /start|play/i], ['game-target', '/games/play/math_number_target_g7', /start|play/i], ['game-words', '/games/play/english_word_builder_g7', /start|play/i],
  ['game-map', '/games/play/social_know_zambia_g7', /start|play/i], ['game-fraction', '/games/play/math_fraction_ladder_g7', /start|play/i], ['game-power', '/games/play/english_word_power_g7', /start|play/i],
  ['game-label', '/games/play/label_it_g7', /start|play/i], ['game-story', '/games/play/english_story_trail_g7', /start|play/i], ['game-zambia', '/games/know-zambia'], ['games-daily', '/games/daily'], ['games-board', '/games/leaderboard'], ['games-stickers', '/games/stickers'],
  ['bee', '/games/bee'], ['duel', '/games/duel'], ['duel-live', '/games/duel/live'],
  ['daily', '/daily'], ['daily-run', '/daily', /start|begin/i, '.opt1'], ['progress', '/progress'], ['study-plan', '/study-plan'], ['study-timetable', '/study-timetable'], ['focus', '/focus'], ['timetable', '/timetable'], ['calendar', '/school-calendar'],
  ['profile', '/profile'], ['settings', '/settings'], ['settings-text', '/settings/text-size'], ['settings-theme', '/settings/theme'], ['settings-profile', '/settings/profile'], ['settings-learning', '/settings/learning'], ['settings-help', '/settings/help'], ['settings-guardian', '/settings/guardian'], ['settings-notifications', '/settings/notifications'],
  ['notifications', '/notifications'], ['offline', '/offline'], ['subscription', '/my-subscription'], ['subject', '/subjects/science'], ['my-papers', '/my-papers'], ['topics', '/topics'], ['results', '/results'],
]
