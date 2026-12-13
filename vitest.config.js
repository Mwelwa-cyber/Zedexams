import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Vitest config — the frontend (jsdom) test runner.
 *
 * This is deliberately SEPARATE from the historical `node script.test.js`
 * suite. The repo has ~125 plain-`node` assertion scripts named `*.test.js`
 * / `test-*.mjs` (run via the `test:*` npm scripts and `test:all`). Those
 * stay exactly as they are. Vitest only ever picks up files named
 * `*.spec.{js,jsx}` (see `include` below), so the two worlds never collide:
 *
 *   • `*.test.js`  → existing node scripts, run by `npm run test:all`
 *   • `*.spec.jsx` → component/hook/behaviour tests, run by `npm run test:unit`
 *
 * Why add this at all: 560 files in src/ had zero rendered/behavioural
 * coverage and there was no way to MEASURE the gap. Vitest + v8 coverage
 * gives `npm run test:coverage`, which is the point — surface where the
 * frontend is untested so it can be backfilled deliberately.
 */
export default defineConfig({
  // Use the React plugin only — intentionally NOT the full vite.config.js,
  // whose VitePWA + manualChunks build plumbing has no place in unit tests.
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    css: false,
    // Vitest's 5 s default is too tight for the heavy jsdom specs on a slow or
    // loaded machine (a 4-core Windows laptop running the whole suite): in one
    // full run six specs that all pass alone timed out, and a different six
    // the run before. 15 s absorbs that without hiding a real hang, which
    // would still fail, just later. A spec that needs a strict budget keeps
    // its own explicit one (see teacherRoutes.spec.jsx).
    testTimeout: 15_000,
    // Only `.spec.` files are Vitest tests. This is what keeps the existing
    // `.test.js` node scripts out of the runner.
    include: ['src/**/*.spec.{js,jsx}'],
    exclude: ['node_modules/**', 'dist/**', 'android/**', 'functions/**'],
    coverage: {
      provider: 'v8',
      // text-summary for the CLI, html for drilling in, json-summary so a
      // future CI gate can read totals without re-running.
      reporter: ['text-summary', 'html', 'json-summary'],
      reportsDirectory: './coverage',
      // Coverage is scoped to the FRONTEND only. functions/ has its own
      // node-script suite (counting it here would falsely report 0%).
      // `all: true` instruments every src file — including untested ones —
      // so the report shows the real gap, not just what the seed tests hit.
      all: true,
      include: ['src/**/*.{js,jsx}'],
      exclude: [
        'src/**/*.spec.{js,jsx}',
        'src/**/*.test.{js,jsx}',
        'src/test/**',
        'src/main.jsx',
        'src/**/*.d.ts',
      ],
      // Ratchet gate. Thresholds sit just beneath the current measured
      // totals (run `npm run test:coverage` to see them) so coverage can
      // only ever go UP: any change that drops below these fails CI. When
      // you add tests and the totals rise, bump these numbers to lock the
      // gain in. Numbers are low because `all: true` instruments every src
      // file, including the hundreds still untested — that's the gap this
      // exists to close, one ratchet at a time.
      //
      // Recalibrated 2026-07-28 against the measured totals (30.49 lines /
      // 28.68 statements / 26.67 functions / 24.82 branches from the 307-file
      // spec suite). The previous values (3.5/3.4/2.6/2.7) dated from this
      // config's introduction and were never bumped as the suite grew, so the
      // required CI check would have passed with ~90% of the specs deleted —
      // a ratchet that gates nothing. Bump these again whenever coverage
      // rises; never lower them to make a red build green.
      thresholds: {
        lines: 30,
        statements: 28,
        functions: 26,
        branches: 24.5,
      },
    },
  },
})
