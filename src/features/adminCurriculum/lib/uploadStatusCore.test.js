/** test:curriculum-upload-status — a re-upload never shows the old file's result. */
import assert from 'node:assert/strict'
import {
  compareSyllabi, mergeUploadStatus, stampForFile, syllabusFiles, syllabusName, versionFromName,
} from './uploadStatusCore.js'

const at = (ms) => ({ toMillis: () => ms })
const oldParsed = { filename: 'maths.xlsx', status: 'parsed', topicCount: 12, updatedAt: at(1000) }
const upload = { id: 'u', filename: 'maths.xlsx', status: 'uploading', topicCount: null, error: null, priorStamp: 1000 }

assert.equal(stampForFile([oldParsed], 'maths.xlsx'), 1000)
assert.equal(stampForFile([oldParsed], 'other.xlsx'), null)

// Same name again: neither while sending nor while the server has yet to start.
assert.equal(mergeUploadStatus(upload, oldParsed).status, 'uploading')
const sent = { ...upload, status: 'parsing' }
assert.equal(mergeUploadStatus(sent, oldParsed).status, 'parsing')
assert.equal(mergeUploadStatus(sent, { ...oldParsed, status: 'error', error: 'old' }).error, null)

// The server's own answer to THIS upload.
assert.equal(mergeUploadStatus(sent, { ...oldParsed, status: 'parsing', updatedAt: at(2000) }).status, 'parsing')
const done = mergeUploadStatus(sent, { ...oldParsed, topicCount: 14, updatedAt: at(3000) })
assert.equal(done.status, 'parsed')
assert.equal(done.topicCount, 14)
assert.equal(mergeUploadStatus(sent, { filename: 'maths.xlsx', status: 'error', updatedAt: at(3000) }).error, 'The file could not be read.')

// A first upload has no earlier document.
assert.equal(mergeUploadStatus({ ...sent, priorStamp: null }, oldParsed).status, 'parsed')

// An upload that failed to send is not rescued by an older result.
assert.equal(mergeUploadStatus({ ...upload, status: 'error', error: 'offline' }, oldParsed).status, 'error')

// A file that failed on an EARLIER visit is still on the list, and still counts.
const NOW = 10_000_000
const rows = [
  { id: 'a', filename: 'maths.xlsx', status: 'failed', topicCount: 0, warnings: ['No Syllabus sheet was found.'], updatedAt: at(1000) },
  { id: 'b', filename: 'science.xlsx', status: 'parsed', topicCount: 14, updatedAt: at(1000) },
  { id: 'c', filename: 'plan.xlsx', status: 'parsed', topicCount: 0, pacingEntryCount: 30, updatedAt: at(1000) },
  { id: 'd', filename: 'empty.xlsx', status: 'parsed', topicCount: 0, pacingEntryCount: 0, updatedAt: at(1000) },
  { id: 'e', filename: 'stuck.xlsx', status: 'parsing', updatedAt: at(1000) },
  { id: 'f', filename: 'going.xlsx', status: 'parsing', updatedAt: at(NOW - 1000) },
]
const files = syllabusFiles([], rows, NOW)
const by = (name, list = files) => list.find((f) => f.filename === name)
assert.equal(files.length, 6)
assert.equal(by('maths.xlsx').status, 'error')
assert.equal(by('maths.xlsx').error, 'No Syllabus sheet was found.')
assert.equal(by('science.xlsx').status, 'parsed')
assert.equal(by('plan.xlsx').status, 'parsed', 'a term plan has no topics of its own')
assert.equal(by('empty.xlsx').status, 'error', 'read, but nothing in it')
assert.equal(by('stuck.xlsx').status, 'error', 'a file that stopped part-way must not hold everything up')
assert.equal(by('going.xlsx').status, 'parsing')

// Sent again in this visit: one line for the file, and it is about the new send.
const again = syllabusFiles(
  [{ id: 'u1', filename: 'maths.xlsx', status: 'error', error: 'offline', priorStamp: 1000 },
    { id: 'u2', filename: 'maths.xlsx', status: 'parsing', priorStamp: 1000 }], rows, NOW)
assert.equal(again.filter((f) => f.filename === 'maths.xlsx').length, 1)
assert.equal(by('maths.xlsx', again).status, 'parsing')

// The new syllabus against the one in use.
const present = { topicCount: 152, bySubject: { mathematics: 39, integrated_science: 23, english: 31 } }
const next = { topicCount: 14, bySubject: { integrated_science: 14 } }
assert.deepEqual(compareSyllabi({ present, next, files }), {
  missing: ['english', 'mathematics'], failed: ['maths.xlsx', 'empty.xlsx', 'stuck.xlsx'], smaller: true, complete: false,
})
assert.equal(compareSyllabi({ present, next: present, files: [] }).complete, true)
assert.equal(compareSyllabi({ present, next: present, files }).complete, false, 'a failed file alone makes it not complete')
// Not counted is not "nothing to lose".
assert.equal(compareSyllabi({ present: null, next: present, files: [] }).complete, false)
assert.equal(compareSyllabi({ present: { topicCount: 0, bySubject: {} }, next, files: [] }).smaller, null)

// Names a person can read, and a name typed by a person.
assert.equal(syllabusName('cbc-kb-2026-04-seed'), 'April 2026')
assert.equal(syllabusName('cbc-kb-2026-12-new'), 'December 2026 new')
assert.equal(syllabusName('december-2026-syllabus'), 'December 2026 syllabus')
assert.equal(syllabusName(''), 'Unknown')
assert.equal(versionFromName(' December 2026 syllabus! '), 'december-2026-syllabus')
assert.equal(versionFromName('cbc-kb-2026-12-new'), 'cbc-kb-2026-12-new')

console.log('curriculum upload status — all passed')
