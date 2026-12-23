// src/features/notes/lib/hubNote.js
//
// What the Notes hub needs to know about one note, from either source:
//
//   • `notesIndex/{grade}`, the small list the server keeps, whose entries
//     already carry these answers (functions/notesIndexHelpers.js);
//   • the full note, when the list cannot be used.
//
// The server works the answers out with its own copy of the rules, because the
// functions package cannot import src/. functions/notesIndex.test.js runs both
// over the Grade 7 notes and fails if a row would differ.
//
// Pure: no DOM, no React, no Firebase.

import { isReaderNote, noteSearchWords, readerMeta, reviseMinutes } from '../reader/readerCore.js'
import { quizIdsOfBlocks } from './topicList.js'

const NOTE_PICTURE = /\/notes\/[^/]+\.(?:png|jpe?g|webp|gif)$/i

/** The address of every committed note picture in `blocks`, once each. */
export function notePicturePaths(blocks) {
  const out = new Set()
  const walk = (v) => {
    if (typeof v === 'string') { if (NOTE_PICTURE.test(v)) out.add(v) } else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(blocks)
  return [...out]
}

/** True for a list whose entries carry the hub's answers. A list built before
 * the server knew them does not, and the hub then reads the notes instead. */
export function hasHubFields(notes) {
  return Array.isArray(notes) && notes.every((n) => typeof n?.reader === 'boolean')
}

/**
 * One hub row's facts, or null for anything the hub does not list (only
 * reader-format study notes are).
 */
export function hubNote(note) {
  if (!note || note.noteFormat !== 'study') return null
  const light = typeof note.reader === 'boolean'
  const blocks = light ? [] : (Array.isArray(note.blocks) ? note.blocks : [])
  if (light ? !note.reader : !isReaderNote(blocks)) return null
  const facts = light ? note : {
    minutes: readerMeta(blocks).minutes,
    reviseMinutes: reviseMinutes(blocks),
    quizIds: quizIdsOfBlocks(blocks),
    pictures: notePicturePaths(blocks).length,
    words: noteSearchWords(blocks),
  }
  return {
    id: note.id,
    subject: note.subject ?? null,
    topic: note.topic ?? null,
    rawTerm: note.term == null || note.term === '' ? null : String(note.term),
    title: String(note.title || ''),
    // Where a title carries no topic number (the Grade 7 Maths set), the
    // seed key's number keeps the list in syllabus order.
    seedKey: note.seedKey || null,
    minutes: Number(facts.minutes) || 1,
    reviseMinutes: Number(facts.reviseMinutes) || 1,
    quizIds: facts.quizIds || [],
    pictures: Number(facts.pictures) || 0,
    searchText: [note.title, note.subject, note.topic, facts.words].filter(Boolean).join(' ').toLowerCase(),
  }
}
