/**
 * How to teach reading: nine short parts for a teacher. A line is [kind, text]
 * or [kind, heading, words], with words written as in ./parts.js. `step` lines
 * are numbered as they come; `cut` shows a long word in its short parts.
 */
export const GUIDE_PARTS = Object.freeze([
  {
    id: 'sounds',
    title: 'Say sounds, not letter names',
    say: [
      ['text', 'A letter has a name and a sound. Children read with the sound. The letter s says sss, not “ess”.'],
      ['step', 'Keep it clean. Say t, not “tuh”. An extra “uh” makes words hard to join.'],
      ['step', 'Hold the long ones: f, l, m, n, r, s, v and z.'],
      ['step', 'Keep these short: b, c, d, g, h, j, k, p, t, w and y.'],
      ['step', 'Let the class see your mouth. Shouting adds “uh”, so ask for quiet voices.'],
    ],
  },
  {
    id: 'alphabet',
    title: 'The easiest way to teach the alphabet',
    say: [
      ['text', 'Don’t teach all 26 letters at once, or in A to Z order. Teach a few at a time, so children can read words early.'],
      ['set', 'Group 1', 's [a] t p [i] n c m'],
      ['set', 'Group 2', '[o] d g k [e] r'],
      ['set', 'Group 3', 'h b [u] f l j'],
      ['set', 'Group 4', 'v w x y z q'],
      ['step', 'Go over the sounds they know, in a mixed order.'],
      ['step', 'Teach one new letter. Say its sound, not its name.'],
      ['step', 'Read words as soon as they can. After s, a and t, they can read sat.'],
      ['step', 'Start the next group when they know this one.'],
      ['words', 'Words from group 1', 's.[a].t t.[a].p p.[i].n c.[a].t'],
      ['text', 'About two new sounds a week is a calm pace, with the next day to go over each one. Go faster or slower with your class.'],
      ['note', 'The alphabet from A to Z is a warm-up. Use it to hear the sounds again before a lesson, not as the teaching order.'],
    ],
  },
  {
    id: 'vowels',
    title: 'Vowels',
    say: [
      ['text', 'The vowels are a, e, i, o and u. The mouth is open and the voice is on. Every word needs a vowel sound.'],
      ['words', 'Short', 'c.[a].t p.[e].n s.[i].t p.[o].t c.[u].p'],
      ['words', 'Long: magic e makes the vowel say its long sound', 'c.[a].ke th.[e].se b.[i].ke h.[o].me c.[u].be'],
      ['words', 'Two letters, one vowel sound', 'r.[ai].n tr.[ee] b.[oa].t m.[oo].n c.[oi].n'],
      ['note', 'Y can be a vowel too, as in fly and happy.'],
      ['note', 'Many Zambian languages have five vowel sounds, and English has more. Say close pairs side by side: ship and sheep, cat and cut, bed and bird.'],
    ],
  },
  {
    id: 'consonants',
    title: 'Consonants',
    say: [
      ['text', 'All the other letters are consonants. The lips, teeth or tongue get in the way of the air.'],
      ['words', 'Long, you can hold them', '[s].u.n [m].a.t [f].a.n'],
      ['words', 'Short, say them once', '[t].a.p [p].i.n [d].o.g'],
      ['text', 'Some come in pairs, with the same mouth. The first is quiet and the second uses the voice: p and b, t and d, k and g, f and v, s and z.'],
      ['note', 'Let children put a hand on the throat. It buzzes for b, and it’s still for p.'],
    ],
  },
  {
    id: 'digraphs',
    title: 'Digraphs',
    say: [
      ['text', 'A digraph is two letters that make one sound. Say the one sound, never the two letters.'],
      ['words', 'Two letters, one sound', '[sh].i.p [ch].i.n [th].i.n d.u.[ck] r.i.[ng]'],
      ['words', 'A blend is different: two sounds, close together', '[st].o.p [fr].o.g'],
      ['text', 'In ship, s and h make one new sound. In stop, you still hear both s and t.'],
      ['note', 'Th has two sounds: quiet in thin, with the voice in this.'],
    ],
  },
  {
    id: 'break',
    title: 'Break a word into its sounds',
    tryIt: true,
    say: [
      ['text', 'Breaking a word up is how a child learns to spell it, and it makes reading easier.'],
      ['step', 'Say the word: ship.'],
      ['step', 'Say it slowly, with a finger up for each sound: sh, i, p.'],
      ['step', 'Draw a box for each sound, and write the letters in: sh, i, p.'],
      ['note', 'Count sounds, not letters. Duck has four letters and three sounds.'],
      ['note', 'When blends are new, let the child hear both sounds in stop: s, t, o, p. On our later slides, st shares one line.'],
    ],
  },
  {
    id: 'join',
    title: 'Join the sounds again',
    say: [
      ['text', 'Now put the sounds back together. Do this right after breaking the word up.'],
      ['step', 'The child slides a finger under the word and doesn’t stop between the sounds.'],
      ['step', 'Slowly first, like the tortoise. Then fast, like the hare. Then they say the word.'],
      ['step', 'If it’s hard, join the first two and add the last: sa, then sat.'],
      ['words', 'Start with two sounds', 'a.t i.n'],
      ['words', 'Then three. Long sounds first', 's.a.t m.a.p'],
      ['words', 'Then short sounds first', 't.a.p d.o.g'],
      ['words', 'Blends come last', '[st].o.p'],
    ],
  },
  {
    id: 'longer',
    title: 'Read longer words',
    say: [
      ['text', 'A long word is a few short parts. Find the vowels first, because each part has one vowel sound.'],
      ['step', 'Break it up. Two words in one: sun, set. Two consonants in the middle: rab, bit.'],
      ['step', 'Keep digraphs whole: fa, ther.'],
      ['step', 'Take off an ending first: jump, ing.'],
      ['step', 'Read each part, then slide through them all.'],
      ['cut', 'Try these', 'sun.set rab.bit jump.ing fa.ther lem.on'],
      ['note', 'If it doesn’t sound like a word they know, try the other vowel sound.'],
    ],
  },
  {
    id: 'tips',
    title: 'Tips for every lesson',
    say: [
      ['step', 'Start with sounds they know. Change the order, so they read and don’t just chant.'],
      ['step', 'Teach one new sound. Listen, then say it.'],
      ['step', 'Slide its words slowly, then fast.'],
      ['step', 'Read a short sentence or story every day, however small.'],
      ['step', 'End with a quick game.'],
      ['text', 'If a child gets it wrong, say the sound calmly and let them try again.'],
      ['text', 'Teach everyday words like the and they by sight, five at a time.'],
      ['note', 'Songs help at first. Then ask for the sound without the song.'],
    ],
  },
])

/** The words a teacher can break into sounds in the part "Break a word into its sounds". */
export const TRY_WORDS = Object.freeze(['[sh].i.p', 'm.a.t', 'd.u.[ck]', 's.t.o.p', 'r.ai.n', 'f.i.[sh]'])
