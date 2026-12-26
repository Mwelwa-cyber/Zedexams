/**
 * useStudyWidgetSync — keeps the Android home screen widget in step with Home.
 *
 * Whenever Home has fresh numbers (on open, and again when the learner comes
 * back from a note, quiz or paper and the dashboard refreshes), it builds the
 * widget snapshot and hands it to the native widget. An identical snapshot is
 * not sent twice. Away from Home, utils/learningDay and the timetable change
 * the parts that changed (utils/studyWidgetPatch). On the web, and on an APK without the widget, nothing runs.
 */
import { useEffect, useRef } from 'react'
import { isNativePlatform } from '../../../utils/runtime'
import { saveStudyWidget } from '../../../utils/studyWidgetBridge'
import { buildWidgetSnapshot } from '../lib/studyWidgetSnapshot'

export default function useStudyWidgetSync({
  uid, ready, streak, weekDays, plan, timetables, grade, timetable, subjectLabel,
}) {
  const lastSent = useRef('')

  useEffect(() => {
    if (!uid || !ready || !isNativePlatform()) return
    const snapshot = buildWidgetSnapshot({
      streak, weekDays, plan, timetables, grade, timetable, subjectLabel, now: new Date(),
    })
    const json = uid + JSON.stringify(snapshot)
    if (json === lastSent.current) return
    lastSent.current = json
    saveStudyWidget(snapshot, uid)
  }, [uid, ready, streak, weekDays, plan, timetables, grade, timetable, subjectLabel])
}
