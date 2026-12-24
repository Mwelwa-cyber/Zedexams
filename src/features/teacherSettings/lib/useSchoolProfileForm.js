import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { getSchoolProfileStrict, saveSchoolProfile } from '../../../utils/schoolProfileService'
import { normalizeSchoolProfile, normalizeSchoolProfilePartial, withSignupSchool } from '../../../utils/schoolProfile'

// Shared loader/saver for the panels backed by schoolProfiles/{uid}
// (School, Branding, Resources, Smart Defaults).
//
// Data-safety contract (review finding — the original version could wipe a
// saved profile):
//   • The STRICT reader is used, and a failed load sets `loadError` instead
//     of silently rendering a blank form over real data. Panels must keep
//     Save/uploads disabled while `loading || loadError` (the hook also
//     refuses to write in that state as a backstop).
//   • Saves write ONLY the keys that changed vs the loaded snapshot
//     (saveSchoolProfile itself writes only the keys it is given), so two
//     panels/tabs editing different slices can never clobber each other.
//
// A profile with no school name shows the one given at sign-up
// (users/{uid}.school), as a value ready to save: the next Save writes it. By
// itself it is not a change, so opening the page never asks to save it.
export function useSchoolProfileForm() {
  const { currentUser, userProfile } = useAuth()
  const signupSchool = withSignupSchool(null, userProfile)?.schoolName || ''
  const uid = currentUser?.uid
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saved, setSavedDoc] = useState(null) // last known stored doc
  const [form, setForm] = useState(() => normalizeSchoolProfile(null))
  const [prefilledName, setPrefilledName] = useState('') // shown, not yet stored
  const loadedRef = useRef(false)
  const prefillDoneRef = useRef(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    if (!uid) {
      setLoading(false)
      return undefined
    }
    setLoading(true)
    setLoadError(false)
    getSchoolProfileStrict(uid)
      .then((profile) => {
        if (cancelled || loadedRef.current) return
        loadedRef.current = true
        const normalized = normalizeSchoolProfile(profile)
        setSavedDoc(normalized)
        setForm(normalized)
        setLoading(false)
      })
      .catch((err) => {
        console.warn('school profile load failed:', err)
        if (cancelled || loadedRef.current) return
        setLoadError(true)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [uid, loadAttempt])

  // Once, after the load. The account's own document can arrive after it.
  useEffect(() => {
    if (!saved || prefillDoneRef.current || !signupSchool) return
    prefillDoneRef.current = true
    if (saved.schoolName) return
    setPrefilledName(signupSchool)
    setForm((prev) => (prev.schoolName ? prev : { ...prev, schoolName: signupSchool }))
  }, [saved, signupSchool])

  const retry = useCallback(() => setLoadAttempt((n) => n + 1), [])

  const dirty = useMemo(
    () =>
      !loading &&
      !loadError &&
      JSON.stringify(form) !== JSON.stringify({
        ...(saved ?? normalizeSchoolProfile(null)),
        ...(prefilledName ? { schoolName: prefilledName } : {}),
      }),
    [form, saved, prefilledName, loading, loadError],
  )

  const patch = (fields) => setForm((prev) => ({ ...prev, ...fields }))

  const guardWritable = () => {
    if (loading || loadError) {
      throw new Error('Your saved school details have not loaded yet — please retry first.')
    }
  }

  // Write only the keys whose values differ from the loaded snapshot.
  const save = async () => {
    guardWritable()
    const base = saved ?? normalizeSchoolProfile(null)
    const changed = {}
    for (const key of Object.keys(form)) {
      if (JSON.stringify(form[key]) !== JSON.stringify(base[key])) changed[key] = form[key]
    }
    // Whatever happens to the name below, it is the teacher's own from here.
    setPrefilledName('')
    if (Object.keys(changed).length === 0) return base
    await saveSchoolProfile(uid, changed)
    const stored = normalizeSchoolProfilePartial(changed)
    setSavedDoc((prev) => normalizeSchoolProfile({ ...(prev ?? {}), ...stored }))
    // Show the stored form of each saved field, unless it was edited again
    // (or an upload landed on it) while the save was running.
    setForm((prev) => {
      const next = { ...prev }
      for (const key of Object.keys(stored)) {
        if (prev[key] === changed[key]) next[key] = stored[key]
      }
      return next
    })
    return normalizeSchoolProfile({ ...base, ...changed })
  }

  // Immediate write of a small field set (upload flows): exactly these keys.
  // Only these keys change in the form too: `form` here is the one from when
  // the upload started, so writing all of it back would undo another upload or
  // text typed since — and the next Save would then store the blanks.
  const saveFields = async (fields) => {
    guardWritable()
    await saveSchoolProfile(uid, fields)
    const stored = normalizeSchoolProfilePartial(fields)
    setSavedDoc((prev) => normalizeSchoolProfile({ ...(prev ?? {}), ...stored }))
    setForm((prev) => ({ ...prev, ...stored }))
  }

  return { uid, loading, loadError, retry, form, patch, setForm, save, saveFields, dirty }
}
