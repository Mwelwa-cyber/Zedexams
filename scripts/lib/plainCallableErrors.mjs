import { resolve } from 'node:path'

const WRAPPER = resolve(import.meta.dirname, '../../src/firebase/functionsPlain.js')

/**
 * Sends the app's `firebase/functions` imports to src/firebase/functionsPlain.js,
 * which takes the HTTP number off a callable's error message. Only the wrapper
 * itself gets the real SDK.
 */
export function plainCallableErrors() {
  return {
    name: 'plain-callable-errors',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source !== 'firebase/functions') return null
      const from = String(importer || '').split('?')[0]
      if (from === WRAPPER || !from.includes('/src/') || from.includes('/node_modules/')) return null
      return WRAPPER
    },
  }
}
