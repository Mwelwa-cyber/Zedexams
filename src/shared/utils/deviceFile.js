/**
 * Files that are already on this device, handed around by address.
 *
 * A viewer takes a `url`, so a saved file is given a `blob:` one. An <img> or
 * an <audio> can show that address, but the page must not `fetch()` it: the
 * site's Content-Security-Policy (firebase.json) has no `blob:` under
 * connect-src, so the live site refuses, and the refusal ("Failed to fetch")
 * looks exactly like having no internet. The Android app and `npm run dev`
 * send no such header, so it works there. Code that needs the BYTES asks
 * `deviceFile(url)` for them instead.
 */

const files = new Map()

/**
 * An address for a file on this device.
 *
 * @param {Blob} blob
 * @param {() => Promise<Blob>} renew Gets the file again from the network and
 *   puts it in place of this copy, for when this copy cannot be read.
 */
export function deviceFileUrl(blob, renew) {
  const url = URL.createObjectURL(blob)
  files.set(url, { blob, renew })
  return url
}

/** The `{ blob, renew }` behind an address made above, or null for any other. */
export function deviceFile(url) {
  return files.get(url) || null
}
