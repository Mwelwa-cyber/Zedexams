/**
 * Hand the operator the credentials CSV.
 *
 * The DOM half of the export; the text half is `lib/demoTrialsCore.js`, which
 * is where the column contract lives and where it is tested.
 *
 * saveTextHere, not saveBlob: on a phone's browser saveBlob uploads the file to
 * keep its name, and a list of passwords must not leave the device.
 */
import { saveTextHere } from '../../../utils/saveBlob'

import { toCredentialsCsv, credentialsFilename } from '../lib/demoTrialsCore'

export function downloadCredentialsCsv(rows) {
  return saveTextHere(toCredentialsCsv(rows), credentialsFilename())
}
