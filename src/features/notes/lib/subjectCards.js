// src/features/notes/lib/subjectCards.js
//
// The Notes hub's first step, "Pick a subject", in the owner's design
// (2026-12-19): one soft-coloured card per subject with its picture, how
// many notes it has, how many of them this learner has completed, and a
// "Download all notes for offline" card under them.
//
// Every number on the cards is real: the notes the hub can open, and the
// learner's own progress records. Nothing here is authored.
//
// Pure: no DOM, no React, no Firebase.

import { termProgress } from './topicList.js'
import { SUBJECTS, normalizeSubject } from '../../../config/curriculum.js'

/**
 * Each subject's colour, as the owner's picture has them: English lavender,
 * Mathematics blue, Social Studies amber, Integrated Science green. `tone`
 * tints the card, its border and its pill; `ink` is the pill's text, a
 * token the theme already deepens by day and lightens by night so it stays
 * readable on both cards.
 */
export const SUBJECT_CARD_TONES = Object.freeze({
  english: 'purple',
  mathematics: 'blue',
  'social-studies': 'amber',
  science: 'green',
  'integrated-science': 'green',
  technology: 'pink',
  'expressive-arts': 'pink',
  'home-economics': 'orange',
})

const TONES = Object.freeze({
  purple: { tone: 'var(--lhx-indigo2)', ink: 'var(--lhx-purple-deep)' },
  blue: { tone: 'var(--lhx-blue)', ink: 'var(--lhx-blue-deep)' },
  amber: { tone: 'var(--lhx-yellow)', ink: 'var(--lhx-amber-ink)' },
  green: { tone: 'var(--lhx-green)', ink: 'var(--lhx-green-dark)' },
  pink: { tone: 'var(--lhx-pink)', ink: 'var(--lhx-pink-deep)' },
  orange: { tone: 'var(--lhx-orange)', ink: 'var(--lhx-orange-deep)' },
})
const FALLBACK_ORDER = ['purple', 'blue', 'amber', 'green', 'pink', 'orange']

/** The card's colour pair for a subject id; a subject with no colour of its
 * own takes the next in a fixed cycle by its place on the list. */
export function subjectCardTone(subjectId, index = 0) {
  const name = SUBJECT_CARD_TONES[String(subjectId || '').toLowerCase()]
    || FALLBACK_ORDER[Math.abs(Number(index) || 0) % FALLBACK_ORDER.length]
  return { name, ...TONES[name] }
}

/**
 * The curriculum id a note's subject belongs to, as the hub keys its
 * subjects.
 *
 * Notes store their subject as the display label (what the importer and
 * the seed sets write), older ones as the id, and a few as a knowledge-base
 * slug with underscores. The grade's subject list is keyed by id. Keying
 * the hub by the stored value lowercased let a two-word label miss its id,
 * so the subject showed twice: once with its notes, under a name made from
 * the label, and once more as an empty "coming soon" card under the id.
 * A value that names no subject in the catalogue keeps its own lowercased
 * form, so a stray subject still gets a card rather than vanishing.
 */
export function subjectKeyOf(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return 'other'
  const lower = raw.toLowerCase()
  const label = normalizeSubject(raw)
  const hit = SUBJECTS.find((s) => s.id === lower || s.label === label)
  return hit ? hit.id : lower
}

/**
 * The grade's subjects that have no notes yet, in the grade's own order.
 *
 * Pick a subject used to list only the subjects with notes, so a Grade 7
 * learner never saw three of their seven subjects at all and could not tell
 * "not built yet" from "not my subject". These are
 * shown under the others as "Notes coming soon" cards that open nothing,
 * because there is nothing inside them to open.
 *
 * The keys are compared by curriculum id ({@link subjectKeyOf}), so a key
 * given as a label or a slug still counts its subject as having notes.
 *
 * @param {Array<{id:string,label:string}>} gradeSubjects  getGradeSubjects(grade)
 * @param {Iterable<string>} keysWithNotes  the subject keys the hub has notes for
 */
export function comingSoonSubjects(gradeSubjects, keysWithNotes) {
  const have = new Set([...(keysWithNotes || [])].map(subjectKeyOf))
  return (Array.isArray(gradeSubjects) ? gradeSubjects : [])
    .filter((s) => s && s.id && !have.has(subjectKeyOf(s.id)))
    .map((s) => ({ key: String(s.id).toLowerCase(), label: s.label || s.id }))
}

/**
 * "12/23 completed": the subject's real notes (the demo row is not one) and
 * how many of them the learner has finished. Null when the subject has no
 * real note yet, so no card shows "0/0".
 */
export function subjectCompleted(rows, progressById = {}) {
  const real = (Array.isArray(rows) ? rows : []).filter((r) => r && r.downloadable)
  if (real.length === 0) return null
  const { learned, total } = termProgress(real, progressById)
  return { done: learned, total, label: `${learned}/${total} completed` }
}

/**
 * The download card's second line and its ring's fill (0–1).
 *
 * The owner's picture gives a size ("42 MB"), and data costs a learner money,
 * so the line says about how much is still to fetch (`megabytes`, from
 * {@link offlineMegabytes}). After a run that could not save everything
 * (`failed`) it says so, instead of quietly counting what did arrive.
 *
 * `picturesInApp` is the Android app: it shows the pictures that came with the
 * installed build and gets newer ones from the site, so with every note saved
 * it must not promise every picture (lib/notePictures.js).
 *
 * @param {{saved:number, total:number, saving: null|{done:number,total:number}, failed?:number, megabytes?:number, picturesInApp?:boolean}} s
 */
export function offlineSummary({ saved = 0, total = 0, saving = null, failed = 0, megabytes = 0, picturesInApp = false } = {}) {
  if (saving) {
    const fill = saving.total > 0 ? saving.done / saving.total : 0
    return { line: `Saving ${saving.done} of ${saving.total} notes…`, fill, busy: true, complete: false }
  }
  const have = Math.min(saved, total)
  if (failed > 0 && have < total) {
    return {
      line: `${have} of ${total} notes saved. The rest did not save. Check your internet and tap to try again.`,
      fill: total > 0 ? have / total : 0, busy: false, complete: false,
    }
  }
  const size = megabytes > 0 ? ` · about ${megabytes} MB ${have > 0 ? 'left' : ''}`.trimEnd() : ''
  if (total > 0 && have >= total) {
    return {
      line: picturesInApp
        ? `${total === 1 ? '1 note' : `All ${total} notes`} saved. Some newer pictures still need internet.`
        : `Available offline · all ${total} ${total === 1 ? 'note' : 'notes'}`,
      fill: 1, busy: false, complete: true,
    }
  }
  if (have > 0) {
    return { line: `${have} of ${total} notes saved on this device${size}`, fill: have / total, busy: false, complete: false }
  }
  return {
    line: `${total} ${total === 1 ? 'note' : 'notes'} · read them without data${size}`,
    fill: 0, busy: false, complete: false,
  }
}

// Averages over the Grade 7 set (2026-12): 467 pictures in 23.6 MB, 105 notes
// in 1.5 MB. Good enough for "about".
const PICTURE_KB = 50
const NOTE_KB = 15

/** About how many megabytes saving these rows will use, or 0 when the rows do
 * not say how many pictures they have. Rounded up, never less than 1. The
 * Android app fetches only the words (`withPictures: false`). */
export function offlineMegabytes(rows, { withPictures = true } = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => Number.isFinite(r?.pictures))
  if (list.length === 0) return 0
  const kb = list.reduce((sum, r) => sum + NOTE_KB + (withPictures ? r.pictures * PICTURE_KB : 0), 0)
  return Math.max(1, Math.ceil(kb / 1000))
}
