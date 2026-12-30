/**
 * The learner's chosen text size, kept in step with Settings > Text size (same
 * tab, by event) and with another tab (by the storage event). Rules:
 * shared/utils/learnerTextSize.js.
 */
import { useEffect, useLayoutEffect, useState } from 'react'
import {
  LEARNER_TEXT_EVENT, LEARNER_TEXT_KEY, applyLearnerText, readLearnerText, writeLearnerText,
} from '../utils/learnerTextSize.js'

export default function useLearnerText() {
  const [size, setSize] = useState(readLearnerText)
  useEffect(() => {
    // The event carries the choice: a phone with no storage still gets it.
    const onChange = (e) => setSize(e.detail)
    const onStorage = (e) => { if (e.key === LEARNER_TEXT_KEY) setSize(readLearnerText()) }
    window.addEventListener(LEARNER_TEXT_EVENT, onChange)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(LEARNER_TEXT_EVENT, onChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return [size, writeLearnerText]
}

/**
 * Puts the size on the page while `on` is true. Before the paint, so opening a
 * page never shows it small first.
 */
export function useLearnerTextOnPage(on) {
  const [size] = useLearnerText()
  useLayoutEffect(() => { applyLearnerText({ id: size, on }) }, [size, on])
}
