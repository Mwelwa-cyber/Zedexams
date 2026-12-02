/**
 * Pure rules for the New Class form's draft. Node-tested: registerDraftCore.test.js.
 *
 * Only a NEW class is drafted: an existing class's source of truth is its saved
 * document. "Work" is what the teacher typed or chose — class name, grade,
 * stream — NOT what the editor seeds for them (school, teacher name, year), or
 * merely opening the form would file a draft.
 */

export const REGISTER_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000

export function registerDraftKey(uid) {
  return uid ? `zedexams-register-draft:${uid}` : null
}

export function registerFormHasWork(form) {
  if (!form) return false
  return Boolean(String(form.className || '').trim() || form.grade || String(form.stream || '').trim())
}

export function buildRegisterDraftPayload({ uid, editing, form, nameIsAuto, now = Date.now() }) {
  const key = registerDraftKey(uid)
  if (!key || editing || !registerFormHasWork(form)) return null
  return { key, draft: { form, nameIsAuto: Boolean(nameIsAuto), savedAt: now } }
}

export function parseRegisterDraft(raw, now = Date.now()) {
  if (!raw) return null
  let d
  try { d = JSON.parse(raw) } catch { return null }
  if (!d || typeof d !== 'object') return null
  if (typeof d.savedAt !== 'number' || now - d.savedAt > REGISTER_DRAFT_TTL) return null
  if (!d.form || typeof d.form !== 'object' || !registerFormHasWork(d.form)) return null
  return d
}
