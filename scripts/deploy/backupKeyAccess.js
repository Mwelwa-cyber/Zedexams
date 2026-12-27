/**
 * Lets the deployed functions read the optional backup Claude key
 * (ANTHROPIC_BACKUP_API_KEY, functions/anthropicBackup.js).
 *
 * firebase-tools grants the runtime service account read access to every secret
 * a function BINDS. The backup key is deliberately not bound, because a bound
 * secret with no value fails every deploy, so nothing grants it. This makes the
 * same grant, on that one secret only, once it exists.
 *
 * It adds one member to one role on one secret and touches nothing else in the
 * policy: Google's etag makes a concurrent change fail the write rather than be
 * overwritten.
 */
export const BACKUP_SECRET = 'ANTHROPIC_BACKUP_API_KEY'
export const ACCESSOR = 'roles/secretmanager.secretAccessor'
const API = 'https://secretmanager.googleapis.com/v1'

/** The policy with `member` able to read the secret, or null when it already can. */
export function withAccessor(policy, member) {
  const bindings = Array.isArray(policy?.bindings) ? policy.bindings : []
  const mine = bindings.find((b) => b.role === ACCESSOR && !b.condition)
  if (mine?.members?.includes(member)) return null
  return {
    ...policy,
    bindings: mine
      ? bindings.map((b) => (b === mine ? { ...b, members: [...(b.members || []), member] } : b))
      : [...bindings, { role: ACCESSOR, members: [member] }],
  }
}

/**
 * @returns {Promise<'no-secret'|'already'|'granted'>}
 */
export async function ensureBackupKeyAccess({ project, token, fetchImpl = fetch }) {
  const call = async (path, init = {}) => {
    const res = await fetchImpl(`${API}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`Secret Manager answered ${res.status} to ${path.split(/[?:]/)[1] || 'get'}`)
    return res.json()
  }

  const name = `projects/${project}/secrets/${BACKUP_SECRET}`
  const secret = await call(name)
  if (!secret) return 'no-secret'

  // Google returns the name with the project NUMBER in it, which is what the
  // functions' default runtime account is called after.
  const number = /^projects\/(\d+)\//.exec(secret.name || '')?.[1]
  if (!number) throw new Error('Secret Manager gave no project number')
  const member = `serviceAccount:${number}-compute@developer.gserviceaccount.com`

  const policy = await call(`${name}:getIamPolicy?options.requestedPolicyVersion=3`)
  const next = withAccessor(policy || {}, member)
  if (!next) return 'already'
  await call(`${name}:setIamPolicy`, { method: 'POST', body: JSON.stringify({ policy: next }) })
  return 'granted'
}
