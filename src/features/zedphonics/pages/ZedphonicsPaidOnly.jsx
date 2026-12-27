import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { mayOpenAll } from '../lib/access'
import { ZEDPHONICS_BASE, teacherPath } from '../lib/paths'

/** The routes inside it are for people who pay. Anyone else goes to the page that shows what is locked. */
export default function ZedphonicsPaidOnly() {
  const account = useAuth()
  if (mayOpenAll(account)) return <Outlet />
  return <Navigate to={account.isTeacher ? teacherPath() : ZEDPHONICS_BASE} replace />
}
