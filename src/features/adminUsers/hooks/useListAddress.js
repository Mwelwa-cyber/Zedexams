import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'

/**
 * An admin list's search, filters and length, kept in the address so that
 * coming back from a person finds the same list. Every change REPLACES the
 * address, so typing never adds steps for the Back button to undo. A value
 * equal to its default is left out.
 *
 * `reloadToken` changes when somebody opens the page again from a menu, and not
 * when this hook writes the address: a list that reloads on every filter would
 * throw away the rows it already has.
 *
 * @param {Record<string, string>} defaults the keys to keep, with their defaults.
 *   Must be a constant. Include `q` for the search box.
 */
export function useListAddress(defaults) {
  const [params, setParams] = useSearchParams()
  const { key, state } = useLocation()

  const values = useMemo(
    () => Object.fromEntries(Object.entries(defaults).map(([k, d]) => [k, params.get(k) || d])),
    [params, defaults],
  )

  const paramsRef = useRef(params)
  useEffect(() => { paramsRef.current = params }, [params])
  const set = useCallback((patch) => {
    const next = new URLSearchParams(paramsRef.current)
    for (const [k, v] of Object.entries(patch)) {
      const value = v == null ? '' : String(v)
      if (!value || value === defaults[k]) next.delete(k)
      else next.set(k, value)
    }
    paramsRef.current = next
    setParams(next, { replace: true, state: { listAddress: true } })
  }, [setParams, defaults])

  const [reloadToken, setReloadToken] = useState(key)
  const ours = Boolean(state?.listAddress)
  useEffect(() => { if (!ours) setReloadToken(key) }, [key, ours])

  // The box answers at once; the address and the filter follow the typing.
  const [text, setText] = useState(values.q || '')
  const term = useDebouncedValue(text, 200)
  const sent = useRef(values.q || '')
  useEffect(() => {
    if (term === sent.current) return
    sent.current = term
    set({ q: term, show: '' })
  }, [term, set])
  // A search opened from somewhere else (the search window, a menu).
  useEffect(() => {
    if ((values.q || '') === sent.current) return
    sent.current = values.q || ''
    setText(values.q || '')
  }, [values.q])

  return { values, set, text, setText, term, reloadToken }
}
