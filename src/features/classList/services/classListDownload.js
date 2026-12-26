/**
 * Save a CSV (the class list, or the import template) on every kind of device.
 */

import { saveTextHere } from '../../../utils/saveBlob'

// The mark at the start makes Excel read names with accents correctly.
export const downloadCsv = (fileName, csv) => saveTextHere(`\ufeff${csv}`, fileName)
