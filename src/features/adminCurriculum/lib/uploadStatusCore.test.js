/** test:curriculum-upload-status — a re-upload never shows the old file's result. */
import assert from 'node:assert/strict'
import { mergeUploadStatus, stampForFile } from './uploadStatusCore.js'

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
assert.equal(mergeUploadStatus(sent, { filename: 'maths.xlsx', status: 'error', updatedAt: at(3000) }).error, 'Parser failed.')

// A first upload has no earlier document.
assert.equal(mergeUploadStatus({ ...sent, priorStamp: null }, oldParsed).status, 'parsed')

// An upload that failed to send is not rescued by an older result.
assert.equal(mergeUploadStatus({ ...upload, status: 'error', error: 'offline' }, oldParsed).status, 'error')

console.log('curriculum upload status — all passed')
