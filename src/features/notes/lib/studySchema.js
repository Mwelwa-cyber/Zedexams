// src/features/notes/lib/studySchema.js
//
// Zod schema for the `blocks[]` payload of a `noteFormat: 'study'` note.
// The Firestore rule for the lessons collection only checks that `blocks` is a
// list of a bounded length (it can't validate nested shapes), so per-element
// validation lives here and runs client-side before every write — the same
// split the rules comments describe for quiz questions.
//
// Two exports:
//   • studyBlocksWriteSchema — strict-ish per-type validation; .parse() before save.
//   • coerceStudyBlocks(raw) — permissive READ normaliser; never throws, drops
//     malformed blocks and guarantees array fields, so a partially-broken doc
//     still renders for learners instead of blanking the page.

import { z } from 'zod'
import { COLOUR_NAMES, POTS, kindOf } from '../reader/colourCore.js'
import { BEATS, inRange } from '../reader/musicCore.js'

export const MAX_STUDY_BLOCKS = 600

const str   = z.string()
const strArr = z.array(z.string())

// Per-type block schemas. `.passthrough()` keeps any forward-compat fields.
const blockSchemas = {
  objectives: z.object({ id: str.optional(), type: z.literal('objectives'), items: strArr }),
  summary:    z.object({ id: str.optional(), type: z.literal('summary'),    items: strArr }),
  bullets:    z.object({ id: str.optional(), type: z.literal('bullets'),    items: strArr }),
  numbers:    z.object({ id: str.optional(), type: z.literal('numbers'),    items: strArr }),
  think:      z.object({ id: str.optional(), type: z.literal('think'),      lines: strArr }),
  note:       z.object({ id: str.optional(), type: z.literal('note'),       lines: strArr }),
  tip:        z.object({ id: str.optional(), type: z.literal('tip'),        lines: strArr }),
  heading:    z.object({ id: str.optional(), type: z.literal('heading'),    level: z.union([z.literal(2), z.literal(3)]), text: str }),
  paragraph:  z.object({ id: str.optional(), type: z.literal('paragraph'),  text: str }),
  keyidea:    z.object({ id: str.optional(), type: z.literal('keyidea'),    text: str }),
  // Firestore forbids arrays-of-arrays, so rows are maps, not [term, def] / cell tuples.
  keyterms:   z.object({ id: str.optional(), type: z.literal('keyterms'),   rows: z.array(z.object({ term: str, def: str.optional().default('') })) }),
  table:      z.object({ id: str.optional(), type: z.literal('table'),      headers: strArr, rows: z.array(z.object({ cells: strArr })) }),
  picture:    z.object({ id: str.optional(), type: z.literal('picture'),    caption: str, lines: strArr, url: str.optional(), prompt: str.optional() }),
  image:      z.object({ id: str.optional(), type: z.literal('image'),      url: str, caption: str.optional().default(''), size: str.optional() }),
  quickcheck: z.object({ id: str.optional(), type: z.literal('quickcheck'), q: str, a: str, level: str.optional().default('') }),
  exam:       z.object({ id: str.optional(), type: z.literal('exam'),       q: str, a: str }),
  mistake:    z.object({ id: str.optional(), type: z.literal('mistake'),    wrong: str, correct: str }),
  quiz:       z.object({ id: str.optional(), type: z.literal('quiz'),       quizId: str.optional().default(''), quizTitle: str.optional().default(''), questionCount: z.number().int().nullable().optional(), quizRev: z.number().int().optional() }),

  // ── Reader-engine blocks (learner redesign step 3) ────────────────
  // The interactive vocabulary of the prototype-v3 note reader. Notes
  // regenerated through the pipeline carry these; their presence is what
  // routes a study note into the new ReaderEngine (see readerCore.js).
  // All shapes are maps/arrays-of-maps — Firestore forbids nested arrays.

  // Section key points — shown in Revise mode (Learn mode hides them the
  // way the prototype does; the practice blocks invert).
  keypoints: z.object({ id: str.optional(), type: z.literal('keypoints'), items: strArr }),

  // Keyword glossary — never rendered as a block. Paragraph text marks
  // keywords as [[word]]; the reader resolves them here and opens the
  // word-explainer sheet (meaning · how to use it · examples).
  glossary: z.object({
    id: str.optional(),
    type: z.literal('glossary'),
    entries: z.array(z.object({
      word: str,
      meaning: str,
      how: str.optional().default(''),
      examples: strArr.optional().default([]),
    })),
  }),

  // "YOUR TURN" practice: chips; wrong picks shake and stay tappable,
  // the correct pick locks the card with its feedback line.
  practice: z.object({
    id: str.optional(),
    type: z.literal('practice'),
    q: str,
    options: z.array(z.object({ text: str, correct: z.boolean().optional().default(false) })).min(2),
    correctNote: str.optional().default(''),
  }),

  // SECTION CHECK with remediation: a wrong pick opens "Let's look at it
  // again" — explanation + example + a similar retry question — instead
  // of just marking the answer red.
  sectioncheck: z.object({
    id: str.optional(),
    type: z.literal('sectioncheck'),
    label: str.optional().default(''),
    q: str,
    options: z.array(z.object({ text: str, correct: z.boolean().optional().default(false) })).min(2),
    remediation: z.object({
      explain: str,
      example: str.optional().default(''),
      retryQ: str,
      retryOptions: z.array(z.object({ text: str, correct: z.boolean().optional().default(false) })).min(2),
      retryHint: str.optional().default(''),
    }),
  }),

  // Label-the-diagram: drag each word onto its box (or tap word → tap
  // box). Anchors are normalised 0–1 fractions of the rendered image.
  labeldiagram: z.object({
    id: str.optional(),
    type: z.literal('labeldiagram'),
    url: str,
    alt: str.optional().default(''),
    instructions: str.optional().default(''),
    items: z.array(z.object({
      key: str.optional().default(''),
      label: str,
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
    })).min(2),
  }),

  // ── The three shapes the Digestive System note needs ──────────────
  // Added when that note was authored to the mockup's depth. Each is a
  // distinct idea rather than a restyle of an existing block, which is
  // why none of them is `bullets` with a class name.

  // "STARTS IN 👄 Mouth → ENDS IN 🌀 Small intestine". Two labelled boxes
  // and an arrow: the one fact a learner is asked for most often, given
  // its own shape so it survives being skim-read.
  startend: z.object({
    id: str.optional(),
    type: z.literal('startend'),
    startLabel: str.optional().default('STARTS IN'),
    endLabel: str.optional().default('ENDS IN'),
    start: str,
    end: str,
  }),

  // An ordered pipeline drawn as cards with arrows between — the journey
  // of food. Deliberately NOT `numbers`: that renders an <ol>, and the
  // point here is that each step FEEDS the next, which a bare list does
  // not say. `note` is the trailing half of a step ("— teeth chew").
  flow: z.object({
    id: str.optional(),
    type: z.literal('flow'),
    steps: z.array(z.object({ text: str, note: str.optional().default('') })).min(2),
  }),

  // Tap-to-explore grid (the spec's `tapExplore`): a card per item, and
  // tapping one opens a sheet with a real picture and what it does.
  // `parts` is the optional extra paragraph the small and large
  // intestines carry ("2 parts: ① Duodenum … ② Ileum …").
  tapexplore: z.object({
    id: str.optional(),
    type: z.literal('tapexplore'),
    prompt: str.optional().default(''),
    // 'large' shows each card's picture a little bigger (the fruit drawings
    // in 4.3 Fruits and Seeds). Left out, the cards keep the small icon.
    picSize: z.enum(['large']).optional(),
    items: z.array(z.object({
      key: str.optional().default(''),
      name: str,
      url: str.optional().default(''),
      role: str,
      parts: str.optional().default(''),
    })).min(2),
  }),

  // ── Interactive maths blocks (Grade 7 fractions) ──────────────────
  // Each of these may name, in `replaces`, the ids of older blocks it
  // stands in for (a flow recipe, a practice card). The reader that knows
  // the new type hides those ids (readerCore.replacedBlockIds); an older
  // app drops the unknown type here in coerceStudyBlocks and keeps showing
  // the older blocks, so a note never loses content on an app that has
  // not updated yet.

  // Fraction bars the learner shades by dragging or tapping, then (optional)
  // cuts into a common size and puts together, takes away, or marks a part.
  fractionbars: z.object({
    id: str.optional(),
    type: z.literal('fractionbars'),
    title: str.optional().default(''),
    bars: z.array(z.object({
      den: z.number().int().min(1).max(24),
      shade: z.number().int().min(0).max(24),
      label: str.optional().default(''),
      prompt: str,
      done: str.optional().default(''),
    })).min(1).max(4),
    cut: z.object({
      to: z.number().int().min(1).max(24),
      button: str,
      text: str,
      after: str.optional().default(''),
      title: str.optional().default(''),
    }).optional(),
    combine: z.object({
      mode: z.enum(['join', 'takeaway', 'part', 'count']),
      button: str,
      count: z.number().int().min(0).max(96).optional(),
      text: str,
      title: str.optional().default(''),
    }).optional(),
    replaces: strArr.optional().default([]),
  }),

  // Worked example where the learner guesses each next step before it
  // opens; a wrong guess shows that option's hint and stays tappable.
  guesssteps: z.object({
    id: str.optional(),
    type: z.literal('guesssteps'),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    steps: z.array(z.object({
      ask: str,
      options: z.array(z.object({
        text: str,
        correct: z.boolean().optional().default(false),
        hint: str.optional().default(''),
      })).min(2),
      show: str,
      yes: str.optional().default(''),
    })).min(1),
    end: str.optional().default(''),
    replaces: strArr.optional().default([]),
  }),

  // Try-it question with instant feedback and a hint matched to the
  // mistake. Either chips (`options`, each wrong one with its own hint) or
  // a typed fraction (`answer`, with `hints` matched against what was typed).
  tryit: z.object({
    id: str.optional(),
    type: z.literal('tryit'),
    q: str,
    options: z.array(z.object({
      text: str,
      correct: z.boolean().optional().default(false),
      hint: str.optional().default(''),
    })).optional(),
    answer: z.object({
      whole: z.number().int().min(0).optional(),
      num: z.number().int().min(0),
      den: z.number().int().min(1),
    }).optional(),
    simplest: z.boolean().optional().default(false),
    hints: z.array(z.object({
      whole: z.number().int().optional(),
      num: z.number().int().optional(),
      den: z.number().int().optional(),
      text: str,
    })).optional().default([]),
    // A typed whole or decimal number (K 144, 15 days, 2.5 km) for the
    // proportion notes, with a hint per wrong value.
    number: z.object({
      value: z.number(),
      prefix: str.optional().default(''),
      unit: str.optional().default(''),
      money: z.boolean().optional().default(false),
    }).optional(),
    numberHints: z.array(z.object({
      value: z.number(),
      text: str,
    })).optional().default([]),
    hint: str.optional().default(''),
    correctNote: str.optional().default(''),
    replaces: strArr.optional().default([]),
  }).refine((b) => (Array.isArray(b.options) && b.options.length >= 2) || !!b.answer || !!b.number, {
    message: 'a try-it needs two or more choices or a typed answer',
  }),

  // Proportion explorer: a slider over `x.values` drives a table and a
  // graph of y = k × x (direct) or y = k ÷ x (inverse). Grade 7 Unit 4.
  proportionlab: z.object({
    id: str.optional(),
    type: z.literal('proportionlab'),
    mode: z.enum(['direct', 'inverse']),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    k: z.number().positive(),
    x: z.object({
      label: str,
      values: z.array(z.number().positive()).min(2).max(12),
      prefix: str.optional().default(''),
      unit: str.optional().default(''),
      money: z.boolean().optional().default(false),
    }),
    y: z.object({
      label: str,
      prefix: str.optional().default(''),
      unit: str.optional().default(''),
      money: z.boolean().optional().default(false),
    }),
    start: z.number().optional(),
    say: str.optional().default(''),
    graph: z.boolean().optional().default(true),
    replaces: strArr.optional().default([]),
  }),

  // Drawing explorer (Grade 7 Technology Studies 7.1). `solid` names one of
  // the solids in reader/solidViewsCore.js, which works every line out.
  //   explore — turn the solid to its front view, end view and plan
  //   angle   — the same three views in first and in third angle
  //   build   — the three-view sheet drawn one step at a time
  //   isobuild— an isometric box drawn one step at a time
  //   spot    — choose the right view from small drawings (`options`)
  //   reveal  — draw it yourself, then open the finished sheet
  //   faces   — tap the front, end or top face (`asks`); `front` is the side of
  //             the picture that arrow F points at
  //   compare — the same solid as an isometric and as an orthographic drawing
  viewslab: z.object({
    id: str.optional(),
    type: z.literal('viewslab'),
    mode: z.enum(['explore', 'angle', 'build', 'isobuild', 'spot', 'reveal', 'faces', 'compare']),
    solid: str,
    angle: z.enum(['first', 'third']).optional().default('first'),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    ask: str.optional().default(''),
    view: z.enum(['front', 'end', 'plan']).optional(),
    options: z.array(z.object({
      solid: str,
      view: z.enum(['front', 'end', 'plan']),
      mirror: z.boolean().optional().default(false),
      hidden: z.boolean().optional().default(true),
      correct: z.boolean().optional().default(false),
      hint: str.optional().default(''),
    })).optional().default([]),
    front: z.enum(['left', 'right']).optional(),
    arrows: z.boolean().optional(),
    asks: z.array(z.object({
      q: str,
      face: z.enum(['front', 'end', 'plan']),
      every: z.boolean().optional(),
      yes: str.optional().default(''),
    })).optional(),
    correctNote: str.optional().default(''),
    replaces: strArr.optional().default([]),
  }).refine((b) => b.mode !== 'faces' || (b.asks?.length > 0), {
    message: 'a tap-the-face card needs one or more questions',
  }).refine((b) => b.mode !== 'spot' || (b.options.length >= 2 && b.options.some((o) => o.correct) && !!b.view), {
    message: 'a spot-the-view card needs a view, two or more drawings and a right one',
  }),

  // Calculator card (Grade 7 Technology Studies 7.3); see reader/CalcLab.jsx.
  //   use   — a working calculator. `tasks` ask for one thing at a time:
  //           sum (press the keys), type (View menu), copy, paste (in Word)
  //   keys  — tap the key that… (`asks`)
  //   start — open the calculator from the Start menu (`path`)
  calclab: z.object({
    id: str.optional(),
    type: z.literal('calclab'),
    mode: z.enum(['use', 'keys', 'start']),
    look: z.enum(['computer', 'pocket']).optional().default('computer'),
    start: z.enum(['standard', 'scientific']).optional().default('standard'),
    path: z.enum(['old', 'search']).optional(),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    end: str.optional().default(''),
    word: str.optional(),
    menus: z.boolean().optional(),
    tasks: z.array(z.object({
      do: z.enum(['sum', 'type', 'copy', 'paste']),
      q: str,
      keys: strArr.optional(),
      answer: z.number().optional(),
      type: z.enum(['standard', 'scientific']).optional(),
      show: z.boolean().optional(),
      yes: str.optional().default(''),
    })).optional(),
    asks: z.array(z.object({
      q: str,
      key: str,
      also: strArr.optional(),
      yes: str.optional().default(''),
    })).optional(),
    replaces: strArr.optional().default([]),
  }).refine((b) => b.mode !== 'keys' || (b.asks?.length > 0), {
    message: 'a tap-the-key card needs one or more questions',
  }).refine((b) => (b.tasks || []).every((t) => t.do !== 'sum' || (t.keys?.length > 0 && t.answer != null)), {
    message: 'a sum needs its keys and its answer',
  }).refine((b) => (b.tasks || []).every((t) => t.do !== 'type' || !!t.type), {
    message: 'a change-the-type task needs the type',
  }),

  // Live circuit card (Grade 7 Technology Studies 7.4 Energy); see
  // reader/CircuitLab.jsx. The learner taps the switch; `asks` wait until
  // the switch is the way each one wants.
  circuitlab: z.object({
    id: str.optional(),
    type: z.literal('circuitlab'),
    load: z.enum(['bulb', 'heater', 'fan', 'bell']),
    switch: str.optional(),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    end: str.optional().default(''),
    asks: z.array(z.object({ q: str, want: z.enum(['on', 'off']), yes: str.optional().default('') })).optional().default([]),
    replaces: strArr.optional().default([]),
  }),

  // Live colour card (Grade 7 Expressive Arts 1.x); see reader/ColourLab.jsx.
  // `asks` wait until the learner has tapped, mixed or toned what each wants.
  colourlab: z.object({
    id: str.optional(),
    type: z.literal('colourlab'),
    mode: z.enum(['wheel', 'mix', 'tone']),
    base: z.enum(POTS).optional().default('blue'),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    end: str.optional().default(''),
    asks: z.array(z.object({ q: str, want: str, yes: str.optional().default('') })).optional().default([]),
    replaces: strArr.optional().default([]),
  }).refine((b) => b.asks.every((a) => (
    b.mode === 'tone' ? ['tint', 'shade'].includes(a.want)
      : b.mode === 'wheel' ? COLOUR_NAMES.includes(a.want)
        : a.want === 'brown' || (COLOUR_NAMES.includes(a.want) && kindOf(a.want) !== 'primary')
  )), { message: 'an instruction wants a colour this card cannot give' }),

  // Live music card with sound (Grade 7 Expressive Arts 3.x); see
  // reader/MusicLab.jsx. keys and staff take `asks`, tune and rhythm take `tunes`.
  musiclab: z.object({
    id: str.optional(),
    type: z.literal('musiclab'),
    mode: z.enum(['keys', 'staff', 'tune', 'rhythm']),
    clef: z.enum(['treble', 'bass']).optional().default('treble'),
    labels: z.enum(['letters', 'solfa', 'none']).optional().default('none'),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    end: str.optional().default(''),
    asks: z.array(z.object({ q: str, want: str, yes: str.optional().default('') })).optional().default([]),
    tunes: z.array(z.object({
      name: str,
      clef: z.enum(['treble', 'bass', 'none']),
      notes: z.array(z.object({ n: str, b: z.number().refine((b) => BEATS.includes(b), { message: 'a note lasts .25, .5, 1, 1.5, 2, 3 or 4 beats' }), w: str.optional() })).min(1),
    })).optional().default([]),
    replaces: strArr.optional().default([]),
  }).refine((b) => b.asks.every((a) => inRange(a.want, b.clef)), {
    message: 'an instruction wants a note this clef cannot show',
  }).refine((b) => !['tune', 'rhythm'].includes(b.mode) || b.tunes.length > 0, {
    message: 'a tune card needs one or more tunes',
  }).refine((b) => b.tunes.every((t) => t.notes.every(({ n }) => n === 'r' || (t.clef === 'none' ? n === 'x' : inRange(n, t.clef)))), {
    message: 'a tune has a note its clef cannot show',
  }).refine((b) => b.tunes.every((t) => t.notes.reduce((sum, n) => sum + n.b, 0) % 4 === 0), {
    message: 'the bars of a tune must add up to 4 beats each',
  }),

  // Hands-on card (Grade 7 Technology Studies, Construction). Works for any
  // topic: everything it shows comes from the block.
  //   steps — a job shown one picture at a time (`frames`)
  //   sort  — put each item in the right group (`groups`, `items`)
  //   order — tap the steps of a job in the right order (`steps`)
  //   spot  — tap the right place on a picture (`url`, `spots`, `asks`);
  //           places are 0 to 1 fractions of the picture, like labeldiagram
  handson: z.object({
    id: str.optional(),
    type: z.literal('handson'),
    mode: z.enum(['steps', 'sort', 'order', 'spot']),
    title: str.optional().default(''),
    lead: str.optional().default(''),
    frames: z.array(z.object({ url: str, alt: str.optional().default(''), say: str })).optional().default([]),
    groups: strArr.optional().default([]),
    items: z.array(z.object({ text: str, group: z.number().int().min(0), hint: str.optional().default('') })).optional().default([]),
    steps: strArr.optional().default([]),
    url: str.optional().default(''),
    alt: str.optional().default(''),
    spots: z.array(z.object({ name: str, x: z.number().min(0).max(1), y: z.number().min(0).max(1), hint: str.optional().default('') })).optional().default([]),
    asks: z.array(z.object({ q: str, spot: z.number().int().min(0), yes: str.optional().default('') })).optional().default([]),
    correctNote: str.optional().default(''),
    replaces: strArr.optional().default([]),
  }).refine((b) => b.mode !== 'steps' || b.frames.length >= 2, {
    message: 'a step-by-step card needs two or more pictures',
  }).refine((b) => b.mode !== 'sort' || (b.groups.length >= 2 && b.items.length >= 2 && b.items.every((i) => i.group < b.groups.length)), {
    message: 'a sorting card needs two or more groups and items, and a group for every item',
  }).refine((b) => b.mode !== 'order' || b.steps.length >= 3, {
    message: 'an ordering card needs three or more steps',
  }).refine((b) => b.mode !== 'spot' || (!!b.url && b.spots.length >= 2 && b.asks.length >= 1 && b.asks.every((a) => a.spot < b.spots.length)), {
    message: 'a tap-the-place card needs a picture, two or more places and a question for a real place',
  }),
}

export const studyBlockSchema = z.discriminatedUnion(
  'type',
  Object.values(blockSchemas).map(s => s.passthrough()),
)

export const studyBlocksWriteSchema = z.array(studyBlockSchema).max(MAX_STUDY_BLOCKS)

/**
 * True when ONE block would survive `coerceStudyBlocks`. The editor uses
 * this to flag a block that autosave is about to drop — coerceStudyBlocks
 * discards an invalid block silently (right for the read side, where a
 * partly-broken doc must still render), so without a warning at edit time
 * an author's half-finished block simply vanishes on the next autosave.
 */
export function isValidStudyBlock(block) {
  if (!block || typeof block !== 'object' || typeof block.type !== 'string') return false
  const schema = blockSchemas[block.type]
  return !!schema && schema.passthrough().safeParse(block).success
}

/**
 * Read-side normaliser. Returns a clean blocks array — never throws.
 * Unknown/invalid blocks are dropped so the reader degrades gracefully.
 */
export function coerceStudyBlocks(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const b of raw) {
    if (!b || typeof b !== 'object' || typeof b.type !== 'string') continue
    const schema = blockSchemas[b.type]
    if (!schema) continue
    const parsed = schema.passthrough().safeParse(b)
    if (parsed.success) out.push(parsed.data)
  }
  return out.slice(0, MAX_STUDY_BLOCKS)
}
