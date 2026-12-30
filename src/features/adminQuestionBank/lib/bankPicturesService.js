/**
 * The openBankPictures callable (functions/questionBankImages/openPictures.js),
 * for the "Pictures" box on /admin/question-review.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'

let callable = null
async function ask(action) {
  // The server may work for up to 540 s; the SDK would give up after 70.
  callable ||= httpsCallable(getFunctions(app, regionFor('openBankPictures')), 'openBankPictures', { timeout: 550_000 })
  const { bank, papers } = (await callable({ action })).data
  return {
    bank: bank.pictures,
    papers: papers.pictures,
    pictures: bank.pictures + papers.pictures,
    questions: bank.questions + papers.questions,
    gone: bank.gone + papers.gone,
    failed: bank.failed + papers.failed,
  }
}

/** How many pictures the site refuses to show. Changes nothing. */
export const countRefusedPictures = () => ask('look')

/** Open them. The counts are what was opened. */
export const openRefusedPictures = () => ask('open')
