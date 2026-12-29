/**
 * Where a paper's file comes from: this phone first, then the network.
 *
 * "On this phone" is a copy the learner saved with "Save offline", or in the
 * Android app also the copy it kept from the last time the paper was open
 * (shared/utils/appFileStore.js). Neither needs a connection.
 */
import { ensureAuthAttestation } from '../../../firebase/config'
import { resolvePaperUrl } from '../../../utils/pastPapers'
import { appKeepsFiles, downloadFile, dropKeptFile, keepFile, keptFile } from '../../../shared/utils/appFileStore'
import { deviceFileUrl } from '../../../shared/utils/deviceFile'
import { getPaperFile, replacePaperFile } from './paperOfflineStore'

/** An address for the copy on this phone, or null. */
export async function paperFileOnPhone(paperId, path) {
  const saved = await getPaperFile(paperId, path)
  if (saved) {
    const renew = () => downloadAgain(path, (blob) => replacePaperFile(paperId, path, blob))
    if (saved.size) return deviceFileUrl(saved, renew)
    // An empty copy: get the file now, and the saved copy is mended with it.
    return navigator.onLine === false ? null : renew().then((blob) => deviceFileUrl(blob, renew), () => null)
  }
  const kept = await keptFile(path)
  if (!kept) return null
  void dropIfReplaced(path, kept.from)
  return deviceFileUrl(kept.blob, () => downloadAgain(path, (blob, url) => keepFile(path, blob, url)))
}

/** The file from the network again, given to `store` to take the place of a copy that cannot be read. */
async function downloadAgain(path, store) {
  await ensureAuthAttestation().catch(() => null)
  const url = await resolvePaperUrl(path)
  const blob = await downloadFile(url, { cache: 'reload' })
  if (!blob.size) throw new Error('empty file')
  await store(blob, url)
  return blob
}

/** A paper uploaded again has a new address: forget the old copy, so the next open gets the new one. */
async function dropIfReplaced(path, from) {
  if (navigator.onLine === false) return
  try {
    const now = await resolvePaperUrl(path)
    if (now && from && now !== from) await dropKeptFile(path)
  } catch { /* asked again next time */ }
}

/**
 * The file from the network. The app keeps what it downloads: a PDF here, a
 * scanned page once it has been drawn (KeptImage).
 */
export async function fetchPaperFile(path) {
  if (!appKeepsFiles()) return resolvePaperUrl(path)
  // Storage refuses a device whose check is not finished. Wait for it here, and
  // ask anyway if it does not come.
  await ensureAuthAttestation().catch(() => null)
  const url = await resolvePaperUrl(path)
  if (!url || !/\.pdf$/i.test(path)) return url
  try {
    const blob = await downloadFile(url)
    void keepFile(path, blob, url)
    return deviceFileUrl(blob, () => downloadAgain(path, (again, from) => keepFile(path, again, from)))
  } catch {
    return url // the reader downloads it itself, and says so when it cannot
  }
}
