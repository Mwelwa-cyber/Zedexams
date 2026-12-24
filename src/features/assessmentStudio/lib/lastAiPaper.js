/**
 * The last paper Zed wrote for a teacher, until it is used (T3-2).
 *
 * A finished paper has already used one of the month's papers, so it must
 * outlive the window that asked for it: closing the window, leaving the page
 * and stopping the wait all keep it, and the window offers it again.
 *
 * Within one visit the whole answer is held in memory. On the device only a
 * pointer is written (the id of the saved paper, its title and the settings it
 * was made with), so a refresh can load it back from the teacher's own saved
 * documents. Keyed by account, so a shared phone never offers one teacher
 * another's paper.
 *
 * Pure apart from localStorage. Tested under plain `node`.
 */

import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage.js'

export const KEEP_DAYS = 7
const KEEP_MS = KEEP_DAYS * 24 * 60 * 60 * 1000

const keyFor = (uid) => `zedexams:last-ai-paper:${uid}`

const NOTHING = Object.freeze({ writing: false, paper: null })
const states = new Map() // uid -> { writing, paper }
const listeners = new Set()

function setState(uid, next) {
  states.set(uid, next)
  listeners.forEach((fn) => fn())
}

/** The pointer on this device, when it is whole and not too old. */
function readPointer(uid, now) {
  const saved = readJson(keyFor(uid), null)
  if (!saved || typeof saved !== 'object' || !saved.id || !saved.form) return null
  const at = Number(saved.at)
  if (!Number.isFinite(at) || now - at > KEEP_MS) {
    removeKey(keyFor(uid))
    return null
  }
  return { id: String(saved.id), title: String(saved.title || ''), form: saved.form, at, data: null }
}

export function subscribeLastAiPaper(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** `{ writing, paper }` for this teacher. The same object until it changes. */
export function getLastAiPaper(uid, now = Date.now()) {
  if (!uid) return NOTHING
  if (!states.has(uid)) states.set(uid, { writing: false, paper: readPointer(uid, now) })
  return states.get(uid)
}

/** Zed has started, or stopped, writing a paper for this teacher. */
export function setAiPaperWriting(uid, writing) {
  if (!uid) return
  const current = getLastAiPaper(uid)
  if (current.writing === Boolean(writing)) return
  setState(uid, { ...current, writing: Boolean(writing) })
}

/**
 * Keep a finished paper.
 *
 * @param {string} uid
 * @param {{id?: string, form: object, data: object}} paper `data` is the
 *   generator's own answer; `form` is what the teacher asked for
 */
export function keepAiPaper(uid, { id = '', form, data }, now = Date.now()) {
  if (!uid || !data?.assessment) return
  const title = String(data.assessment.header?.title || '')
  setState(uid, { writing: false, paper: { id: String(id || ''), title, form, at: now, data } })
  if (id) writeJson(keyFor(uid), { id, title, form, at: now })
}

/** The teacher has used the paper, or does not want it offered. */
export function forgetAiPaper(uid) {
  if (!uid) return
  const current = getLastAiPaper(uid)
  removeKey(keyFor(uid))
  if (current.paper) setState(uid, { ...current, paper: null })
}

/**
 * A saved paper document as the answer the window already knows how to show,
 * or null when it holds no paper.
 */
export function answerFromSaved(gen) {
  if (!gen?.output || !Array.isArray(gen.output.sections)) return null
  return {
    assessment: gen.output,
    sourcing: gen.sourcing || null,
    quality: gen.quality || null,
    blueprint: gen.blueprint || null,
    warning: '',
    preview: null,
  }
}

/** Test only: forget what this page load knows, as a refresh does. */
export function __resetLastAiPaper() {
  states.clear()
  listeners.clear()
}
