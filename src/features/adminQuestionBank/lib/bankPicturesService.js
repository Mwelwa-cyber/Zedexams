/**
 * The openBankPictures callable (functions/questionBankImages/), for the
 * "Pictures" box on /admin/question-review.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'
import { newRun } from './bankTidyService'

let callable = null
async function ask(data) {
  // The server may work for up to 540 s; the SDK would give up after 70.
  callable ||= httpsCallable(getFunctions(app, regionFor('openBankPictures')), 'openBankPictures', { timeout: 550_000 })
  return (await callable(data)).data
}

const inBoth = ({ bank, papers }) => ({
  papers: papers.pictures,
  pictures: bank.pictures + papers.pictures,
  questions: bank.questions + papers.questions,
  gone: bank.gone + papers.gone,
  failed: bank.failed + papers.failed,
})

/**
 * What can be brought back. Changes nothing.
 * `refused`: pictures the site refuses to show. `shared`: questions that lost a
 * map or passage they shared ({pictures, words}), stood `alone`, or cannot be
 * settled (`unsure`: papers disagree, `lost`: no paper holds it any more).
 * `shared.read`: how many papers and questions they were compared with.
 */
export async function lookForPictures() {
  const [refused, shared] = await Promise.all([ask({ action: 'look' }), ask({ action: 'lookShared' })])
  return { refused: inBoth(refused), shared }
}

/** Bring it all back. Answers in the same shape, with what was done. */
export async function bringPicturesBack({ refused, shared }) {
  const out = { refused: { ...refused, failed: 0 }, shared: { ...shared, failed: 0 } }
  if (refused.pictures) out.refused = inBoth(await ask({ action: 'open' }))
  if (shared.pictures + shared.words + shared.alone) out.shared = await ask({ action: 'bringShared', run: newRun() })
  return out
}

/** Take back the maps and passages of the last press. Returns how many questions changed. */
export async function undoShared(run) {
  let back = 0
  for (;;) {
    const part = await ask({ action: 'undoShared', run })
    back += part.back
    if (part.done) return back
  }
}
