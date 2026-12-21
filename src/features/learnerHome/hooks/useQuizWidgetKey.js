/**
 * useQuizWidgetKey — gives the Android "Question of the day" widget the key
 * it answers Today's Quiz with while the app is closed.
 *
 * Runs on Home, for the signed-in learner, and only does anything once the
 * learner has actually placed the widget: no widget, no key. A key is asked
 * for when the widget has none, when it holds another learner's (a shared
 * phone), or when it is a month old (keys expire after two). On the web, and
 * on an APK without the widget, nothing runs.
 */
import { useEffect } from 'react'
import { isNativePlatform } from '../../../utils/runtime'
import { quizWidgetStatus, setQuizWidgetKey } from '../../../utils/quizWidgetBridge'
import { issueQuizWidgetKey } from '../../dailyQuiz'
import { quizWidgetNeedsKey, quizWidgetOwnerTag } from '../lib/quizWidgetKeyCore'

export default function useQuizWidgetKey(uid) {
  useEffect(() => {
    if (!uid || !isNativePlatform()) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const status = await quizWidgetStatus()
        if (cancelled || !status) return
        const owner = await quizWidgetOwnerTag(uid)
        if (cancelled || !quizWidgetNeedsKey(status, owner)) return
        const issued = await issueQuizWidgetKey()
        if (cancelled || !issued?.key) return
        await setQuizWidgetKey({ key: issued.key, owner })
      } catch (err) {
        // The widget keeps saying "Open ZedExams"; Home tries again next time.
        console.warn('question of the day widget: no key', err)
      }
    })()
    return () => { cancelled = true }
  }, [uid])
}
