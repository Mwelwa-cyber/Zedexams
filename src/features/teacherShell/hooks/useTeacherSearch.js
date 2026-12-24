import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import { listMyGenerations } from '../../../utils/teacherLibraryService'
import { listTeacherRegisters } from '../../../utils/classRegister'
import { resourcesFromLists } from '../../../utils/teacherResources'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { buildToolEntries } from '../../../shared/constants/teacherSearchEntries'
import { documentsFromResources } from '../../../shared/utils/dashboardV2Data'

function classEntry(register) {
  const grade = formatClassGrade(register.grade)
  const name = [register.className, register.stream].filter(Boolean).join(' ') || grade
  return {
    id: register.id,
    label: name,
    to: `/teacher/register/${register.id}`,
    detail: [grade !== name ? grade : '', register.year].filter(Boolean).join(' • '),
    keywords: ['class', 'class list', 'register'],
  }
}

/**
 * What the search panel looks through. Mounted only while the panel is open,
 * so nothing is read until a teacher searches. Each list says for itself
 * whether it is 'loading', 'ready' or 'error': one that failed must not read
 * as "you have none".
 */
export default function useTeacherSearch() {
  const { currentUser, isAdmin } = useAuth()
  const { getMyAssessments } = useFirestore()
  const { filterEntries, isAvailable } = useStudioAvailability({ isAdmin: isAdmin === true })
  const uid = currentUser?.uid || null

  const [documents, setDocuments] = useState({ status: 'loading', items: [] })
  const [classes, setClasses] = useState({ status: 'loading', items: [] })
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    const settle = (set) => ({
      done: (items) => { if (!cancelled) set({ status: 'ready', items }) },
      failed: () => { if (!cancelled) set({ status: 'error', items: [] }) },
    })
    setDocuments((prev) => ({ ...prev, status: 'loading' }))
    setClasses((prev) => ({ ...prev, status: 'loading' }))

    const docs = settle(setDocuments)
    Promise.all([listMyGenerations({ uid }), getMyAssessments(uid)])
      .then(([generations, papers]) => {
        const resources = resourcesFromLists(generations || [], papers || [])
        docs.done(documentsFromResources(resources, { limit: resources.length })
          .map((d) => ({ id: d.id, label: d.title, to: d.to, detail: d.meta })))
      })
      .catch(docs.failed)

    const mine = settle(setClasses)
    listTeacherRegisters(uid, { preferCache: true })
      .then((registers) => mine.done((registers || []).map(classEntry)))
      .catch(mine.failed)

    return () => { cancelled = true }
  }, [uid, attempt, getMyAssessments])

  const tools = useMemo(
    () => buildToolEntries({ filterEntries, isAvailable }),
    [filterEntries, isAvailable],
  )

  return { tools, documents, classes, retry }
}
