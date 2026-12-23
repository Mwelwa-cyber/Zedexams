import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

/**
 * `?group=1` on a games page: the group being played, so Back goes to the groups.
 *
 * Opening a group from the list adds a page; going on to the next group replaces
 * it. Leaving steps BACK to the list when it is the page behind, because putting
 * a second list in its place made Back show the same screen again. A group opened
 * by its own address has no list behind it, so the list takes its place.
 *
 * @returns [the number asked for, or null, (n | null) => void]
 */
export default function useGroupParam() {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const n = params.has('group') ? Number(params.get('group')) : null
  const toGroup = (to) => {
    if (to) setParams({ group: String(to) }, { replace: n !== null, state: n === null ? { fromGroups: true } : state })
    else if (state?.fromGroups) navigate(-1)
    else setParams({}, { replace: true })
  }
  return [n, toGroup]
}
