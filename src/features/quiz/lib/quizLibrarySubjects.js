/**
 * The subject tiles of the learner quiz library (QuizList).
 *
 * Each subject is presented as a mascot tile, mirroring the /games hub.
 * `slug` matches the keys in gamesUi SUBJECT_MASCOTS and SUBJECT_TILE_BG.
 *
 * The presentation (mascot, colours, slug) is the library's own and is keyed by
 * the learner-catalogue subject id; the `id` a tile FILTERS on is the
 * catalogue's own label, read from it rather than retyped. Retyping is what let
 * this list drift — a label edited in the catalogue and not here would leave a
 * tile that matches no quiz and silently shows an empty subject.
 *
 * Every subject passed in gets a tile. The library groups quizzes by tile and
 * drops a quiz whose subject has none, and the quiz editor offers every
 * PAPER_SUBJECTS label, so a subject without a tile is a subject whose
 * published quizzes no learner can see.
 *
 * Pure: no DOM, no React, no Firebase (node-tested by `test:quiz-library-subjects`).
 * Colours are pastel stickers on purpose: a neutral white/slate literal here
 * would need the Midnight remap that gamesDarkSurface.test.js checks, and that
 * guard reads .jsx files only.
 */
export const SUBJECT_PRESENTATION = {
  english:         { slug: 'english',         tile: 'bg-blue-100',   bar: 'bg-blue-600',    mascot: '🦉', mascotName: 'Story Owl' },
  science:         { slug: 'science',         tile: 'bg-green-100',  bar: 'bg-green-600',   mascot: '🐢', mascotName: 'Science Turtle' },
  mathematics:     { slug: 'mathematics',     tile: 'bg-orange-100', bar: 'bg-orange-500',  mascot: '🦊', mascotName: 'Maths Fox' },
  'social-studies':{ slug: 'social',          tile: 'bg-yellow-100', bar: 'bg-yellow-500',  mascot: '🦁', mascotName: 'Adventure Lion' },
  'expressive-arts':{ slug: 'arts',           tile: 'bg-rose-100',   bar: 'bg-rose-500',    mascot: '🎨', mascotName: 'Art Parrot' },
  technology:      { slug: 'technology',      tile: 'bg-cyan-100',   bar: 'bg-cyan-500',    mascot: '🤖', mascotName: 'Tech Robot' },
  cinyanja:        { slug: 'cinyanja',        tile: 'bg-pink-100',   bar: 'bg-pink-500',    mascot: '🦜', mascotName: 'Nyanja Parrot' },
  'home-economics':{ slug: 'home',            tile: 'bg-rose-100',   bar: 'bg-rose-500',    mascot: '🐝', mascotName: 'Home Bee' },
  // The PSLE special-paper categories — ECZ exam categories rather than
  // subjects, which is why they have no canonical subject behind them.
  'special-paper-1':{ slug: 'special-paper-1', tile: 'bg-purple-100', bar: 'bg-purple-600', mascot: '📝', mascotName: 'Exam Scholar' },
  'special-paper-2':{ slug: 'special-paper-2', tile: 'bg-violet-100', bar: 'bg-violet-600', mascot: '🧩', mascotName: 'Puzzle Scholar' },
  'creative-technology-studies':{ slug: 'creative-technology-studies', tile: 'bg-teal-100', bar: 'bg-teal-500', mascot: '🛠️', mascotName: 'Maker Beaver' },
}


// A subject with no presentation above still gets a tile.
export const FALLBACK_PRESENTATION = { tile: 'bg-indigo-100', bar: 'bg-indigo-500', mascot: '📚', mascotName: 'Study Buddy' }

export function buildLibrarySubjects(paperSubjects = []) {
  return paperSubjects.map((s) => ({
    id: s.label,
    ...(SUBJECT_PRESENTATION[s.id] || { slug: s.id, ...FALLBACK_PRESENTATION }),
  }))
}
