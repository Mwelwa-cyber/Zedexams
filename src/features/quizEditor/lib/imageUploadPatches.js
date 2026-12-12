/**
 * What an image upload does to the question (or passage) that owns the image,
 * at each of its three moments. Pure — no React, no Firebase.
 *
 * THE RULE: a picture that is already there stays there until its replacement
 * has finished uploading. The upload used to blank `imageUrl` the moment it
 * started, so a re-crop (or Replace) showed an empty card for the length of
 * the upload and relied on a catch block to put the old picture back. Now the
 * start patch does not touch the image at all, so there is nothing to restore:
 * a failed or abandoned upload simply leaves the holder as it was.
 *
 * `holder` is a standalone question or a passage. Only a question carries
 * `imageAssetId`, so that key is written only when the holder already has it
 * or the caller says it is a question.
 */

export const UPLOAD_STEPS = Object.freeze({ COMPRESSING: 'compressing', UPLOADING: 'uploading' })

/** Upload begins: flags only. The current image is NOT cleared. */
export function uploadStartPatch() {
  return { imageUploading: true, imageUploadStep: UPLOAD_STEPS.COMPRESSING }
}

/** Compression done, bytes on their way. */
export function uploadStepPatch(step = UPLOAD_STEPS.UPLOADING) {
  return { imageUploadStep: step }
}

/**
 * Upload finished: only now does the new picture take the old one's place.
 * Returns null for a URL that is not a non-empty string, so a caller cannot
 * swap a good picture for nothing.
 */
export function uploadSuccessPatch(imageUrl, { isQuestion = false } = {}) {
  if (typeof imageUrl !== 'string' || !imageUrl.trim()) return null
  const patch = { imageUrl, imageUploading: false, imageUploadStep: '' }
  // A fresh upload is not a library asset, whatever the old picture was.
  if (isQuestion) patch.imageAssetId = ''
  return patch
}

/** Upload failed: flags off, image untouched (it was never cleared). */
export function uploadFailurePatch() {
  return { imageUploading: false, imageUploadStep: '' }
}

/** True when the card should show the OLD picture while a new one uploads. */
export function showsCurrentImageWhileUploading(holder) {
  return Boolean(holder?.imageUploading && typeof holder?.imageUrl === 'string' && holder.imageUrl)
}
