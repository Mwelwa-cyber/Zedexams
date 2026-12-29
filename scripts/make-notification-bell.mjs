/**
 * Makes the ZedExams notification sound, a soft bell:
 *   android/app/src/main/res/raw/zx_bell.ogg
 *
 * It is made here from five plain tones, so no recording or bought sound sits
 * in this repository. The quiet second at the end is the pause between rings
 * when a study reminder repeats.
 *
 *   node scripts/make-notification-bell.mjs      (needs ffmpeg)
 *
 * A phone never changes the sound of a notification channel it already has, so
 * a new bell also needs new channel ids (NotificationBell.java).
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'android/app/src/main/res/raw/zx_bell.ogg')
const RATE = 44100
const RING = 1.5 // seconds of bell
const QUIET = 0.9 // seconds of pause after it
const PEAK = 0.6

// [Hz, seconds to die away, loudness]
const TONES = [
  [1340, 2.2, 0.3], [4040, 1.5, 0.14], [3974, 1.1, 0.1], [4071, 0.3, 0.12], [6700, 0.09, 0.05],
]

const samples = new Float32Array(Math.round((RING + QUIET) * RATE))
for (let i = 0; i < RING * RATE; i += 1) {
  const t = i / RATE
  let v = 0
  for (const [hz, dies, loud] of TONES) {
    if (t > dies) continue
    const level = t < 0.01 ? (loud * t) / 0.01 : loud * (0.001 / loud) ** ((t - 0.01) / (dies - 0.01))
    v += Math.sin(2 * Math.PI * hz * t) * level
  }
  const left = RING - t
  samples[i] = v * (left < 0.6 ? Math.sin((Math.PI / 2) * (left / 0.6)) ** 2 : 1)
}
const top = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const wave = samples.map((v) => (v / top) * PEAK)

const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-',
  '-c:a', 'libvorbis', '-q:a', '3', '-map_metadata', '-1', OUT], { input: Buffer.from(wave.buffer) })
if (made.error || made.status !== 0) {
  console.error(String(made.error || made.stderr))
  process.exit(1)
}
console.log(`Made ${OUT}`)
