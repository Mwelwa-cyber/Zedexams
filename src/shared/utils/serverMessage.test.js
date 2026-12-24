import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plainCallableErrors } from '../../../scripts/lib/plainCallableErrors.mjs'
import { serverMessage, withoutStatus } from './serverMessage.js'

assert.equal(serverMessage({ message: 'That code has been used. [400]' }), 'That code has been used.')
assert.equal(serverMessage(new Error('Pick a file first.')), 'Pick a file first.')
// Only the SDK's own number at the end goes; brackets a person wrote stay.
assert.equal(serverMessage({ message: 'Question [12] has no answer.' }), 'Question [12] has no answer.')
for (const bare of ['internal [500]', 'internal', 'INTERNAL [500]', 'deadline-exceeded [504]', 'Backend error status: PERMISSION_DENIED [403]', '', undefined]) {
  assert.equal(serverMessage({ message: bare }), '', `"${bare}" is not a sentence`)
}
assert.equal(serverMessage(null), '')
assert.equal(withoutStatus('Reply sent [200]'), 'Reply sent')
// The build sends the app's SDK import through the wrapper, and the wrapper's own
// import to the real SDK (or it would import itself).
const { resolveId } = plainCallableErrors()
const wrapper = resolveId('firebase/functions', '/repo/src/utils/lenco.js')
assert.match(wrapper, /src\/firebase\/functionsPlain\.js$/)
assert.equal(resolveId('firebase/functions', wrapper), null)
assert.equal(resolveId('firebase/functions', '/repo/node_modules/x/src/a.js'), null)
assert.equal(resolveId('firebase/auth', '/repo/src/utils/lenco.js'), null)
// Windows paths: `normalizePath` turns them round only when run on Windows.
assert.match(readFileSync('scripts/lib/plainCallableErrors.mjs', 'utf8'), /WRAPPER = normalizePath\([\s\S]*from = normalizePath\(/)
assert.match(readFileSync('vite.config.js', 'utf8'), /plugins: \[[^\]]*plainCallableErrors\(\)/)

console.log('serverMessage: all checks passed')
