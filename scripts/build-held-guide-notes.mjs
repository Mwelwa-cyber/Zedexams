#!/usr/bin/env node
/**
 * Writes src/features/notes/guides/data/heldNotes.json: the Grade-7 bundle
 * notes that a HELD Teacher's Guide goes with (teacherGuides.js HELD_KEYS).
 *
 * Those notes are not in the reader format, so the admin import skips them
 * and no learner can open them. The teacher Notes & Guides page still shows
 * their guides, with this first version of the note beside each one. The
 * page cannot load the whole bundle for that (about 1.4 MB), so it loads this
 * small copy instead, and only on the Grade 7 view.
 *
 * test:teacher-guides fails when this file and the bundle disagree, so after
 * a held note is edited in the bundle, or a guide is held or released, run:
 *
 *   npm run sync:held-guide-notes
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HELD_GUIDES } from '../src/features/notes/guides/teacherGuides.js'
import { heldNotesFromBundle } from '../src/features/notes/guides/guideCore.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const seed = JSON.parse(readFileSync(join(REPO, 'src/features/notes/seed/grade7Seed.json'), 'utf8'))
const out = join(REPO, 'src/features/notes/guides/data/heldNotes.json')

const notes = heldNotesFromBundle(seed, HELD_GUIDES)
writeFileSync(out, `${JSON.stringify(notes, null, 1)}\n`)
console.log(`wrote ${notes.length} held notes to ${out.slice(REPO.length + 1)}`)
