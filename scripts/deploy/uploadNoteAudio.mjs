#!/usr/bin/env node
/**
 * Uploads the committed Listen recordings (public/notes/audio/) to the
 * LOCKED Storage folder note-audio/, where the app downloads them with the
 * learner's own sign-in (storage.rules: active plan, trial or staff).
 *
 * Runs in deploy-firebase.yml after the Storage rules deploy, as the deploy's
 * own service account (GOOGLE_APPLICATION_CREDENTIALS). Only files Storage
 * does not already hold byte-for-byte are sent. It never deletes.
 *
 * Exit 0: uploaded or nothing to do. Exit 1: an upload failed. Exit 2: could
 * not run (no service account; the legacy FIREBASE_TOKEN path cannot write to
 * Storage) — the workflow reports that as a warning.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { NOTE_AUDIO_FOLDER, contentTypeFor, isNoteAudioFile, planNoteAudioUploads } from './noteAudioUpload.js'

const DIR = fileURLToPath(new URL('../../public/notes/audio/', import.meta.url))
const BUCKET = process.env.NOTE_AUDIO_BUCKET || 'examsprepzambia.firebasestorage.app'

function localFiles() {
  return readdirSync(DIR)
    .filter((name) => isNoteAudioFile(name))
    .map((name) => {
      const buf = readFileSync(join(DIR, name))
      return { name, size: statSync(join(DIR, name)).size, md5: createHash('md5').update(buf).digest('base64') }
    })
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log('::warning::GOOGLE_APPLICATION_CREDENTIALS is unset, so the Listen recordings were not uploaded to note-audio/.')
    return 2
  }
  const { initializeApp, applicationDefault } = await import('firebase-admin/app')
  const { getStorage } = await import('firebase-admin/storage')
  const app = initializeApp({ credential: applicationDefault(), storageBucket: BUCKET }, 'note-audio-upload')
  const bucket = getStorage(app).bucket()

  const local = localFiles()
  const remote = new Map()
  for (const f of local) {
    try {
      const [meta] = await bucket.file(`${NOTE_AUDIO_FOLDER}/${f.name}`).getMetadata()
      remote.set(f.name, { size: Number(meta.size), md5: meta.md5Hash })
    } catch (err) {
      if (err?.code !== 404) {
        console.log(`::warning::Could not read note-audio/${f.name} (${err?.code || 'error'}); uploading it.`)
      }
      remote.set(f.name, null)
    }
  }

  const plan = planNoteAudioUploads(local, remote)
  console.log(`Listen recordings: ${plan.same.length} already in note-audio/, ${plan.upload.length} to upload.`)
  let failed = 0
  for (const name of plan.upload) {
    try {
      await bucket.upload(join(DIR, name), {
        destination: `${NOTE_AUDIO_FOLDER}/${name}`,
        resumable: false,
        metadata: { contentType: contentTypeFor(name), cacheControl: 'private, max-age=31536000' },
      })
      console.log(`  uploaded note-audio/${name}`)
    } catch (err) {
      failed++
      console.log(`::error::Upload of note-audio/${name} failed (${err?.code || 'error'}).`)
    }
  }
  return failed ? 1 : 0
}

main().then(
  (code) => { process.exitCode = code },
  (err) => { console.log(`::warning::Listen recordings upload could not run: ${err?.message || err}`); process.exitCode = 2 },
)
