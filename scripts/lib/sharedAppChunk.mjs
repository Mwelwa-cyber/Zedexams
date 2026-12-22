/**
 * Which modules go into the shared app chunk, and why there is one.
 *
 * Code used by BOTH the entry and lazily loaded pages (auth, Firebase set-up,
 * the theme, common components) used to be emitted into the entry chunk, next
 * to App.jsx. App.jsx names every lazy page by its hashed file name, so any
 * page change renamed the entry, and ~340 other chunks import that shared code
 * from the entry BY NAME, so they were all renamed too. The service worker
 * downloads every renamed file, one at a time: a one-page change made every
 * returning visitor download about 1.9 MB (gzipped) again, on whatever
 * connection they had (measured on production deploys, 22 Dec 2026).
 *
 * In a chunk of its own, the shared code keeps its name until it changes
 * itself, so a page change renames that page and the entry and little else.
 * `npm run check:bundle-edges` fails if a lazy chunk imports the entry again.
 *
 * Pure: it only needs Rollup's `getModuleInfo`, so it is tested with no build
 * (npm run test:shared-app-chunk).
 */

export const SHARED_APP_CHUNK = 'app-shared'

/** Everything `roots` reach through static imports, the roots included. */
function staticClosure(roots, getModuleInfo) {
  const reached = new Set()
  const queue = [...roots]
  while (queue.length) {
    const id = queue.pop()
    if (reached.has(id)) continue
    reached.add(id)
    queue.push(...(getModuleInfo(id)?.importedIds || []))
  }
  return reached
}

/**
 * The modules that are part of the first load AND of at least one lazily
 * loaded page: exactly the ones a lazy chunk would otherwise import from the
 * entry chunk.
 *
 * @param {string} entryId
 * @param {(id: string) => ({importedIds?: readonly string[], dynamicallyImportedIds?: readonly string[]}|null)} getModuleInfo
 * @returns {Set<string>}
 */
export function sharedAppModules(entryId, getModuleInfo) {
  const seen = new Set()
  const lazyRoots = new Set()
  const queue = [entryId]
  while (queue.length) {
    const id = queue.pop()
    if (seen.has(id)) continue
    seen.add(id)
    const info = getModuleInfo(id)
    if (!info) continue
    queue.push(...(info.importedIds || []))
    for (const lazy of info.dynamicallyImportedIds || []) {
      lazyRoots.add(lazy)
      queue.push(lazy)
    }
  }
  const eager = staticClosure([entryId], getModuleInfo)
  const lazy = staticClosure(lazyRoots, getModuleInfo)
  return new Set([...eager].filter((id) => lazy.has(id)))
}

/**
 * The @heroicons files the first load itself draws.
 *
 * Icons need their own rule. They are imported through one index file that
 * lists all ~300 of them, so by static imports alone every icon looks shared,
 * and sending them all to the shared chunk would put every icon the app uses
 * into the first download (vite.config.js stopped doing that in 2026-12). Only
 * the icons named in the first load's own imports are; the rest stay with the
 * pages that draw them.
 *
 * @param {string} entryId
 * @param {(id: string) => ({importedIds?: readonly string[], code?: string|null}|null)} getModuleInfo
 * @returns {Set<string>} `solid/ArrowPathIcon`-style keys, see heroiconKey()
 */
export function firstLoadIcons(entryId, getModuleInfo) {
  const icons = new Set()
  for (const id of staticClosure([entryId], getModuleInfo)) {
    if (id.includes('node_modules')) continue
    const code = getModuleInfo(id)?.code || ''
    for (const [, names, style] of code.matchAll(HEROICON_IMPORT)) {
      for (const name of names.split(',')) {
        const icon = name.trim().split(/\s+as\s+/)[0]
        if (icon) icons.add(`${style}/${icon}`)
      }
    }
  }
  return icons
}

const HEROICON_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["']@heroicons\/react\/\d+\/(solid|outline)["']/g

/** `…/@heroicons/react/24/solid/esm/ArrowPathIcon.js` → `solid/ArrowPathIcon`, else null. */
export function heroiconKey(id) {
  const match = /@heroicons\/react\/\d+\/(solid|outline)\/(?:esm\/)?(\w+Icon)\.js$/.exec(id)
  return match ? `${match[1]}/${match[2]}` : null
}
