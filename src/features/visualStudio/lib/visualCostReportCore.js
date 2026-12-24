/**
 * Pure roll-up helpers for the Visual Studio picture-cost report — no Firebase
 * imports, so they unit-test under plain `node`. The Firestore read lives in
 * visualCostReport.js, which re-exports these.
 */

// Rough per-image USD estimates (see functions/teacherTools/generateDiagram.js).
// Recraft and Kie are closed; their old pictures keep their old prices.
const COST = { recraft: 0.04, openai: 0.06, kie: 0.05, default: 0.04 }

function serviceOf(generator) {
  const g = String(generator || '').toLowerCase()
  if (g.includes('recraft')) return 'recraft'
  if (g.includes('openai') || g.includes('gpt')) return 'openai'
  if (g.includes('kie') || g.includes('nano')) return 'kie'
  return 'default'
}

/** Estimate the USD cost of one generation from its provider/model string. */
export function estimateCost(generator) {
  return COST[serviceOf(generator)]
}

/** The service a picture was made with, in words. */
export function serviceName(generator) {
  return serviceOf(generator) === 'openai' ? 'OpenAI' : 'Older services'
}

const millisOf = (t) => t?.toMillis?.() ?? (Number(t) || 0)
const lusakaMonth = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' }).slice(0, 7)

/**
 * Roll up a list of aiGenerationLog rows. Pure.
 * `since` is the date of the oldest row in milliseconds, null when none has one.
 * @param {Array<{uid?:string, generator?:string, provider?:string, createdAt?:any}>} logs
 */
export function aggregateImageCosts(logs = [], now = Date.now()) {
  const byService = new Map()
  const byMaker = new Map()
  const all = { count: 0, cost: 0 }
  const month = { count: 0, cost: 0 }
  let since = null
  const add = (row, cost) => { row.count += 1; row.cost += cost }
  for (const log of logs) {
    if (!log) continue
    const gen = String(log.generator || log.provider || '')
    const cost = estimateCost(gen)
    add(all, cost)
    const at = millisOf(log.createdAt)
    if (at) {
      since = since === null ? at : Math.min(since, at)
      if (lusakaMonth(at) === lusakaMonth(now)) add(month, cost)
    }
    const service = serviceName(gen)
    if (!byService.has(service)) byService.set(service, { service, count: 0, cost: 0 })
    add(byService.get(service), cost)
    const uid = String(log.uid || '')
    if (!byMaker.has(uid)) byMaker.set(uid, { uid, count: 0, cost: 0 })
    add(byMaker.get(uid), cost)
  }
  const round = (row) => ({ ...row, cost: Number(row.cost.toFixed(2)) })
  const list = (map) => [...map.values()].map(round).sort((a, b) => b.count - a.count)
  return { all: round(all), month: round(month), since, byService: list(byService), byMaker: list(byMaker) }
}
