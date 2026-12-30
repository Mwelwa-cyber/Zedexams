/**
 * Puff's guide for teachers: the welcome of a new account, and help with every
 * part of the teacher side.
 *
 * `PuffGuide` is lazy: the drawings, the words and the voice are fetched after
 * the page, and only where Puff may be. The rest is small.
 */
import { lazy } from 'react'

export const PuffGuide = lazy(() => import('./components/PuffGuide'))
export { usePuffAvailable, usePuffPrefs } from './lib/usePuff'
export { setPuffPref } from './lib/puffPrefs'
