import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ACCESSOR, BACKUP_SECRET, ensureBackupKeyAccess, withAccessor } from './backupKeyAccess.js'

let pass = 0
async function test(name, fn) { await fn(); pass++; console.log(`  ok  ${name}`) }

const ME = 'serviceAccount:123-compute@developer.gserviceaccount.com'
const json = (status, body) => ({ status, ok: status < 300, json: async () => body })
function google({ secret, policy }) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.includes(':getIamPolicy')) return json(200, policy)
    if (url.includes(':setIamPolicy')) return json(200, {})
    return secret ? json(200, { name: `projects/123/secrets/${BACKUP_SECRET}` }) : json(404, {})
  }
  return { calls, fetchImpl }
}
const run = (g) => ensureBackupKeyAccess({ project: 'p', token: 't', fetchImpl: g.fetchImpl })

await test('no secret saved: nothing is changed', async () => {
  const g = google({ secret: false })
  assert.equal(await run(g), 'no-secret')
  assert.equal(g.calls.length, 1)
})

await test('grants read access to the runtime account, keeping the rest and the etag', async () => {
  const owner = { role: 'roles/secretmanager.admin', members: ['user:a@example.com'] }
  const g = google({ secret: true, policy: { etag: 'E', version: 1, bindings: [owner] } })
  assert.equal(await run(g), 'granted')
  const { policy } = JSON.parse(g.calls.at(-1).init.body)
  assert.deepEqual(policy, { etag: 'E', version: 1, bindings: [owner, { role: ACCESSOR, members: [ME] }] })
})

await test('already granted: no write', async () => {
  const g = google({ secret: true, policy: { bindings: [{ role: ACCESSOR, members: [ME] }] } })
  assert.equal(await run(g), 'already')
  assert.ok(!g.calls.some((c) => c.url.includes(':setIamPolicy')))
})

await test('joins an existing reader list, and never a conditional one', () => {
  const next = withAccessor({ bindings: [{ role: ACCESSOR, members: ['user:x'] }] }, ME)
  assert.deepEqual(next.bindings, [{ role: ACCESSOR, members: ['user:x', ME] }])
  const conditional = { role: ACCESSOR, members: [ME], condition: { expression: 'false' } }
  assert.deepEqual(withAccessor({ bindings: [conditional] }, ME).bindings,
    [conditional, { role: ACCESSOR, members: [ME] }])
})

await test('no secret VALUE is ever read, and the workflow step cannot fail a deploy', () => {
  for (const file of ['backupKeyAccess.js', 'grantBackupKeyAccess.mjs']) {
    assert.ok(!/:access\b/.test(readFileSync(new URL(file, import.meta.url), 'utf8')))
  }
  const yml = readFileSync(new URL('../../.github/workflows/deploy-firebase.yml', import.meta.url), 'utf8')
  const step = yml.slice(yml.indexOf('grantBackupKeyAccess.mjs') - 400, yml.indexOf('grantBackupKeyAccess.mjs'))
  assert.match(step, /continue-on-error: true/)
})

console.log(`backupKeyAccess: ${pass} passed`)
