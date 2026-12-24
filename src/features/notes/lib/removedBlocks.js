// Deleted blocks that can still be put back. Each one remembers the block it
// stood after (`afterKey`, null at the top), so "Undo" shows where the block
// was and puts it back there however the note has changed since. Pure.

/** Add block `key` to `removed`. `prevKey` is the block now before the gap. */
export function noteRemoved(removed, { key, block, prevKey }) {
  const others = removed.filter((r) => r.afterKey !== prevKey && r.afterKey !== key)
  const before = removed.filter((r) => r.afterKey === prevKey)
  const after = removed.filter((r) => r.afterKey === key).map((r) => ({ ...r, afterKey: prevKey }))
  return [...others, ...before, { key, block, afterKey: prevKey }, ...after]
}

/** Put `key` back: `{ blocks, removed }`, or null when it is not there. */
export function putBack(removed, key, blocks, keyOf) {
  const entry = removed.find((r) => r.key === key)
  if (!entry) return null
  // The block it stood after may have gone another way (a whole note reloaded).
  const at = entry.afterKey == null ? 0 : blocks.findIndex((b) => keyOf(b) === entry.afterKey) + 1 || blocks.length
  const group = removed.filter((r) => r.afterKey === entry.afterKey)
  const later = new Set(group.slice(group.indexOf(entry) + 1))
  return {
    blocks: [...blocks.slice(0, at), entry.block, ...blocks.slice(at)],
    removed: removed.filter((r) => r !== entry).map((r) => (later.has(r) ? { ...r, afterKey: key } : r)),
  }
}
