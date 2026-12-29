/**
 * "Save offline" for one paper: its files, its answers, and its quiz, so the
 * paper can be read and practised with no internet. The quiz is only read
 * once, which is what puts it on the device; an exam still needs the server.
 * What is locked stays locked: the quiz page decides that, online or not.
 */
import { resolvePaperUrl } from '../../../utils/pastPapers'
import { loadPublicQuiz } from '../../../utils/pastPaperQuiz'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus'
import { putPaperFile, removePaperOffline } from '../lib/paperOfflineStore'

/** The copy the page already downloaded to show the paper, or a fresh one. */
async function fetchFile(url, signal) {
  const get = async (cache) => {
    const res = await fetch(url, { mode: 'cors', cache, signal })
    if (!res.ok) throw new Error(`Download fetch failed: ${res.status}`)
    const blob = await res.blob()
    if (blob.size === 0) throw new Error('Download was empty.')
    return blob
  }
  try {
    return await get('force-cache')
  } catch (err) {
    if (signal.aborted) throw err
    // A page shown as a picture is kept in a form this read may not open.
    return get('reload')
  }
}

/** Rejects as soon as `signal` stops, even where the work itself cannot be stopped. */
function orStop(work, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Stopped', 'AbortError'))
    if (signal.aborted) { stop(); return }
    signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

/** Resolves once everything is on the device; otherwise rejects and leaves nothing half saved. */
export async function savePaper({ paper, title, paths, signal }) {
  try {
    if (!paths.length) throw new Error('No file to save for this paper.')
    for (const path of paths) {
      const url = await orStop(resolvePaperUrl(path), signal)
      await putPaperFile(paper.id, path, await orStop(fetchFile(url, signal), signal), { title })
    }
    // `loadPublicQuiz` reports a failure rather than throwing, and a paper
    // without its quiz is still worth keeping.
    if (paperQuizIsAttached(paper)) await orStop(loadPublicQuiz(paper.quizId), signal)
  } catch (err) {
    await removePaperOffline(paper.id)
    throw err
  }
}
