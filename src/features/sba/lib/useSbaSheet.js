import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getSbaCurriculum, sbaComboDraftId } from '../../../config/sbaCurriculum'
import { rememberSbaCurriculum, useSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { useGenerationInUrl, GEN_PARAM } from '../../../hooks/useGenerationInUrl'
import { idbListDrafts } from '../../../hooks/draft/draftIdbStore'
import { listDraftsRemote } from '../../../hooks/draft/draftCloudSync'
import { listMyGenerations } from '../../../utils/teacherLibraryService'
import {
  buildSheetList,
  documentPlace,
  isRealCombo,
  sameCombo,
  sheetIdForDocument,
  sheetKey,
} from './sbaSheetCore'
import { useSbaClass } from './useSbaClass'

const lastKey = (studioId, uid) => `zedexams:sba-last:${studioId}:${uid || ''}`

function readLast(studioId, uid) {
  try {
    const last = JSON.parse(localStorage.getItem(lastKey(studioId, uid)))
    return last && isRealCombo(last) ? { ...last, sheetId: String(last.sheetId || '') } : null
  } catch { return null }
}

async function readSheets({ uid, studioId, tool, descriptor }) {
  // Each list can fail alone (offline, private mode); the others still count.
  const read = async (fn) => { try { return await fn() } catch { return [] } }
  const [device, cloud, documents] = await Promise.all([
    read(() => idbListDrafts({ uid })),
    read(() => listDraftsRemote({ uid })),
    read(() => listMyGenerations({ uid, tool, max: 40 })),
  ])
  return buildSheetList({ studioId, descriptor, drafts: [...(device || []), ...(cloud || [])], documents: documents || [] })
}

/**
 * Which SBA sheet is open, and moving between them. The Mark Tracker and the
 * Year Planner share it; each keeps its own rows and saves them.
 *
 * It opens, in order: the document in ?gen=, the sheet named in the address, the
 * sheet last used on this device, the teacher's own class, Mathematics.
 */
export function useSbaSheet({ studioId, tool, descriptor }) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [params, setParams] = useSearchParams()
  const { curriculum: startCurriculum, autoOld, chosen } = useSbaCurriculum()
  const { teacherClass, classes } = useSbaClass()

  const [place, setPlace] = useState(() => {
    const config = getSbaCurriculum(startCurriculum)
    const subject = params.get('subject')
    const grade = params.get('grade')
    const knownSubject = subject && config.getSubject(subject) ? subject : ''
    const knownGrade = grade && config.grades.some((g) => g.value === grade) ? grade : ''
    const own = teacherClass?.curriculum === startCurriculum ? teacherClass : null
    if (knownSubject || knownGrade) {
      return {
        curriculum: startCurriculum,
        subject: knownSubject || own?.subject || 'mathematics',
        grade: knownGrade || own?.grade || config.defaultGrade,
        sheetId: params.get('sheet') || '',
        from: 'address',
      }
    }
    const last = readLast(studioId, uid)
    if (last?.curriculum === startCurriculum) return { ...last, from: 'last' }
    return {
      curriculum: startCurriculum,
      subject: own?.subject || 'mathematics',
      grade: own?.grade || config.defaultGrade,
      sheetId: '',
      from: own?.grade || own?.subject ? 'class' : 'default',
    }
  })
  const key = sheetKey(place)
  const placeRef = useRef(place)
  placeRef.current = place

  const [sheets, setSheets] = useState([])
  const [listed, setListed] = useState(false)
  // True once the teacher has done anything: nothing may move the page then.
  const touchedRef = useRef(false)
  const touch = useCallback(() => { touchedRef.current = true }, [])
  // The content to start the next sheet with: { key, state }.
  const seedRef = useRef(null)
  const takeSeed = useCallback((forKey) => {
    const seed = seedRef.current
    if (seed?.key !== forKey) return null
    seedRef.current = null
    return seed.state
  }, [])

  const goTo = useCallback((next, { state = null, from = 'picked' } = {}) => {
    const target = {
      curriculum: next.curriculum,
      subject: next.subject,
      grade: next.grade,
      sheetId: next.sheetId || '',
    }
    if (sheetKey(target) === sheetKey(placeRef.current)) return
    seedRef.current = state ? { key: sheetKey(target), state } : null
    placeRef.current = { ...target, from }
    setPlace(placeRef.current)
    // A move the page made by itself is not the teacher's choice to remember.
    if (!touchedRef.current) return
    try { localStorage.setItem(lastKey(studioId, uid), JSON.stringify(target)) } catch { /* private mode */ }
    rememberSbaCurriculum(uid, target.curriculum)
    // One write to the address: the old one no longer names what is on screen.
    setParams((prev) => {
      const out = new URLSearchParams(prev)
      out.set('curriculum', target.curriculum)
      for (const name of ['subject', 'grade', 'sheet', GEN_PARAM]) out.delete(name)
      return out
    }, { replace: true })
  }, [setParams, studioId, uid])

  /** Open a listed sheet; its library copy fills it when the draft has gone. */
  const openSheet = useCallback((sheet, opts) => goTo(sheet, {
    ...opts, state: sheet.document ? { ...sheet.document.output, generationId: sheet.document.id } : null,
  }), [goTo])

  /** The newest sheet for a subject and grade, or the empty first one. */
  const openCombo = useCallback((combo, opts) => {
    const newest = sheets.find((s) => sameCombo(s, combo))
    if (newest) openSheet(newest, opts)
    else goTo({ ...combo, sheetId: '' }, opts)
  }, [sheets, openSheet, goTo])

  const changeTo = useCallback((change) => {
    touchedRef.current = true
    const now = placeRef.current
    const config = getSbaCurriculum(change.curriculum || now.curriculum)
    const wanted = { ...now, ...change }
    openCombo({
      curriculum: wanted.curriculum,
      subject: config.getSubject(wanted.subject) ? wanted.subject : 'mathematics',
      grade: config.grades.some((g) => g.value === wanted.grade) ? wanted.grade : config.defaultGrade,
    })
  }, [openCombo])

  const newSheet = useCallback((state) => {
    touchedRef.current = true
    const sheetId = Date.now().toString(36)
    goTo({ ...placeRef.current, sheetId }, { state })
  }, [goTo])

  /** A class's own sheet for this subject, or a new one. Returns its key. */
  const openClassSheet = useCallback(({ grade, className, year, school, same }) => {
    touchedRef.current = true
    const combo = { ...placeRef.current, grade }
    const found = sheets.find((s) => sameCombo(s, combo) && same(s))
    if (found) openSheet(found)
    // Its own id even when nothing is listed: the list may not have loaded, and
    // the plain id could turn out to hold another class.
    else goTo({ ...combo, sheetId: Date.now().toString(36) }, { state: { header: { className, year, school } } })
    return sheetKey(placeRef.current)
  }, [sheets, openSheet, goTo])

  /** Keep the sheet being left in the picker. */
  const keepInList = useCallback((sheet) => {
    const now = placeRef.current
    setSheets((list) => {
      const old = list.find((s) => s.key === sheetKey(now))
      return [
        { ...old, ...now, key: sheetKey(now), ...sheet, savedAt: Date.now() },
        ...list.filter((s) => s.key !== sheetKey(now)),
      ]
    })
  }, [])

  // ── the teacher's sheets ──
  useEffect(() => {
    if (!uid) return undefined
    let on = true
    readSheets({ uid, studioId, tool, descriptor }).then((list) => {
      if (!on) return
      setSheets((held) => [...held, ...list.filter((s) => !held.some((h) => h.key === s.key))])
      setListed(true)
    }).catch(() => {})
    return () => { on = false }
  }, [uid, studioId, tool, descriptor])

  // ── ?gen=<library document> ──
  const [opening, setOpening] = useState(() => Boolean(params.get(GEN_PARAM)))
  const [openFailed, setOpenFailed] = useState(false)
  const restoredRef = useRef(false)
  const { restoring } = useGenerationInUrl({
    tool,
    uid,
    onRestore: async (output, gen) => {
      restoredRef.current = true
      const target = documentPlace(output)
      const mine = !gen?.ownerUid || gen.ownerUid === uid
      if (!target || !mine) { setOpening(false); setOpenFailed(true); return }
      touchedRef.current = true
      const list = await readSheets({ uid, studioId, tool, descriptor })
      const known = list.find((s) => s.generationId === gen.id)
      openSheet(known ? { ...known, document: { ...gen, output } }
        : { ...target, sheetId: sheetIdForDocument(gen.id), document: { ...gen, output } })
      setOpening(false)
    },
  })
  useEffect(() => {
    if (!opening || restoring || restoredRef.current || !uid) return
    setOpening(false)
    setOpenFailed(true)
  }, [opening, restoring, uid])

  // ── nothing chosen yet: the teacher's own class, then a sheet they have ──
  useEffect(() => {
    if (opening || touchedRef.current) return
    const now = placeRef.current
    if (now.from === 'default' && teacherClass?.level === 'primary' && (teacherClass.grade || teacherClass.subject)
      && (!chosen || teacherClass.curriculum === now.curriculum) && !autoOld) {
      const config = getSbaCurriculum(teacherClass.curriculum)
      goTo({
        curriculum: teacherClass.curriculum,
        subject: teacherClass.subject || (config.getSubject(now.subject) ? now.subject : 'mathematics'),
        grade: teacherClass.grade || config.defaultGrade,
      }, { from: 'class' })
      return
    }
    if (!listed || now.sheetId || sheets.some((s) => s.key === sheetKey(now))) return
    const newest = sheets.find((s) => sameCombo(s, now))
    if (newest) openSheet(newest, { from: now.from })
  }, [opening, teacherClass, autoOld, chosen, listed, sheets, goTo, openSheet])

  // The library copy of the open sheet, for when its draft has gone.
  const document = sheets.find((s) => s.key === key)?.document || null
  const ownSheets = useMemo(() => sheets.filter((s) => sameCombo(s, place)), [sheets, place])

  return {
    uid,
    curriculum: place.curriculum,
    config: useMemo(() => getSbaCurriculum(place.curriculum), [place.curriculum]),
    autoOld: autoOld && place.curriculum === 'obc',
    subject: place.subject,
    grade: place.grade,
    sheetId: place.sheetId,
    key,
    draftId: sbaComboDraftId(studioId, place.curriculum, place.subject, place.grade, place.sheetId),
    sheets: ownSheets,
    document,
    classes,
    opening,
    openFailed,
    touch,
    touchedRef,
    takeSeed,
    changeTo,
    openSheet: useCallback((sheet) => { touchedRef.current = true; openSheet(sheet) }, [openSheet]),
    newSheet,
    openClassSheet,
    keepInList,
  }
}
