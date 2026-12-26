// src/shared/utils/smallNotePicture.js
//
// The small copy of a committed note picture.
//
// Every /notes/<file>.png and .jpg has a WebP copy beside it with the same
// name (scripts/make-small-note-pictures.py), about half the size. Notes and
// quizzes keep naming the original, because an installed app that is older
// than the copies has only the original; a screen asks for the copy and falls
// back to the original when it cannot be loaded.
//
// GIFs move, and uploads and files in a folder under /notes/ have no copy, so
// all of those come back as they are.

const HAS_COPY = /^((?:https:\/\/(?:www\.)?zedexams\.com)?\/notes\/[^/?#]+)\.(?:png|jpe?g)$/i

export function smallNotePicture(url) {
  return typeof url === 'string' ? url.trim().replace(HAS_COPY, '$1.webp') : url
}
