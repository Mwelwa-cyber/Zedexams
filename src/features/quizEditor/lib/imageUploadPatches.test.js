import assert from 'node:assert/strict'
import {
  UPLOAD_STEPS,
  uploadStartPatch,
  uploadStepPatch,
  uploadSuccessPatch,
  uploadFailurePatch,
  showsCurrentImageWhileUploading,
} from './imageUploadPatches.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const question = { text: 'Q', imageUrl: 'https://x/old.png', imageAssetId: 'asset-1', imagePosition: 'below' }

test('starting an upload keeps the current picture', () => {
  const next = { ...question, ...uploadStartPatch() }
  assert.equal(next.imageUrl, 'https://x/old.png')
  assert.equal(next.imageAssetId, 'asset-1')
  assert.equal(next.imageUploading, true)
  assert.equal(next.imageUploadStep, UPLOAD_STEPS.COMPRESSING)
})

test('the start patch names no image field at all', () => {
  assert.deepEqual(Object.keys(uploadStartPatch()).sort(), ['imageUploadStep', 'imageUploading'])
})

test('the step patch only moves the step', () => {
  assert.deepEqual(uploadStepPatch(), { imageUploadStep: 'uploading' })
})

test('success swaps the picture and clears the flags', () => {
  const mid = { ...question, ...uploadStartPatch() }
  const next = { ...mid, ...uploadSuccessPatch('https://x/new.png', { isQuestion: true }) }
  assert.equal(next.imageUrl, 'https://x/new.png')
  assert.equal(next.imageAssetId, '')
  assert.equal(next.imageUploading, false)
  assert.equal(next.imageUploadStep, '')
  assert.equal(next.imagePosition, 'below')
})

test('a passage success patch does not invent imageAssetId', () => {
  assert.equal('imageAssetId' in uploadSuccessPatch('https://x/new.png'), false)
})

test('success with no usable URL is refused', () => {
  assert.equal(uploadSuccessPatch(''), null)
  assert.equal(uploadSuccessPatch('   '), null)
  assert.equal(uploadSuccessPatch(null), null)
  assert.equal(uploadSuccessPatch(undefined, { isQuestion: true }), null)
})

test('failure leaves the old picture and its asset id in place', () => {
  const mid = { ...question, ...uploadStartPatch(), ...uploadStepPatch() }
  const next = { ...mid, ...uploadFailurePatch() }
  assert.equal(next.imageUrl, 'https://x/old.png')
  assert.equal(next.imageAssetId, 'asset-1')
  assert.equal(next.imageUploading, false)
  assert.equal(next.imageUploadStep, '')
})

test('failure on a holder with no picture leaves it with none', () => {
  const next = { text: 'Q', imageUrl: '', ...uploadStartPatch(), ...uploadFailurePatch() }
  assert.equal(next.imageUrl, '')
})

test('the old picture shows only while uploading over an existing one', () => {
  assert.equal(showsCurrentImageWhileUploading({ imageUploading: true, imageUrl: 'u' }), true)
  assert.equal(showsCurrentImageWhileUploading({ imageUploading: true, imageUrl: '' }), false)
  assert.equal(showsCurrentImageWhileUploading({ imageUploading: false, imageUrl: 'u' }), false)
  assert.equal(showsCurrentImageWhileUploading(null), false)
})

console.log(`\nimageUploadPatches: ${passed} passed`)
