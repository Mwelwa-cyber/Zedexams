#!/usr/bin/env node
/* global console, process */
/**
 * CLI over backupKeyAccess.js, for deploy-firebase.yml. Always exits 0: the
 * backup Claude key is optional and must never hold back a deploy. It reads no
 * secret value.
 */
import { BACKUP_SECRET, ensureBackupKeyAccess } from './backupKeyAccess.js'

const SAID = {
  'no-secret': `${BACKUP_SECRET} is not saved in Secret Manager, so there is no backup Claude account. Nothing to do.`,
  already: `The functions can already read ${BACKUP_SECRET}.`,
  granted: `The functions can now read ${BACKUP_SECRET}.`,
}

try {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error('no deploy service account in this run')
  const { GoogleAuth } = await import('google-auth-library')
  const token = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getAccessToken()
  console.log(SAID[await ensureBackupKeyAccess({ project: 'examsprepzambia', token })])
} catch (err) {
  console.log(`::warning::Could not check access to ${BACKUP_SECRET}: ${err?.message || err}. If the key is saved, give the functions' runtime account "Secret Manager Secret Accessor" on it by hand (see docs/production-readiness/runbooks/secrets-recovery.md).`)
}
