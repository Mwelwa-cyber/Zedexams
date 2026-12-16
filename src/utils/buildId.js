/**
 * Which BUILD of the app shell is running — the short commit sha that
 * deploy-hosting.yml stamps into index.html (utils/buildStamp), or 'dev' anywhere no deploy stamped one (local dev,
 * tests, the smoke build).
 *
 * Why telemetry needs this: flag changes travel over the live Firestore
 * settings subscription (~1s to every client, shell age irrelevant), but CODE
 * travels in the bundle, and an already-open tab keeps its old shell until
 * the service worker turns over. During a rollout hold the fleet is therefore
 * a MIX of shells all obeying the same flag — and an event stream that cannot
 * say which shell produced each row makes that mix look like nondeterminism.
 * Stamping the build makes it legible instead.
 */
import { shortBuildId } from './releaseName'
// The sha is read from index.html, not inlined into the bundle: a per-deploy
// value inside a chunk renamed ~320 precached files on every deploy. See
// utils/buildStamp.
import { readBuildSha } from './buildStamp'

export const BUILD_ID = shortBuildId(readBuildSha())
