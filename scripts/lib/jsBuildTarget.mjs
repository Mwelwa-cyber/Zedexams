/**
 * The browsers the production JavaScript must PARSE on: `build.target` in
 * vite.config.js. The CSS has its own list (cssBuildTarget.mjs) for the same
 * phones, and the two are the same on purpose.
 *
 * Why it has to be set (2026-12): with no target, Vite 8 aims the JavaScript at
 * Chrome 111. PDF.js then ships `static {` blocks, which a WebView below 94
 * cannot parse, so every PDF paper failed with "Unexpected token '{'"; React,
 * the router and Firestore ship `??=`, so below 85 the app never started. The
 * CSS had been held at Chrome 80 for those phones while the script beside it
 * could not run on them.
 *
 * Syntax only: this adds no missing browser APIs.
 */
import { CSS_BUILD_TARGET } from './cssBuildTarget.mjs'

export const JS_BUILD_TARGET = CSS_BUILD_TARGET
