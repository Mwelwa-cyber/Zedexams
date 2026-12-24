/**
 * Which SBA instrument the teacher is working in — the new CBC one (Grades
 * 4–5) or the old 2013 OBC one (Grades 5–7). Source of truth, in order:
 * the `?curriculum=` URL param (so links between the three SBA tools carry it
 * across), the teacher's last choice (localStorage), then — for a teacher who
 * has never chosen — the OLD curriculum if they already have old-curriculum
 * drafts on this device (so their work doesn't seem to have vanished), else the
 * default (new).
 */

import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  DEFAULT_SBA_CURRICULUM,
  normalizeSbaCurriculum,
  getSbaCurriculum,
  sbaClassFrom,
} from '../config/sbaCurriculum'
import { readActiveAssignmentSeed } from '../utils/activeAssignmentSeed'
import { curriculumSeedFromProfile } from '../utils/teacherDefaults'

const STORAGE_KEY = 'examprep:sba:curriculum'

// The choice is remembered PER TEACHER: on a shared device one teacher's pick
// must not become the next teacher's. Signed-out use falls back to the bare key.
const keyFor = (uid) => (uid ? `${STORAGE_KEY}:${uid}` : STORAGE_KEY)

function readStored(uid) {
  try { return normalizeSbaCurriculum(localStorage.getItem(keyFor(uid))) } catch { return null }
}

/** Remember the teacher's pick on this device. */
export function rememberSbaCurriculum(uid, value) {
  try { localStorage.setItem(keyFor(uid), value) } catch { /* private mode */ }
}

// The signed-in teacher, or null outside an AuthProvider (tests, previews).
function useOptionalAuth() {
  try {
    return useAuth()
  } catch {
    return null
  }
}

/** The teacher's class as SBA sees it, from what this device already knows. */
export function savedSbaClass(uid, userProfile) {
  return sbaClassFrom(readActiveAssignmentSeed(uid) || curriculumSeedFromProfile(userProfile))
}

// Mark-sheet / plan drafts live in the Universal Draft Manager, whose local
// mirror key is `examprep:draft:<studioId>:<uid>:<draftId>`. Old-curriculum
// draftIds are `<studioId>-<subject>-<grade>`; new-curriculum ones add a
// `-cbc-` segment (see sbaComboDraftId), so any other such key is old work.
const MANAGED_DRAFT_STUDIOS = ['sba_tracker', 'sba_planner']
// Pre-Draft-Manager localStorage drafts (no `cbc:` segment = old work).
const LEGACY_DRAFT_PREFIXES = ['examprep:sba-tracker:draft:', 'examprep:sba-planner:draft:']

/** True when this device holds an old-curriculum SBA draft. */
export function hasOldSbaDraft(uid = null) {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) || ''
      // Managed drafts carry the owner's uid, so another teacher's don't count.
      const studio = MANAGED_DRAFT_STUDIOS.find((id) => key.startsWith(
        uid ? `examprep:draft:${id}:${uid}:` : `examprep:draft:${id}:`,
      ))
      if (studio && !key.includes(`:${studio}-cbc-`)) return true
      const legacy = LEGACY_DRAFT_PREFIXES.find((p) => key.startsWith(p))
      if (legacy && !key.slice(legacy.length).startsWith('cbc:')) return true
    }
  } catch { /* storage blocked — no old work to protect */ }
  return false
}

export function useSbaCurriculum() {
  const [params, setParams] = useSearchParams()
  const auth = useOptionalAuth()
  const uid = auth?.currentUser?.uid || null
  const userProfile = auth?.userProfile
  const explicit = normalizeSbaCurriculum(params.get('curriculum')) || readStored(uid)
  const autoOld = !explicit && hasOldSbaDraft(uid)
  const curriculum = explicit || (autoOld ? 'obc'
    : savedSbaClass(uid, userProfile)?.curriculum || DEFAULT_SBA_CURRICULUM)

  const setCurriculum = useCallback((next) => {
    const value = normalizeSbaCurriculum(next) || DEFAULT_SBA_CURRICULUM
    rememberSbaCurriculum(uid, value)
    setParams((prev) => {
      const out = new URLSearchParams(prev)
      out.set('curriculum', value)
      return out
    }, { replace: true })
  }, [setParams, uid])

  // `autoOld`: showing the old curriculum only because of earlier drafts, not
  // because the teacher picked it — the pages say so and offer the switch.
  // `chosen`: the teacher picked it, here or in the address.
  return { curriculum, setCurriculum, autoOld, chosen: Boolean(explicit), config: getSbaCurriculum(curriculum) }
}

/** Append the curriculum to an SBA tool link so the choice carries over. */
export function withSbaCurriculum(path, curriculum) {
  return `${path}?curriculum=${normalizeSbaCurriculum(curriculum) || DEFAULT_SBA_CURRICULUM}`
}
