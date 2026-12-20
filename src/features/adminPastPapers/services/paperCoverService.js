/**
 * Making a paper's cover picture for the Papers list (see
 * ../lib/paperCoverCore.js for what it is and why).
 *
 * Page 1 is rendered in the admin's browser with the same reader the Studio
 * uses for figures and tick pages (`openPaperPages`), the top of it is cut
 * out, and the result is saved under the admin's own papers folder with a
 * timestamped name. The paper document gets `coverTop`, which the published
 * index carries to the list as `coverUrl`.
 */

import { doc, updateDoc } from 'firebase/firestore'
import { getDownloadURL, ref as storageRef } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'
import { db, storage } from '../../../firebase/config'
import { coverAssets, coverCropRect } from '../lib/paperCoverCore.js'

async function cropTop(pageBlob) {
  const bitmap = await createImageBitmap(pageBlob)
  try {
    const r = coverCropRect(bitmap.width, bitmap.height)
    if (!r) throw new Error('The first page could not be read.')
    const canvas = document.createElement('canvas')
    canvas.width = r.dw
    canvas.height = r.dh
    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, r.dw, r.dh)
    ctx.drawImage(bitmap, r.sx, r.sy, r.sw, r.sh, 0, 0, r.dw, r.dh)
    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the picture.'))), 'image/jpeg', 0.82)
    })
  } finally {
    bitmap.close?.()
  }
}

/**
 * Make and save one paper's cover picture.
 * @returns {Promise<{url, path, page, madeAtMs}>} what was written as `coverTop`
 */
export async function makePaperCover({ uid, paper }) {
  if (!uid) throw new Error('Sign in again to make cover pictures.')
  const assets = coverAssets(paper)
  if (!assets.length) throw new Error('This paper has no question pages uploaded.')
  // Loaded on press: the PDF reader is large and the list page doesn't need it.
  const { openPaperPages } = await import('../lib/paperFigureAttach')
  const pages = await openPaperPages({ assets, paperId: paper.id })
  if (!pages.numPages) throw new Error('This paper has no question pages uploaded.')
  const pageBlob = await pages.render(1)
  const blob = await cropTop(pageBlob)
  const madeAtMs = Date.now()
  const path = `papers/${uid}/${paper.id}/cover/top-${madeAtMs.toString(36)}.jpg`
  // The name carries a timestamp, so the file never changes: browsers may keep it.
  await uploadBytes(storageRef(storage, path), blob, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' })
  const url = await getDownloadURL(storageRef(storage, path))
  const coverTop = { url, path, page: 1, madeAtMs }
  await updateDoc(doc(db, 'pastPapers', paper.id), { coverTop })
  return coverTop
}
