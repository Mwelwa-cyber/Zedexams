/**
 * Which Cloud Functions does a push actually change?
 *
 * `deploy-firebase.yml` used to run `firebase deploy --only functions` on
 * every push that touched `functions/`. firebase-tools hashes the WHOLE source
 * directory, so one edited file made every one of the ~230 functions a "changed"
 * function and each push sent ~230 Cloud Run updates. That exhausts Cloud Run's
 * "Write requests per minute per region" quota on every run: the CLI retries
 * its way through, but the deploy is slow and the log fills with quota errors.
 *
 * This module answers the narrower question from source. For each export of
 * `functions/index.js` it builds a FINGERPRINT:
 *
 *   1. the text of the export's own statement in index.js, plus every
 *      top-level declaration of index.js it reaches by name (helpers, option
 *      objects, `require` bindings), plus every top-level statement that is
 *      neither a declaration nor an export (setGlobalOptions, initializeApp —
 *      those run for every function);
 *   2. the content of every file under functions/ reachable from those
 *      statements through `require("./x")` / `import("./x")` / ESM imports,
 *      followed transitively.
 *
 * A function is affected when its fingerprint differs between the last commit
 * that deployed and this one.
 *
 * ## Every approximation errs towards deploying MORE
 *
 * A function deployed needlessly costs a minute. A function NOT deployed when
 * its code changed is production running stale code behind a green check. So:
 *
 *   - Name reachability in index.js ignores scope: a local variable that
 *     happens to share a top-level name pulls that declaration in.
 *   - The file graph is per FILE, not per export of a file: requiring one
 *     helper from a module depends on the whole module and all it requires.
 *   - A `require` inside a handler body (lazy) counts the same as a top-level
 *     one.
 *   - A top-level declaration of index.js that nothing names is treated as
 *     part of every function, because it still executes at load.
 *
 * One thing it does NOT see: a top-level declaration in index.js that is named
 * by some exports only, yet changes global state other functions rely on. It
 * is attributed to the exports that name it. Use the manual full deploy for a
 * change like that.
 *
 * And anything this module cannot PROVE is a full deploy, decided in
 * `decideFunctionsTarget`: a `require` whose argument is not a string literal,
 * an export shape it does not recognise, a relative import it cannot resolve,
 * a changed file no function's graph reaches that is not a known test-only
 * file (it may be read with `fs`), a dependency or config change, a removed export, or simply too many
 * affected functions to be worth naming.
 *
 * Pure apart from reading files under the directory it is handed, so it runs
 * against a checked-out tree and an extracted base tree alike.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

/**
 * Above this many affected functions the push changed shared code, and naming
 * them one by one buys nothing over a full deploy — which also reconciles
 * anything a narrowed deploy would not (see FULL_DEPLOY_FILES).
 *
 * It was 60 until 2026-12-27. Two changes that day affected 64, so both sent
 * all 254: 8 and 9.5 minutes, where 59 named ones had taken 3 (24 Dec). Past
 * 100 the time saved shrinks and the names stop saying much in a log.
 */
export const MAX_NAMED_FUNCTIONS = 100

/**
 * Files whose change means every function may behave differently, whatever
 * the import graph says. Matched against repo-relative POSIX paths.
 */
export const FULL_DEPLOY_FILES = [
  /^functions\/package\.json$/,
  /^functions\/package-lock\.json$/,
  /^functions\/\.env(\..*)?$/,
  /^functions\/\.npmrc$/,
  /^firebase\.json$/,
  /^\.firebaserc$/,
  /^\.github\/workflows\/deploy-firebase\.yml$/,
  // The detector itself: a fix to it must not be trusted to judge its own
  // first run.
  /^scripts\/deploy\//,
]

/**
 * Changed files under functions/ that can never reach a running function:
 * tests and prose. Everything else under functions/ must be in some
 * function's graph, or the deploy is a full one.
 */
const NON_RUNTIME = [/\.test\.(js|mjs|cjs)$/, /\.spec\.(js|mjs|cjs)$/, /\.md$/]

/**
 * Files under functions/ that ship in the upload but that no function loads:
 * they are imported only by tests, by repo tooling under scripts/, or by the
 * frontend. Paths are relative to functions/.
 *
 * Without this list a change to one of them is "a runtime file nobody's graph
 * reaches" and forces a full deploy of every function — which is what two of
 * the last twelve function pushes did, for `aiProviderCallInventory.js` alone.
 *
 * Being listed is NOT what makes a file safe to skip. A listed file that some
 * function does import is in that function's graph, and the graph is checked
 * first, so it still deploys. affectedFunctions.test.js also fails if a listed
 * file is reachable or no longer exists, so the list cannot go stale quietly.
 *
 * Only code belongs here. A data file (functions/data/**) can be read with
 * `fs`, which the import graph cannot see, so it keeps forcing a full deploy.
 */
export const TEST_ONLY_FILES = [
  // Inventories and helpers read only by their own *.test.js.
  'aiEndpointDiscovery.js',
  'aiProviderCallInventory.js',
  'aiValidation/responseParser.js',
  'documentEngine/structuredDocumentCore.js',
  'logger.js',
  'paginationCore.js',
  // functionRegions.js/.json were here until 2027-01-01: index.js now reads
  // regionFor() for apiTeacherBooksAfrica, so a change to them is a function change.
  'lessonPlanLibrary/contentHash.js',
  'lessonPlanLibrary/resolveLessonPlanArtifact.js',
  // Shared rules only the frontend (src/) and tests import.
  'shared/assessment/comprehensionGroupingCore.js',
  'shared/assessment/questionNumberingCore.js',
  // Superseded prompt versions; the live one is imported and so is reachable.
  'teacherTools/assessmentPrompt.js',
  'teacherTools/assessmentPromptV2.js',
  'teacherTools/assessmentPromptV3.js',
  'teacherTools/assessmentPromptV5.js',
  'teacherTools/assessmentPromptV6.js',
  'teacherTools/assessmentPromptV7.js',
  'teacherTools/assessmentPromptV8.js',
  'teacherTools/assessmentPromptV9.js',
]

/** Whole directories of the same kind: test fixtures and operator CLIs. */
export const TEST_ONLY_DIRECTORIES = ['testFixtures/', 'scripts/']

const isTestOnly = (rel) =>
  TEST_ONLY_FILES.includes(rel) || TEST_ONLY_DIRECTORIES.some((dir) => rel.startsWith(dir))

const RESOLVE_SUFFIXES = ['', '.js', '.json', '.mjs', '.cjs', '/index.js']

const toPosix = (p) => p.split(path.sep).join('/')

function loadAcorn() {
  return require('acorn')
}

function parse(source, file) {
  const acorn = loadAcorn()
  const base = { ecmaVersion: 'latest', allowHashBang: true, allowReturnOutsideFunction: true }
  try {
    return acorn.parse(source, { ...base, sourceType: 'script' })
  } catch (scriptError) {
    try {
      return acorn.parse(source, { ...base, sourceType: 'module' })
    } catch {
      throw new Error(`cannot parse ${file}: ${scriptError.message}`)
    }
  }
}

/** Depth-first walk over every AST node under `node`. */
function walk(node, visit, parent = null, key = null) {
  if (!node || typeof node.type !== 'string') return
  visit(node, parent, key)
  for (const childKey of Object.keys(node)) {
    if (childKey === 'type' || childKey === 'start' || childKey === 'end') continue
    const child = node[childKey]
    if (Array.isArray(child)) {
      for (const item of child) walk(item, visit, node, childKey)
    } else if (child && typeof child.type === 'string') {
      walk(child, visit, node, childKey)
    }
  }
}

const isStringLiteral = (node) => node && node.type === 'Literal' && typeof node.value === 'string'

/**
 * Every module specifier and every identifier name used under `node`.
 * Throws on a `require`/`import()` whose target is not a string literal: its
 * dependency cannot be known from source.
 */
function scan(node, file) {
  const specifiers = new Set()
  const names = new Set()
  walk(node, (n, parent, key) => {
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require') {
      const arg = n.arguments[0]
      if (!isStringLiteral(arg)) throw new Error(`${file}: require() with a non-literal argument`)
      specifiers.add(arg.value)
    } else if (n.type === 'ImportExpression') {
      if (!isStringLiteral(n.source)) throw new Error(`${file}: import() with a non-literal argument`)
      specifiers.add(n.source.value)
    } else if (
      (n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') &&
      n.source
    ) {
      specifiers.add(n.source.value)
    } else if (n.type === 'Identifier') {
      // `a.b` and `{b: 1}` name a property, not a binding.
      const isPropertyName =
        parent &&
        ((parent.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
          (parent.type === 'Property' && key === 'key' && !parent.computed && !parent.shorthand))
      if (!isPropertyName) names.add(n.name)
    }
  })
  return { specifiers, names }
}

/** The names a declaration pattern binds (`const {a, b: [c]} = …`). */
function boundNames(pattern, out = []) {
  if (!pattern) return out
  if (pattern.type === 'Identifier') out.push(pattern.name)
  else if (pattern.type === 'ObjectPattern') {
    for (const prop of pattern.properties) boundNames(prop.type === 'RestElement' ? prop.argument : prop.value, out)
  } else if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) boundNames(element, out)
  } else if (pattern.type === 'AssignmentPattern') boundNames(pattern.left, out)
  else if (pattern.type === 'RestElement') boundNames(pattern.argument, out)
  return out
}

/** `exports.X = …` / `module.exports.X = …` → "X", else null. */
function exportNameOf(statement) {
  if (statement.type !== 'ExpressionStatement') return null
  const expr = statement.expression
  if (expr.type !== 'AssignmentExpression' || expr.operator !== '=') return null
  const left = expr.left
  if (left.type !== 'MemberExpression' || left.computed || left.property.type !== 'Identifier') return null
  const object = left.object
  const isExports = object.type === 'Identifier' && object.name === 'exports'
  const isModuleExports =
    object.type === 'MemberExpression' &&
    !object.computed &&
    object.object.type === 'Identifier' &&
    object.object.name === 'module' &&
    object.property.name === 'exports'
  return isExports || isModuleExports ? left.property.name : null
}

/** Does this statement touch `exports` / `module.exports` in any other way? */
function mentionsExports(statement) {
  let found = false
  walk(statement, (n, parent, key) => {
    if (n.type !== 'Identifier') return
    const isPropertyName = parent && parent.type === 'MemberExpression' && key === 'property' && !parent.computed
    if (isPropertyName) return
    if (n.name === 'exports') found = true
    if (n.name === 'module' && parent && parent.type === 'MemberExpression' && parent.property.name === 'exports') {
      found = true
    }
  })
  return found
}

/**
 * Split index.js into exports, named declarations, and "ambient" statements
 * that run for every function.
 */
function readEntry(source, file) {
  const ast = parse(source, file)
  const exportsByName = new Map()
  const declarations = new Map()
  const ambient = []

  for (const statement of ast.body) {
    const record = { text: source.slice(statement.start, statement.end), ...scan(statement, file) }
    const exportName = exportNameOf(statement)

    if (exportName) {
      if (exportsByName.has(exportName)) throw new Error(`${file}: exports.${exportName} is assigned twice`)
      exportsByName.set(exportName, record)
    } else if (statement.type === 'VariableDeclaration') {
      for (const declarator of statement.declarations) {
        for (const name of boundNames(declarator.id)) declarations.set(name, record)
      }
    } else if (statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') {
      declarations.set(statement.id.name, record)
    } else {
      // Anything else executes at load time for every function. If it writes
      // to `exports` in a shape we did not recognise above, we cannot say
      // which functions it defines.
      if (mentionsExports(statement)) {
        throw new Error(`${file}: an export is defined in a shape this detector does not understand`)
      }
      ambient.push(record)
    }
  }

  // A declaration that mentions `exports` could be defining functions too.
  for (const record of new Set(declarations.values())) {
    if (record.names.has('exports')) {
      throw new Error(`${file}: a top-level declaration references \`exports\``)
    }
  }
  return { exportsByName, declarations, ambient }
}

function resolveRelative(fromFile, specifier, functionsDir) {
  const target = path.resolve(path.dirname(fromFile), specifier)
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = target + suffix
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  throw new Error(`${toPosix(path.relative(functionsDir, fromFile))}: cannot resolve "${specifier}"`)
}

/**
 * Fingerprint every export of `<functionsDir>/index.js`.
 *
 * @param {string} functionsDir absolute path of a `functions/` directory
 * @returns {Map<string, {hash: string, files: Set<string>}>} per export name;
 *   `files` are POSIX paths relative to `functionsDir`.
 */
export function fingerprintFunctions(functionsDir) {
  const entryFile = path.join(functionsDir, 'index.js')
  const entry = readEntry(readFileSync(entryFile, 'utf8'), 'index.js')

  /** absolute file → { hash, deps: absolute files } */
  const fileInfo = new Map()
  function infoFor(file) {
    const known = fileInfo.get(file)
    if (known) return known
    const rel = toPosix(path.relative(functionsDir, file))
    if (rel.startsWith('..')) throw new Error(`${rel}: a function imports a file outside functions/`)
    const buffer = readFileSync(file)
    const info = { rel, hash: createHash('sha256').update(buffer).digest('hex'), deps: [] }
    fileInfo.set(file, info)
    if (!file.endsWith('.json')) {
      const { specifiers } = scan(parse(buffer.toString('utf8'), rel), rel)
      for (const specifier of specifiers) {
        // Bare specifiers are node_modules or node: builtins. A dependency
        // change is caught by package-lock.json (FULL_DEPLOY_FILES).
        if (specifier.startsWith('.')) info.deps.push(resolveRelative(file, specifier, functionsDir))
      }
    }
    return info
  }

  /** Every statement of index.js reachable by name from `roots`. */
  function reach(roots) {
    const records = new Set(roots)
    const queue = [...records]
    while (queue.length) {
      const record = queue.pop()
      for (const identifier of record.names) {
        const declaration = entry.declarations.get(identifier)
        if (declaration && !records.has(declaration)) {
          records.add(declaration)
          queue.push(declaration)
        }
      }
    }
    return records
  }

  // A declaration nothing names still RUNS at load, in every function's
  // instance (`const app = initializeApp()`), so it belongs to all of them.
  const named = reach([...entry.exportsByName.values(), ...entry.ambient])
  const ambient = [...entry.ambient, ...new Set([...entry.declarations.values()].filter((r) => !named.has(r)))]

  const result = new Map()
  for (const [name, exportRecord] of entry.exportsByName) {
    // 1. Statements of index.js this export reaches.
    const records = reach([exportRecord, ...ambient])

    // 2. Files those statements reach.
    const files = new Set()
    const pending = []
    for (const record of records) {
      for (const specifier of record.specifiers) {
        if (specifier.startsWith('.')) pending.push(resolveRelative(entryFile, specifier, functionsDir))
      }
    }
    while (pending.length) {
      const file = pending.pop()
      if (files.has(file)) continue
      files.add(file)
      pending.push(...infoFor(file).deps)
    }

    const hash = createHash('sha256')
    for (const text of [...records].map((r) => r.text).sort()) hash.update(text).update('\0')
    const relFiles = [...files].map((f) => infoFor(f)).sort((a, b) => (a.rel < b.rel ? -1 : 1))
    for (const info of relFiles) hash.update(info.rel).update('\0').update(info.hash).update('\0')

    result.set(name, { hash: hash.digest('hex'), files: new Set(relFiles.map((info) => info.rel)) })
  }
  return result
}

const full = (reason) => ({ mode: 'full', functions: [], reason })

/**
 * Decide what a push deploys.
 *
 * @param {object} input
 * @param {Map<string, {hash: string, files: Set<string>}>} input.base fingerprints at the last deployed commit
 * @param {Map<string, {hash: string, files: Set<string>}>} input.head fingerprints at the commit being deployed
 * @param {string[]} input.changedFiles repo-relative POSIX paths changed between the two
 * @returns {{mode: 'full'|'named'|'none', functions: string[], reason: string}}
 */
export function decideFunctionsTarget({ base, head, changedFiles }) {
  for (const file of changedFiles) {
    if (FULL_DEPLOY_FILES.some((pattern) => pattern.test(file))) {
      return full(`${file} changed, which can affect every function`)
    }
  }

  const reachable = new Set()
  for (const fingerprints of [base, head]) {
    for (const { files } of fingerprints.values()) for (const file of files) reachable.add(file)
  }
  for (const file of changedFiles) {
    if (!file.startsWith('functions/')) continue
    const rel = file.slice('functions/'.length)
    if (rel === 'index.js' || reachable.has(rel)) continue
    if (NON_RUNTIME.some((pattern) => pattern.test(rel)) || isTestOnly(rel)) continue
    return full(`${file} changed and no function's import graph reaches it, so its users cannot be named`)
  }

  const removed = [...base.keys()].filter((name) => !head.has(name))
  if (removed.length) {
    return full(`export(s) removed (${removed.join(', ')}); only a full deploy deletes a function`)
  }

  const functions = [...head.keys()]
    .filter((name) => !base.has(name) || base.get(name).hash !== head.get(name).hash)
    .sort()

  if (functions.length === 0) return { mode: 'none', functions, reason: 'no function’s code changed' }
  if (functions.length > MAX_NAMED_FUNCTIONS) {
    return full(`${functions.length} functions affected (shared code changed; limit for a named deploy is ${MAX_NAMED_FUNCTIONS})`)
  }
  return { mode: 'named', functions, reason: `${functions.length} of ${head.size} functions affected` }
}

/** The `--only` fragment for a decision, or '' when no function deploys. */
export function onlyFragment(decision) {
  if (decision.mode === 'full') return 'functions'
  if (decision.mode === 'none') return ''
  return decision.functions.map((name) => `functions:${name}`).join(',')
}

/** Fingerprints + decision for two trees, never throwing: a failure is a full deploy. */
export function resolveFunctionsTarget({ baseFunctionsDir, headFunctionsDir, changedFiles }) {
  try {
    return decideFunctionsTarget({
      base: fingerprintFunctions(baseFunctionsDir),
      head: fingerprintFunctions(headFunctionsDir),
      changedFiles,
    })
  } catch (err) {
    return full(`could not analyse the change (${err && err.message ? err.message : err})`)
  }
}
