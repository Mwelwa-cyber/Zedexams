/**
 * "This file is in Downloads now": said by nativeDownload.js after a save in the
 * Android app, heard by app/SavedFileNote.jsx, which offers Open and Share.
 */
let listener = null

/** Hear about each saved file. Returns a function that stops listening. */
export function onSavedFile(fn) {
  listener = fn
  return () => { if (listener === fn) listener = null }
}

/** Is a screen there to say it? When not, the phone's own short message does. */
export const savedFileIsShown = () => Boolean(listener)

/** @param {{uri: string, filename: string, mimeType: string, blob: Blob}} file */
export function announceSavedFile(file) {
  listener?.(file)
}
