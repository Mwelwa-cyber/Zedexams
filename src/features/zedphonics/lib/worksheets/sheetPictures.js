/**
 * Fetches the outlines that are files, only those a sheet uses, and keeps them
 * as `data:` addresses: a drawing shown as an image may not open other files.
 */
import { SHEET_FILES } from './pictures'
import { picturesOn } from './sheetDraw'

const have = {}
const asked = new Map()

export const sheetPictureUrl = (word) => `/images/zedphonics/sheets/${word}.webp`

const asData = (blob) => new Promise((ok, fail) => {
  const reader = new FileReader()
  reader.onload = () => ok(reader.result)
  reader.onerror = () => fail(reader.error)
  reader.readAsDataURL(blob)
})

const fetchOne = async (word) => {
  const res = await fetch(sheetPictureUrl(word))
  const blob = await res.blob()
  // A missing file can come back as the site's own page.
  if (!res.ok || !blob.type.startsWith('image/')) throw new Error(`No outline for ${word}`)
  have[word] = await asData(blob)
}

const filesOf = (sheet) => picturesOn(sheet).filter((word) => SHEET_FILES.includes(word))

/** What is here already, by word, and whether that is all the sheet needs. */
export const picturesHere = (sheet) => Object.fromEntries(filesOf(sheet).filter((w) => have[w]).map((w) => [w, have[w]]))
export const allHere = (sheet) => filesOf(sheet).every((w) => have[w])

/** Waits for the sheet's outlines. One that cannot be fetched is left out, and asked for again next time. */
export async function fetchPictures(sheet) {
  await Promise.all(filesOf(sheet).filter((w) => !have[w]).map((word) => {
    if (!asked.has(word)) asked.set(word, fetchOne(word).catch(() => {}).finally(() => asked.delete(word)))
    return asked.get(word)
  }))
  return picturesHere(sheet)
}
