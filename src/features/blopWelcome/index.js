/**
 * blopWelcome: Blop greets a learner who has just joined, shows them around
 * Home once, and then waits in the corner.
 *
 * Both parts are lazy: render them in a <Suspense>. The voice and the moving
 * drawing come later still, when Blop is about to appear.
 */
import { lazy } from 'react'

// A chunk that fails to load costs the welcome, never the page.
const part = (load) => lazy(() => load().catch(() => ({ default: () => null })))

/** Beside the grade question on /setup. */
export const BlopHello = part(() => import('./components/BlopHello'))
/** The look around and the corner, once in the learner's shell. */
export const BlopGuide = part(() => import('./components/BlopGuide'))
export { setFirstTopic, useBlopGreets, useBlopOn } from './lib/blopState'
