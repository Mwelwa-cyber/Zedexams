/**
 * Save a CSV (the class list, or the import template) on every kind of device.
 */

import { isNativePlatform } from '../../../utils/runtime'
import { saveBlob } from '../../../utils/saveBlob'

export function downloadCsv(fileName, csv) {
  // The BOM makes Excel read names with accents correctly.
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })
  // The Android app's WebView ignores a link-click download, so the file
  // never reached the phone. saveBlob writes it into the phone's Downloads.
  if (isNativePlatform()) return saveBlob(blob, fileName)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Released a moment later: some browsers start reading the file after the
  // click returns, and an at-once release can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return Promise.resolve()
}
