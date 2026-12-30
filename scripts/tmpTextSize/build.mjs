// Temporary: the real site build, with the server-facing modules swapped for stand-ins.
import { build, loadConfigFromFile } from 'vite'
import { resolve } from 'node:path'
import { MODULES, FILES } from './stubs.js'
const root = process.cwd()
const { config } = await loadConfigFromFile({ command: 'build', mode: 'smoke' }, resolve(root, 'vite.config.js'))
const fakes = {
  name: 'tmp-fakes', enforce: 'pre',
  resolveId(id) {
    if (id === 'firebase/firestore') return resolve(root, 'scripts/tmpTextSize/fakeFirestore.js')
    if (id in MODULES) return `\0tmp:${id}`
    if (id.startsWith('/src/')) return resolve(root, id.slice(1))
    return null
  },
  load(id) {
    if (id.startsWith('\0tmp:')) return MODULES[id.slice(5)]
    for (const [f, code] of Object.entries(FILES)) if (id.split('?')[0].replace(/\\/g, '/') === root + f) return code
    return null
  },
}
const plugins = (await Promise.all(config.plugins.flat(5))).flat(5).filter((p) => p && !/pwa|budget/i.test(p.name || ''))
await build({ ...config, configFile: false, mode: 'smoke', logLevel: 'warn', plugins: [fakes, ...plugins] })
console.log('built')
